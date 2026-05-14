import qrcode from 'qrcode-terminal';
import { Client, LocalAuth, Message } from 'whatsapp-web.js';
import { appConfig } from '../config/env';
import { AppointmentService } from '../services/appointment.service';
import { ConversationService } from '../services/conversation.service';
import { CustomerService } from '../services/customer.service';
import { ReminderService } from '../services/reminder.service';
import { ConversationPayload, ConversationStep } from '../models/conversation';
import { formatDailyTurnNumber, formatHourLabel, getUpcomingAppointmentDates, normalizePhone, parseAppointmentInput } from '../utils/datetime';
import { setLatestWhatsAppQr, setWhatsAppConnected } from '../state/whatsapp-qr';

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

function isStartBookingCommand(value: string): boolean {
  return ['turno', 'agendar', 'reservar', 'nuevo turno', 'quiero un turno'].some((keyword) => value.includes(keyword));
}

function isHelpCommand(value: string): boolean {
  return ['ayuda', 'menu', 'inicio', 'hola'].includes(value);
}

function buildHelpMessage(): string {
  return [
    'Hola. Soy Nexo Bot.',
    'Escribe "turno" para agendar un turno.',
    'Escribe "cancelar" para cancelar tu turno activo.',
    'Te voy a mostrar fechas y horas para elegir por número.'
  ].join('\n');
}

async function getSelectableAppointmentDates(appointments: AppointmentService): Promise<Array<{ value: string; label: string }>> {
  const upcomingDates = getUpcomingAppointmentDates();
  const selectableDates: Array<{ value: string; label: string }> = [];

  for (const date of upcomingDates) {
    const availableHours = await appointments.getAvailableHoursForDate(date.value);
    if (availableHours.length > 0) {
      selectableDates.push(date);
    }
  }

  return selectableDates;
}

async function buildDateSelectionMessage(appointments: AppointmentService): Promise<string> {
  const selectableDates = await getSelectableAppointmentDates(appointments);

  if (selectableDates.length === 0) {
    return 'No hay disponibilidad en los próximos días. Intenta nuevamente más tarde.';
  }

  return [
    'Elige una fecha para tu turno respondiendo con el número:',
    ...selectableDates.map((date, index) => `${index + 1}. ${date.label} (${date.value})`),
    'Si prefieres, también puedes escribir la fecha exacta en formato AAAA-MM-DD.'
  ].join('\n');
}

function buildTimeSelectionMessage(dateValue: string, availableHours: Array<{ hour: number; remaining: number }>): string {
  return [
    `Fecha seleccionada: ${dateValue}.`,
    'Elige una hora respondiendo con el número:',
    ...availableHours.map((slot, index) => `${index + 1}. ${formatHourLabel(slot.hour)} (${slot.remaining} cupos)`),
    'Si quieres cambiar la fecha, escribe "fecha".'
  ].join('\n');
}

export function createWhatsAppClient(): Client {
  return new Client({
    authStrategy: new LocalAuth({ clientId: appConfig.whatsappClientId }),
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    }
  });
}

export function registerBotHandlers(client: Client): void {
  const conversations = new ConversationService();
  const customers = new CustomerService();
  const appointments = new AppointmentService();
  const reminders = new ReminderService(client, appointments);

  client.on('qr', (qr) => {
    setWhatsAppConnected(false);
    setLatestWhatsAppQr(qr);
    qrcode.generate(qr, { small: true });
    console.log('Escanea el QR para vincular WhatsApp.');
  });

  client.on('ready', () => {
    setLatestWhatsAppQr(null);
    setWhatsAppConnected(true);
    console.log('WhatsApp listo.');
    reminders.start();
  });

  client.on('disconnected', () => {
    setWhatsAppConnected(false);
  });

  client.on('message', async (message: Message) => {
    if (message.from.endsWith('@g.us') || message.fromMe) {
      return;
    }

    const contact = await message.getContact();
    const contactJid = contact.id._serialized;
    let phoneSource = contact.number;

    if (!phoneSource) {
      try {
        phoneSource = await contact.getFormattedNumber();
      } catch {
        phoneSource = contact.id.user || contactJid;
      }
    }

    const phone = normalizePhone(phoneSource || contactJid);
    const text = normalizeText(message.body);

    try {
      await handleMessage({ client, message, phone, contactJid, text, conversations, customers, appointments });
    } catch (error) {
      console.error('Error procesando mensaje:', error);
      await message.reply('No pude procesar tu mensaje en este momento. Intenta nuevamente.');
    }
  });
}

type MessageContext = {
  client: Client;
  message: Message;
  phone: string;
  contactJid: string;
  text: string;
  conversations: ConversationService;
  customers: CustomerService;
  appointments: AppointmentService;
};

async function handleMessage(context: MessageContext): Promise<void> {
  const { message, phone, contactJid, text, conversations, customers, appointments } = context;
  const session = await conversations.getSession(phone);
  const step = normalizeConversationStep(session.step);

  if (text === 'salir') {
    await conversations.clearSession(phone);
    await message.reply('Flujo reiniciado. Escribe "turno" para comenzar de nuevo.');
    return;
  }

  if (text === 'cancelar') {
    const customer = await customers.findByContact(phone, contactJid);

    if (!customer) {
      await message.reply('No encontré tu ficha para cancelar la cita. Escribe "turno" para registrarte de nuevo.');
      return;
    }

    const canceled = await appointments.cancelActiveAppointmentByCustomerId(customer.id);
    if (!canceled) {
      await message.reply('No encontré un turno activo para cancelar.');
      return;
    }

    await conversations.clearSession(phone);
    await message.reply('Tu turno fue cancelado correctamente.');
    return;
  }

  if (isHelpCommand(text) && step === 'idle') {
    await message.reply(buildHelpMessage());
    return;
  }

  if (step !== 'idle') {
    await continueConversation(context, step, session.payload);
    return;
  }

  if (isStartBookingCommand(text)) {
    const customer = await customers.findByContact(phone, contactJid);

    if (!customer) {
      await conversations.saveSession(phone, 'awaiting_full_name', {});
      await message.reply('Perfecto. Envíame tu nombre completo.');
      return;
    }

    await conversations.saveSession(phone, 'awaiting_date_selection', {
      fullName: customer.fullName,
      nit: customer.nit,
      businessName: customer.businessName
    });
    await message.reply(await buildDateSelectionMessage(appointments));
    return;
  }

  await message.reply('Escribe "turno" para agendar o "cancelar" para anular un turno.');
}

async function continueConversation(context: MessageContext, step: ConversationStep, payload: ConversationPayload): Promise<void> {
  const { message, phone, contactJid, text, conversations, customers, appointments } = context;

  if (step === 'awaiting_full_name') {
    await conversations.saveSession(phone, 'awaiting_nit', { ...payload, fullName: message.body.trim() });
    await message.reply('Gracias. Ahora envíame el NIT de la empresa.');
    return;
  }

  if (step === 'awaiting_nit') {
    await conversations.saveSession(phone, 'awaiting_business_name', { ...payload, nit: message.body.trim() });
    await message.reply('Perfecto. Ahora envíame la razón social de la empresa.');
    return;
  }

  if (step === 'awaiting_business_name') {
    const fullName = payload.fullName?.trim();
    const nit = payload.nit?.trim();
    const businessName = message.body.trim();

    if (!fullName || !nit) {
      await conversations.clearSession(phone);
      await message.reply('No pude completar el registro. Escribe "turno" para empezar de nuevo.');
      return;
    }

    await customers.upsertCustomer(phone, contactJid, fullName, nit, businessName);
    await conversations.saveSession(phone, 'awaiting_date_selection', {
      fullName,
      nit,
      businessName
    });
    await message.reply(await buildDateSelectionMessage(appointments));
    return;
  }

  if (step === 'awaiting_date_selection' || step === 'awaiting_appointment') {
    const dates = await getSelectableAppointmentDates(appointments);
    const selectedDate = resolveDateSelection(text, dates);

    if (!selectedDate) {
      await message.reply('Elige una opción válida o escribe una fecha AAAA-MM-DD con disponibilidad.');
      return;
    }

    const availableHours = await appointments.getAvailableHoursForDate(selectedDate);
    if (availableHours.length === 0) {
      await message.reply('No hay horas disponibles para esa fecha. Escribe "turno" para elegir otro día.');
      await conversations.clearSession(phone);
      return;
    }

    await conversations.saveSession(phone, 'awaiting_time_selection', {
      ...payload,
      selectedDate
    });

    await message.reply(buildTimeSelectionMessage(selectedDate, availableHours));
    return;
  }

  if (step === 'awaiting_time_selection') {
    const customer = await customers.findByContact(phone, contactJid);
    if (!customer) {
      await conversations.clearSession(phone);
      await message.reply('No encontré tu ficha. Escribe "turno" para registrarte de nuevo.');
      return;
    }

    const selectedDate = payload.selectedDate;
    if (!selectedDate) {
      await conversations.clearSession(phone);
      await message.reply('Perdí la fecha seleccionada. Escribe "turno" para empezar de nuevo.');
      return;
    }

    if (text === 'fecha') {
      await conversations.saveSession(phone, 'awaiting_date_selection', {
        fullName: payload.fullName,
        nit: payload.nit,
        businessName: payload.businessName
      });
      await message.reply(await buildDateSelectionMessage(appointments));
      return;
    }

    const availableHours = await appointments.getAvailableHoursForDate(selectedDate);
    const selectedHour = resolveHourSelection(text, availableHours);

    if (selectedHour === null) {
      await message.reply('Elige una hora válida o escribe "fecha" para cambiar el día.');
      return;
    }

    const parsed = parseAppointmentInput(`${selectedDate} ${selectedHour.toString().padStart(2, '0')}:00`);
    if (!parsed) {
      await message.reply('No pude construir la fecha del turno. Intenta de nuevo.');
      return;
    }

    try {
      const booked = await appointments.createAppointment(customer.id, parsed.appointmentDate, parsed.appointmentHour, parsed.startAt);
      await conversations.clearSession(phone);
      await message.reply([
        'Tu turno quedó agendado correctamente.',
        `Fecha y hora: ${parsed.appointmentDate} ${parsed.appointmentHour.toString().padStart(2, '0')}:00`,
        `Número de turno: ${formatDailyTurnNumber(booked.dailyTurnNumber)}`
      ].join('\n'));
      return;
    } catch (error) {
      const messageText = error instanceof Error ? error.message : 'No pude agendar tu turno.';
      await message.reply(messageText);
      return;
    }
  }

  await conversations.clearSession(phone);
  await message.reply('Volvamos a empezar. Escribe "turno" para agendar.');
}

function normalizeConversationStep(step: ConversationStep): ConversationStep {
  if (step === 'awaiting_appointment') {
    return 'awaiting_date_selection';
  }

  return step;
}

function resolveDateSelection(text: string, dates: Array<{ value: string; label: string }>): string | null {
  if (/^[1-9][0-9]?$/.test(text)) {
    const index = Number(text) - 1;
    return dates[index]?.value ?? null;
  }

  return dates.some((date) => date.value === text) ? text : null;
}

function resolveHourSelection(text: string, availableHours: Array<{ hour: number; remaining: number }>): number | null {
  if (/^[1-9][0-9]?$/.test(text)) {
    const index = Number(text) - 1;
    return availableHours[index]?.hour ?? null;
  }

  const parsedHour = Number(text);
  if (!Number.isNaN(parsedHour)) {
    return availableHours.some((slot) => slot.hour === parsedHour) ? parsedHour : null;
  }

  return null;
}
