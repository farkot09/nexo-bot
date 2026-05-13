import { Client } from 'whatsapp-web.js';
import { AppointmentService } from './appointment.service';
import { formatBusinessDateTime } from '../utils/datetime';

export class ReminderService {
  private running = false;

  constructor(
    private readonly client: Client,
    private readonly appointments: AppointmentService
  ) {}

  start(): void {
    if (this.running) {
      return;
    }

    this.running = true;
    void this.processDueReminders();
    setInterval(() => {
      void this.processDueReminders();
    }, 60_000);
  }

  private async processDueReminders(): Promise<void> {
    const reminders = await this.appointments.getDueReminders();

    for (const reminder of reminders) {
      const target = `${reminder.phone}@c.us`;
      const message = [
        `Recordatorio de tu turno en Nexo Bot.`,
        `Tu turno es el ${formatBusinessDateTime(reminder.startAt)}.`,
        `Faltan ${reminder.reminderMinutes} minutos.`,
        `Empresa: ${reminder.businessName}.`
      ].join('\n');

      try {
        await this.client.sendMessage(target, message);
        await this.appointments.markReminderAsSent(reminder.reminderId);
      } catch (error) {
        console.error(`No se pudo enviar el recordatorio ${reminder.reminderId}:`, error);
      }
    }
  }
}
