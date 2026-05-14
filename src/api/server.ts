import { createServer, IncomingMessage, Server, ServerResponse } from 'http';
import { DateTime } from 'luxon';
import qrcode from 'qrcode';
import { appConfig } from '../config/env';
import { pool } from '../db/pool';
import { buildReminderTimestamp, formatDatabaseDateTime } from '../utils/datetime';
import { getLatestWhatsAppQr, isWhatsAppConnected } from '../state/whatsapp-qr';

const reminderMinutes = [30, 20, 5];

type JsonValue = Record<string, unknown> | Array<unknown> | string | number | boolean | null;

interface CustomerPayload {
  phone?: string;
  whatsappJid?: string | null;
  fullName?: string;
  nit?: string;
  businessName?: string;
}

interface AppointmentPayload {
  customerId?: number;
  appointmentDate?: string;
  appointmentHour?: number;
  status?: 'pending' | 'canceled' | 'completed' | 'expired';
  canceledAt?: string | null;
  cancelReason?: string | null;
}

function sendJson(response: ServerResponse, statusCode: number, body: JsonValue): void {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  response.end(JSON.stringify(body));
}

function sendHtml(response: ServerResponse, statusCode: number, body: string): void {
  response.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Access-Control-Allow-Origin': '*'
  });
  response.end(body);
}

function notFound(response: ServerResponse): void {
  sendJson(response, 404, { error: 'Ruta no encontrada' });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;');
}

async function buildWhatsAppQrPage(): Promise<string> {
  if (isWhatsAppConnected()) {
    return `
      <!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
          <meta http-equiv="refresh" content="5" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>Nexo Bot QR</title>
          <style>
            body {
              margin: 0;
              min-height: 100vh;
              display: grid;
              place-items: center;
              background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%);
              font-family: Arial, sans-serif;
              color: #064e3b;
            }
            .card {
              width: min(92vw, 560px);
              background: white;
              border-radius: 24px;
              padding: 32px;
              box-shadow: 0 20px 60px rgba(15, 23, 42, 0.15);
              text-align: center;
              border: 1px solid #a7f3d0;
            }
            .status {
              display: inline-block;
              margin-bottom: 12px;
              padding: 6px 12px;
              border-radius: 999px;
              background: #d1fae5;
              color: #065f46;
              font-weight: 700;
              text-transform: uppercase;
              letter-spacing: 0.06em;
              font-size: 12px;
            }
            .hint { color: #065f46; line-height: 1.5; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="status">Cliente conectado</div>
            <h1>WhatsApp vinculado</h1>
            <p class="hint">El cliente ya fue escaneado y está conectado. No necesitas volver a leer el QR.</p>
          </div>
        </body>
      </html>
    `;
  }

  const qr = getLatestWhatsAppQr();

  if (!qr) {
    return `
      <!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
          <meta http-equiv="refresh" content="3" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>Nexo Bot QR</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f4f7fb; color: #1f2937; }
            .card { background: white; border-radius: 20px; padding: 32px; box-shadow: 0 20px 60px rgba(15, 23, 42, 0.12); text-align: center; max-width: 520px; }
          </style>
        </head>
        <body>
          <div class="card">
            <h1>Esperando QR de WhatsApp</h1>
            <p>El bot todavía no generó un código. Mantén esta página abierta y se actualizará sola.</p>
          </div>
        </body>
      </html>
    `;
  }

  const svg = await qrcode.toString(qr, { type: 'svg', margin: 1, width: 320 });

  return `
    <!doctype html>
    <html lang="es">
      <head>
        <meta charset="utf-8" />
        <meta http-equiv="refresh" content="5" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Nexo Bot QR</title>
        <style>
          body {
            margin: 0;
            min-height: 100vh;
            display: grid;
            place-items: center;
            background: linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%);
            font-family: Arial, sans-serif;
            color: #0f172a;
          }
          .card {
            width: min(92vw, 680px);
            background: white;
            border-radius: 24px;
            padding: 32px;
            box-shadow: 0 20px 60px rgba(15, 23, 42, 0.15);
            text-align: center;
          }
          .qr {
            display: inline-block;
            padding: 18px;
            background: white;
            border: 1px solid #e2e8f0;
            border-radius: 20px;
            margin: 16px 0 8px;
          }
          .hint { color: #475569; line-height: 1.5; }
          code { background: #f1f5f9; padding: 2px 6px; border-radius: 6px; }
        </style>
      </head>
      <body>
        <div class="card">
          <h1>QR de WhatsApp</h1>
          <p class="hint">Escanéalo desde WhatsApp Web para vincular Nexo Bot.</p>
          <div class="qr">${svg}</div>
          <p class="hint">Si el código cambia, esta página se actualiza sola cada 5 segundos.</p>
          <p class="hint">API local: <code>GET /api/whatsapp/qr</code></p>
        </div>
      </body>
    </html>
  `;
}

async function readJsonBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  if (chunks.length === 0) {
    return {};
  }

  const rawBody = Buffer.concat(chunks).toString('utf8').trim();
  if (!rawBody) {
    return {};
  }

  const parsedBody = JSON.parse(rawBody) as unknown;
  if (parsedBody === null || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
    throw new Error('El cuerpo debe ser un objeto JSON');
  }

  return parsedBody as Record<string, unknown>;
}

function toPositiveInteger(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return value;
  }

  if (typeof value === 'string' && /^[1-9][0-9]*$/u.test(value)) {
    return Number(value);
  }

  return null;
}

function toOptionalText(value: unknown): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (typeof value === 'string') {
    return value.trim();
  }

  return undefined;
}

function parseCustomerPayload(body: Record<string, unknown>): CustomerPayload {
  return {
    phone: toOptionalText(body.phone) ?? undefined,
    whatsappJid: toOptionalText(body.whatsappJid),
    fullName: toOptionalText(body.fullName) ?? undefined,
    nit: toOptionalText(body.nit) ?? undefined,
    businessName: toOptionalText(body.businessName) ?? undefined
  };
}

function parseAppointmentPayload(body: Record<string, unknown>): AppointmentPayload {
  const status = toOptionalText(body.status);

  if (status !== undefined && status !== 'pending' && status !== 'canceled' && status !== 'completed' && status !== 'expired') {
    throw new Error('status inválido');
  }

  return {
    customerId: toPositiveInteger(body.customerId) ?? undefined,
    appointmentDate: toOptionalText(body.appointmentDate) ?? undefined,
    appointmentHour: toPositiveInteger(body.appointmentHour) ?? undefined,
    status: status as AppointmentPayload['status'] | undefined,
    canceledAt: toOptionalText(body.canceledAt),
    cancelReason: toOptionalText(body.cancelReason)
  };
}

function validateCustomerPayload(payload: CustomerPayload): void {
  const requiredFields = ['phone', 'fullName', 'nit', 'businessName'] as const;
  for (const field of requiredFields) {
    if (!payload[field]) {
      throw new Error(`Falta el campo requerido: ${field}`);
    }
  }
}

function validateAppointmentPayload(payload: AppointmentPayload): void {
  if (!payload.customerId) {
    throw new Error('Falta el campo requerido: customerId');
  }

  if (!payload.appointmentDate || !/^\d{4}-\d{2}-\d{2}$/u.test(payload.appointmentDate)) {
    throw new Error('appointmentDate debe tener formato AAAA-MM-DD');
  }

  if (payload.appointmentHour === undefined || payload.appointmentHour < 0 || payload.appointmentHour > 23) {
    throw new Error('appointmentHour debe estar entre 0 y 23');
  }
}

function buildStartAt(appointmentDate: string, appointmentHour: number): Date {
  const dateTime = DateTime.fromFormat(
    `${appointmentDate} ${appointmentHour.toString().padStart(2, '0')}:00`,
    'yyyy-LL-dd HH:mm',
    { zone: appConfig.timezone }
  );

  if (!dateTime.isValid) {
    throw new Error('La fecha o la hora no son válidas');
  }

  return dateTime.startOf('hour').toJSDate();
}

async function createAppointmentReminders(appointmentId: number, startAt: Date): Promise<void> {
  for (const minutesBefore of reminderMinutes) {
    await pool.query(
      `
        INSERT INTO appointment_reminders (appointment_id, reminder_minutes, scheduled_for)
        VALUES (?, ?, ?)
      `,
      [appointmentId, minutesBefore, formatDatabaseDateTime(buildReminderTimestamp(startAt, minutesBefore))]
    );
  }
}

async function removeAppointmentReminders(appointmentId: number): Promise<void> {
  await pool.query('DELETE FROM appointment_reminders WHERE appointment_id = ?', [appointmentId]);
}

async function listCustomers(): Promise<Array<Record<string, unknown>>> {
  return pool.query(
    `
      SELECT id, phone, whatsapp_jid AS whatsappJid, full_name AS fullName, nit, business_name AS businessName,
             created_at AS createdAt, updated_at AS updatedAt
      FROM customers
      ORDER BY id DESC
    `
  );
}

async function getCustomerById(id: number): Promise<Record<string, unknown> | null> {
  const rows = await pool.query(
    `
      SELECT id, phone, whatsapp_jid AS whatsappJid, full_name AS fullName, nit, business_name AS businessName,
             created_at AS createdAt, updated_at AS updatedAt
      FROM customers
      WHERE id = ?
      LIMIT 1
    `,
    [id]
  );

  return rows[0] ?? null;
}

async function listAppointments(): Promise<Array<Record<string, unknown>>> {
  return pool.query(
    `
      SELECT a.id, a.customer_id AS customerId, a.appointment_date AS appointmentDate,
             a.appointment_hour AS appointmentHour, a.start_at AS startAt, a.status,
             a.canceled_at AS canceledAt, a.cancel_reason AS cancelReason,
             a.created_at AS createdAt, a.updated_at AS updatedAt,
             c.phone, c.whatsapp_jid AS whatsappJid, c.full_name AS fullName,
             c.nit, c.business_name AS businessName
      FROM appointments a
      INNER JOIN customers c ON c.id = a.customer_id
      ORDER BY a.start_at DESC
    `
  );
}

async function getAppointmentById(id: number): Promise<Record<string, unknown> | null> {
  const rows = await pool.query(
    `
      SELECT a.id, a.customer_id AS customerId, a.appointment_date AS appointmentDate,
             a.appointment_hour AS appointmentHour, a.start_at AS startAt, a.status,
             a.canceled_at AS canceledAt, a.cancel_reason AS cancelReason,
             a.created_at AS createdAt, a.updated_at AS updatedAt,
             c.phone, c.whatsapp_jid AS whatsappJid, c.full_name AS fullName,
             c.nit, c.business_name AS businessName
      FROM appointments a
      INNER JOIN customers c ON c.id = a.customer_id
      WHERE a.id = ?
      LIMIT 1
    `,
    [id]
  );

  return rows[0] ?? null;
}

async function createCustomer(payload: CustomerPayload): Promise<Record<string, unknown>> {
  validateCustomerPayload(payload);

  await pool.query(
    `
      INSERT INTO customers (phone, whatsapp_jid, full_name, nit, business_name)
      VALUES (?, ?, ?, ?, ?)
    `,
    [payload.phone, payload.whatsappJid ?? null, payload.fullName, payload.nit, payload.businessName]
  );

  const customer = await pool.query('SELECT last_insert_rowid() AS id');
  return (await getCustomerById(Number(customer[0]?.id ?? 0))) as Record<string, unknown>;
}

async function updateCustomer(id: number, payload: CustomerPayload): Promise<Record<string, unknown> | null> {
  const currentCustomer = await getCustomerById(id);
  if (!currentCustomer) {
    return null;
  }

  await pool.query(
    `
      UPDATE customers
      SET phone = ?, whatsapp_jid = ?, full_name = ?, nit = ?, business_name = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    [
      payload.phone ?? currentCustomer.phone,
      payload.whatsappJid !== undefined ? payload.whatsappJid : currentCustomer.whatsappJid,
      payload.fullName ?? currentCustomer.fullName,
      payload.nit ?? currentCustomer.nit,
      payload.businessName ?? currentCustomer.businessName,
      id
    ]
  );

  return getCustomerById(id);
}

async function createAppointment(payload: AppointmentPayload): Promise<Record<string, unknown>> {
  validateAppointmentPayload(payload);

  const startAt = buildStartAt(payload.appointmentDate as string, payload.appointmentHour as number);

  await pool.query(
    `
      INSERT INTO appointments (customer_id, appointment_date, appointment_hour, start_at, status, canceled_at, cancel_reason)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    [
      payload.customerId,
      payload.appointmentDate,
      payload.appointmentHour,
      formatDatabaseDateTime(startAt),
      payload.status ?? 'pending',
      (payload.status ?? 'pending') === 'canceled' ? (payload.canceledAt ?? null) : null,
      (payload.status ?? 'pending') === 'canceled' ? (payload.cancelReason ?? null) : null
    ]
  );

  const inserted = await pool.query('SELECT last_insert_rowid() AS id');
  const appointmentId = Number(inserted[0]?.id ?? 0);

  if ((payload.status ?? 'pending') === 'pending') {
    await createAppointmentReminders(appointmentId, startAt);
  }

  return (await getAppointmentById(appointmentId)) as Record<string, unknown>;
}

async function updateAppointment(id: number, payload: AppointmentPayload): Promise<Record<string, unknown> | null> {
  const currentAppointment = await getAppointmentById(id);
  if (!currentAppointment) {
    return null;
  }

  const nextCustomerId = payload.customerId ?? Number(currentAppointment.customerId);
  const nextAppointmentDate = payload.appointmentDate ?? String(currentAppointment.appointmentDate);
  const nextAppointmentHour = payload.appointmentHour ?? Number(currentAppointment.appointmentHour);
  const nextStatus = payload.status ?? (currentAppointment.status as AppointmentPayload['status']);
  const nextStartAt = buildStartAt(nextAppointmentDate, nextAppointmentHour);
  const nextCanceledAt = nextStatus === 'canceled'
    ? (payload.canceledAt ?? currentAppointment.canceledAt ?? null)
    : null;
  const nextCancelReason = nextStatus === 'canceled'
    ? (payload.cancelReason ?? currentAppointment.cancelReason ?? 'Cancelado manualmente')
    : null;

  await pool.query(
    `
      UPDATE appointments
      SET customer_id = ?, appointment_date = ?, appointment_hour = ?, start_at = ?,
          status = ?, canceled_at = ?, cancel_reason = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    [
      nextCustomerId,
      nextAppointmentDate,
      nextAppointmentHour,
      formatDatabaseDateTime(nextStartAt),
      nextStatus,
      nextCanceledAt,
      nextCancelReason,
      id
    ]
  );

  await removeAppointmentReminders(id);
  if (nextStatus === 'pending') {
    await createAppointmentReminders(id, nextStartAt);
  }

  return getAppointmentById(id);
}

function parseIdFromPath(pathname: string, resource: string): number | null {
  const prefix = `/api/${resource}/`;
  if (!pathname.startsWith(prefix)) {
    return null;
  }

  const id = Number(pathname.slice(prefix.length));
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function startApiServer(): Promise<Server> {
  return new Promise((resolve) => {
    const server = createServer(async (request, response) => {
      const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);

      if (request.method === 'OPTIONS') {
        response.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        });
        response.end();
        return;
      }

      try {
        if (request.method === 'GET' && url.pathname === '/health') {
          sendJson(response, 200, { ok: true });
          return;
        }

        if (request.method === 'GET' && url.pathname === '/api/whatsapp/qr') {
          sendHtml(response, 200, await buildWhatsAppQrPage());
          return;
        }

        if (url.pathname === '/api/customers' && request.method === 'GET') {
          sendJson(response, 200, { data: await listCustomers() });
          return;
        }

        if (url.pathname === '/api/customers' && request.method === 'POST') {
          const payload = parseCustomerPayload(await readJsonBody(request));
          sendJson(response, 201, { data: await createCustomer(payload) });
          return;
        }

        const customerId = parseIdFromPath(url.pathname, 'customers');
        if (customerId !== null && request.method === 'GET') {
          const customer = await getCustomerById(customerId);
          if (!customer) {
            notFound(response);
            return;
          }

          sendJson(response, 200, { data: customer });
          return;
        }

        if (customerId !== null && request.method === 'PUT') {
          const payload = parseCustomerPayload(await readJsonBody(request));
          const updatedCustomer = await updateCustomer(customerId, payload);

          if (!updatedCustomer) {
            notFound(response);
            return;
          }

          sendJson(response, 200, { data: updatedCustomer });
          return;
        }

        if (customerId !== null && request.method === 'DELETE') {
          const currentCustomer = await getCustomerById(customerId);
          if (!currentCustomer) {
            notFound(response);
            return;
          }

          await pool.query('DELETE FROM customers WHERE id = ?', [customerId]);
          sendJson(response, 200, { data: currentCustomer });
          return;
        }

        if (url.pathname === '/api/appointments' && request.method === 'GET') {
          sendJson(response, 200, { data: await listAppointments() });
          return;
        }

        if (url.pathname === '/api/appointments' && request.method === 'POST') {
          const payload = parseAppointmentPayload(await readJsonBody(request));
          validateAppointmentPayload(payload);
          sendJson(response, 201, { data: await createAppointment(payload) });
          return;
        }

        const appointmentId = parseIdFromPath(url.pathname, 'appointments');
        if (appointmentId !== null && request.method === 'GET') {
          const appointment = await getAppointmentById(appointmentId);
          if (!appointment) {
            notFound(response);
            return;
          }

          sendJson(response, 200, { data: appointment });
          return;
        }

        if (appointmentId !== null && request.method === 'PUT') {
          const payload = parseAppointmentPayload(await readJsonBody(request));
          const updatedAppointment = await updateAppointment(appointmentId, payload);

          if (!updatedAppointment) {
            notFound(response);
            return;
          }

          sendJson(response, 200, { data: updatedAppointment });
          return;
        }

        if (appointmentId !== null && request.method === 'DELETE') {
          const currentAppointment = await getAppointmentById(appointmentId);
          if (!currentAppointment) {
            notFound(response);
            return;
          }

          await pool.query('DELETE FROM appointments WHERE id = ?', [appointmentId]);
          sendJson(response, 200, { data: currentAppointment });
          return;
        }

        notFound(response);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Error interno';
        sendJson(response, 400, { error: message });
      }
    });

    server.listen(appConfig.port, () => {
      console.log(`API lista en http://localhost:${appConfig.port}`);
      resolve(server);
    });
  });
}