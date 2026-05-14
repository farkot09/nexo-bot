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

function buildQrAutoRefreshScript(storageKey: string, resetToken: string, maxRefreshes = 5, intervalMs = 5000): string {
  return `
    <script>
      (function() {
        const storageKey = ${JSON.stringify(storageKey)};
        const resetToken = ${JSON.stringify(resetToken)};
        const maxRefreshes = ${JSON.stringify(maxRefreshes)};
        const intervalMs = ${JSON.stringify(intervalMs)};
        const currentToken = ${JSON.stringify(resetToken)};
        const statusElement = document.getElementById('qr-status');
        const hintElement = document.getElementById('qr-hint');
        const manualElement = document.getElementById('qr-manual');

        const storedToken = localStorage.getItem(storageKey + ':token');
        if (storedToken !== currentToken) {
          localStorage.setItem(storageKey + ':token', currentToken);
          localStorage.setItem(storageKey + ':count', '0');
        }

        const currentCount = Number(localStorage.getItem(storageKey + ':count') ?? '0');

        if (currentCount >= maxRefreshes) {
          if (statusElement) {
            statusElement.textContent = 'Actualización detenida';
          }

          if (hintElement) {
            hintElement.textContent = 'La página dejó de actualizarse sola. Recarga manualmente para obtener un QR nuevo.';
          }

          if (manualElement) {
            manualElement.hidden = false;
          }

          return;
        }

        const nextCount = currentCount + 1;
        localStorage.setItem(storageKey + ':count', String(nextCount));

        if (statusElement) {
          statusElement.textContent = 'Actualización automática ' + nextCount + ' de ' + maxRefreshes;
        }

        if (hintElement) {
          hintElement.textContent = 'La página se actualizará en ' + (intervalMs / 1000) + ' segundos. Después de ' + maxRefreshes + ' intentos, tendrás que recargar manualmente.';
        }

        setTimeout(function() {
          window.location.reload();
        }, intervalMs);
      })();
    </script>
  `;
}

async function buildWhatsAppQrPage(): Promise<string> {
  if (isWhatsAppConnected()) {
    return `
      <!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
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
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>Nexo Bot QR</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f4f7fb; color: #1f2937; }
            .card { background: white; border-radius: 20px; padding: 32px; box-shadow: 0 20px 60px rgba(15, 23, 42, 0.12); text-align: center; max-width: 520px; }
            .status { display: inline-block; margin-bottom: 12px; padding: 6px 12px; border-radius: 999px; background: #dbeafe; color: #1d4ed8; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; font-size: 12px; }
            .hint { color: #475569; line-height: 1.5; }
            .manual { margin-top: 16px; padding: 12px 16px; border-radius: 12px; background: #eff6ff; color: #1d4ed8; font-weight: 700; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="status" id="qr-status">Generando QR</div>
            <h1>Esperando QR de WhatsApp</h1>
            <p class="hint" id="qr-hint">El bot todavía no generó un código. Mantén esta página abierta y se actualizará sola.</p>
            <div class="manual" id="qr-manual" hidden>La página ya no se actualizará sola. Recarga manualmente para intentar de nuevo.</div>
          </div>
          ${buildQrAutoRefreshScript('nexo-bot-qr-waiting', 'waiting')}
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
          .status { display: inline-block; margin-bottom: 12px; padding: 6px 12px; border-radius: 999px; background: #dbeafe; color: #1d4ed8; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; font-size: 12px; }
          .manual { margin-top: 16px; padding: 12px 16px; border-radius: 12px; background: #eff6ff; color: #1d4ed8; font-weight: 700; }
          code { background: #f1f5f9; padding: 2px 6px; border-radius: 6px; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="status" id="qr-status">Actualización automática 1 de 5</div>
          <h1>QR de WhatsApp</h1>
          <p class="hint" id="qr-hint">Escanéalo desde WhatsApp Web para vincular Nexo Bot.</p>
          <div class="qr">${svg}</div>
          <p class="hint">Si el código cambia, esta página se actualiza sola cada 5 segundos.</p>
          <p class="hint">API local: <code>GET /api/whatsapp/qr</code></p>
          <div class="manual" id="qr-manual" hidden>La página ya no se actualizará sola. Recarga manualmente para obtener un QR nuevo.</div>
        </div>
        ${buildQrAutoRefreshScript('nexo-bot-qr', qr)}
      </body>
    </html>
  `;
}

async function buildDashboardPage(): Promise<string> {
  const todayKey = DateTime.now().setZone(appConfig.timezone).toFormat('yyyy-LL-dd');
  const dashboardConfig = JSON.stringify({
    apiBase: '',
    timeZone: appConfig.timezone,
    todayKey
  });

  return `
    <!doctype html>
    <html lang="es">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Nexo Bot | Panel</title>
        <style>
          :root {
            color-scheme: light;
            --bg: #07111f;
            --bg-soft: #0f1b30;
            --panel: rgba(8, 17, 31, 0.82);
            --panel-strong: #0d1729;
            --text: #e5eefb;
            --muted: #94a3b8;
            --line: rgba(148, 163, 184, 0.18);
            --accent: #7dd3fc;
            --accent-strong: #38bdf8;
            --success: #34d399;
            --warning: #fbbf24;
            --danger: #fb7185;
            --shadow: 0 28px 80px rgba(2, 8, 23, 0.45);
          }

          * { box-sizing: border-box; }

          body {
            margin: 0;
            min-height: 100vh;
            background:
              radial-gradient(circle at top left, rgba(56, 189, 248, 0.24), transparent 32%),
              radial-gradient(circle at top right, rgba(52, 211, 153, 0.18), transparent 28%),
              linear-gradient(180deg, #050b15 0%, #091421 38%, #0a1220 100%);
            color: var(--text);
            font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          }

          .page {
            width: min(1360px, calc(100vw - 32px));
            margin: 0 auto;
            padding: 28px 0 40px;
          }

          .hero {
            display: grid;
            grid-template-columns: 1.4fr 0.9fr;
            gap: 20px;
            align-items: stretch;
            margin-bottom: 20px;
          }

          .hero-card,
          .panel {
            background: var(--panel);
            border: 1px solid var(--line);
            box-shadow: var(--shadow);
            backdrop-filter: blur(18px);
          }

          .hero-card {
            border-radius: 28px;
            padding: 28px;
            position: relative;
            overflow: hidden;
          }

          .hero-card::after {
            content: '';
            position: absolute;
            inset: auto -120px -120px auto;
            width: 260px;
            height: 260px;
            border-radius: 50%;
            background: radial-gradient(circle, rgba(125, 211, 252, 0.24), transparent 68%);
            pointer-events: none;
          }

          .eyebrow {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 8px 12px;
            border-radius: 999px;
            background: rgba(56, 189, 248, 0.12);
            color: var(--accent);
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
          }

          h1 {
            margin: 16px 0 10px;
            font-size: clamp(2rem, 4.2vw, 4rem);
            line-height: 0.98;
            letter-spacing: -0.05em;
          }

          .lead {
            margin: 0;
            max-width: 62ch;
            color: var(--muted);
            line-height: 1.6;
            font-size: 1rem;
          }

          .actions {
            display: flex;
            flex-wrap: wrap;
            gap: 12px;
            margin-top: 20px;
          }

          .button {
            appearance: none;
            border: 0;
            cursor: pointer;
            padding: 12px 16px;
            border-radius: 14px;
            font: inherit;
            font-weight: 700;
            transition: transform 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
          }

          .button:hover { transform: translateY(-1px); }
          .button:active { transform: translateY(0); }

          .button.primary {
            color: #04111f;
            background: linear-gradient(135deg, #7dd3fc, #34d399);
            box-shadow: 0 16px 40px rgba(52, 211, 153, 0.22);
          }

          .button.secondary {
            color: var(--text);
            background: rgba(148, 163, 184, 0.12);
            border: 1px solid var(--line);
          }

          .mini-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 14px;
          }

          .stat,
          .panel {
            border-radius: 24px;
          }

          .stat {
            padding: 18px;
            background: rgba(7, 16, 30, 0.8);
            border: 1px solid var(--line);
          }

          .stat span {
            display: block;
            color: var(--muted);
            font-size: 13px;
            margin-bottom: 8px;
          }

          .stat strong {
            font-size: clamp(1.5rem, 3vw, 2.2rem);
            letter-spacing: -0.04em;
          }

          .layout {
            display: grid;
            grid-template-columns: minmax(0, 1.4fr) minmax(320px, 0.8fr);
            gap: 20px;
          }

          .panel {
            padding: 22px;
          }

          .panel h2 {
            margin: 0 0 6px;
            font-size: 1.15rem;
          }

          .panel p.subtle {
            margin: 0 0 16px;
            color: var(--muted);
            font-size: 0.95rem;
          }

          .toolbar {
            display: flex;
            gap: 12px;
            flex-wrap: wrap;
            align-items: center;
            margin-bottom: 16px;
          }

          .search {
            flex: 1 1 220px;
            min-width: 0;
            padding: 12px 14px;
            border-radius: 14px;
            border: 1px solid var(--line);
            background: rgba(8, 17, 31, 0.84);
            color: var(--text);
            font: inherit;
            outline: none;
          }

          .search::placeholder { color: #64748b; }

          .table-wrap {
            overflow: auto;
            border: 1px solid var(--line);
            border-radius: 18px;
          }

          table {
            width: 100%;
            border-collapse: collapse;
            min-width: 820px;
          }

          th, td {
            padding: 14px 16px;
            border-bottom: 1px solid rgba(148, 163, 184, 0.12);
            text-align: left;
            vertical-align: top;
          }

          th {
            position: sticky;
            top: 0;
            background: rgba(10, 18, 32, 0.98);
            color: #cbd5e1;
            font-size: 12px;
            letter-spacing: 0.08em;
            text-transform: uppercase;
          }

          tr:hover td { background: rgba(148, 163, 184, 0.04); }

          .badge {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            padding: 6px 10px;
            border-radius: 999px;
            font-size: 12px;
            font-weight: 700;
            white-space: nowrap;
          }

          .badge.pending { background: rgba(251, 191, 36, 0.14); color: #fcd34d; }
          .badge.completed { background: rgba(52, 211, 153, 0.14); color: #6ee7b7; }
          .badge.expired { background: rgba(251, 113, 133, 0.14); color: #fda4af; }
          .badge.canceled { background: rgba(148, 163, 184, 0.14); color: #cbd5e1; }

          .inline-button {
            border: 1px solid rgba(125, 211, 252, 0.24);
            background: rgba(56, 189, 248, 0.12);
            color: #dff7ff;
            border-radius: 12px;
            padding: 9px 12px;
            font: inherit;
            font-size: 13px;
            font-weight: 700;
            cursor: pointer;
          }

          .inline-button:disabled {
            opacity: 0.5;
            cursor: not-allowed;
          }

          .clients {
            display: grid;
            gap: 12px;
          }

          .client-card {
            padding: 16px;
            border-radius: 18px;
            border: 1px solid rgba(148, 163, 184, 0.12);
            background: rgba(8, 17, 31, 0.65);
          }

          .client-card strong {
            display: block;
            margin-bottom: 4px;
            font-size: 1rem;
          }

          .client-card .meta {
            color: var(--muted);
            font-size: 13px;
            line-height: 1.55;
          }

          .empty {
            padding: 24px;
            border: 1px dashed rgba(148, 163, 184, 0.24);
            border-radius: 18px;
            color: var(--muted);
            text-align: center;
          }

          .footer-note {
            margin-top: 18px;
            color: var(--muted);
            font-size: 13px;
          }

          .error {
            margin-top: 14px;
            color: #fda4af;
            font-size: 14px;
          }

          @media (max-width: 1080px) {
            .hero,
            .layout {
              grid-template-columns: 1fr;
            }

            .mini-grid {
              grid-template-columns: repeat(3, minmax(0, 1fr));
            }
          }

          @media (max-width: 760px) {
            .page {
              width: min(100vw - 20px, 1360px);
              padding-top: 16px;
            }

            .hero-card,
            .panel {
              padding: 18px;
              border-radius: 22px;
            }

            .mini-grid {
              grid-template-columns: 1fr;
            }
          }
        </style>
      </head>
      <body>
        <main class="page">
          <section class="hero">
            <article class="hero-card">
              <div class="eyebrow">Panel operativo</div>
              <h1>Citas del día, clientes y cierre manual</h1>
              <p class="lead">
                Este panel consume la API local de Nexo Bot para mostrar las citas de hoy,
                listar los clientes registrados y marcar una cita como cumplida sin salir del navegador.
              </p>
              <div class="actions">
                <button class="button primary" id="refresh-button" type="button">Actualizar datos</button>
                <a class="button secondary" href="/api/whatsapp/qr" style="text-decoration:none; display:inline-flex; align-items:center;">Ver QR de WhatsApp</a>
              </div>
            </article>

            <aside class="mini-grid" id="stats-grid">
              <div class="stat"><span>Citas de hoy</span><strong id="today-total">0</strong></div>
              <div class="stat"><span>Pendientes</span><strong id="pending-total">0</strong></div>
              <div class="stat"><span>Clientes</span><strong id="customers-total">0</strong></div>
            </aside>
          </section>

          <section class="layout">
            <article class="panel">
              <h2>Citas del día</h2>
              <p class="subtle">Se filtran por la zona horaria del sistema y puedes marcarlas como cumplidas con un clic.</p>

              <div class="toolbar">
                <input id="appointment-search" class="search" type="search" placeholder="Buscar por turno, cliente, empresa, teléfono o estado" />
              </div>

              <div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Turno</th>
                      <th>Hora</th>
                      <th>Cliente</th>
                      <th>Empresa</th>
                      <th>Estado</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody id="appointments-body">
                    <tr><td colspan="6">Cargando citas...</td></tr>
                  </tbody>
                </table>
              </div>

              <div class="footer-note" id="appointments-summary"></div>
              <div class="error" id="appointments-error" hidden></div>
            </article>

            <article class="panel">
              <h2>Clientes</h2>
              <p class="subtle">Listado directo desde el endpoint de clientes.</p>

              <div class="toolbar">
                <input id="customer-search" class="search" type="search" placeholder="Buscar cliente o empresa" />
              </div>

              <div class="clients" id="customers-list">
                <div class="empty">Cargando clientes...</div>
              </div>

              <div class="footer-note" id="customers-summary"></div>
              <div class="error" id="customers-error" hidden></div>
            </article>
          </section>
        </main>

        <script id="dashboard-config" type="application/json">${dashboardConfig}</script>
        <script>
          const config = JSON.parse(document.getElementById('dashboard-config').textContent);
          const state = {
            appointments: [],
            customers: [],
            loading: false,
            error: ''
          };

          const dom = {
            todayTotal: document.getElementById('today-total'),
            pendingTotal: document.getElementById('pending-total'),
            customersTotal: document.getElementById('customers-total'),
            appointmentsBody: document.getElementById('appointments-body'),
            appointmentsSummary: document.getElementById('appointments-summary'),
            appointmentsError: document.getElementById('appointments-error'),
            customersList: document.getElementById('customers-list'),
            customersSummary: document.getElementById('customers-summary'),
            customersError: document.getElementById('customers-error'),
            appointmentSearch: document.getElementById('appointment-search'),
            customerSearch: document.getElementById('customer-search'),
            refreshButton: document.getElementById('refresh-button')
          };

          function escapeHtml(value) {
            return String(value).replace(/[&<>'"]/g, function(character) {
              const replacements = {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
              };

              return replacements[character] || character;
            });
          }

          function formatDateTime(value) {
            const date = new Date(value);
            return new Intl.DateTimeFormat('es-CO', {
              dateStyle: 'medium',
              timeStyle: 'short',
              timeZone: config.timeZone
            }).format(date);
          }

          function formatTime(value) {
            const date = new Date(value);
            return new Intl.DateTimeFormat('es-CO', {
              hour: '2-digit',
              minute: '2-digit',
              timeZone: config.timeZone,
              hour12: false
            }).format(date);
          }

          function dateKey(value) {
            const date = new Date(value);
            return new Intl.DateTimeFormat('en-CA', {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              timeZone: config.timeZone
            }).format(date);
          }

          function normalizeText(value) {
            return String(value ?? '').toLowerCase();
          }

          function statusLabel(status) {
            if (status === 'pending') return 'Pendiente';
            if (status === 'completed') return 'Cumplida';
            if (status === 'expired') return 'Vencida';
            if (status === 'canceled') return 'Cancelada';
            return status;
          }

          function isActionable(appointment) {
            return appointment.status === 'pending';
          }

          function renderStats(todayAppointments) {
            dom.todayTotal.textContent = String(todayAppointments.length);
            dom.pendingTotal.textContent = String(todayAppointments.filter((appointment) => appointment.status === 'pending').length);
            dom.customersTotal.textContent = String(state.customers.length);
          }

          function renderAppointments() {
            const search = normalizeText(dom.appointmentSearch.value);
            const todayAppointments = state.appointments.filter((appointment) => dateKey(appointment.startAt) === config.todayKey);
            const filtered = todayAppointments.filter((appointment) => {
              const haystack = [
                appointment.id,
                appointment.dailyTurnNumber,
                appointment.customerId,
                appointment.fullName,
                appointment.businessName,
                appointment.phone,
                appointment.status,
                appointment.appointmentDate,
                appointment.appointmentHour
              ].join(' ');

              return normalizeText(haystack).includes(search);
            });

            renderStats(todayAppointments);

            if (filtered.length === 0) {
              dom.appointmentsBody.innerHTML = '<tr><td colspan="6"><div class="empty">No hay citas que coincidan con el filtro de hoy.</div></td></tr>';
            } else {
              dom.appointmentsBody.innerHTML = filtered.map((appointment) => {
                const badgeClass = appointment.status;
                const actionButton = isActionable(appointment)
                  ? '<button class="inline-button" data-complete="' + appointment.id + '">Marcar cumplida</button>'
                  : '<button class="inline-button" disabled>Sin acciones</button>';

                return '<tr>' +
                  '<td><strong>#' + escapeHtml(String(appointment.dailyTurnNumber).padStart(3, '0')) + '</strong></td>' +
                  '<td><strong>' + escapeHtml(formatTime(appointment.startAt)) + '</strong><br /><span style="color:#94a3b8; font-size:12px;">' + escapeHtml(formatDateTime(appointment.startAt)) + '</span></td>' +
                  '<td><strong>' + escapeHtml(appointment.fullName || 'Sin nombre') + '</strong><br /><span style="color:#94a3b8; font-size:12px;">' + escapeHtml(appointment.phone || '') + '</span></td>' +
                  '<td>' + escapeHtml(appointment.businessName || '-') + '</td>' +
                  '<td><span class="badge ' + escapeHtml(badgeClass) + '">' + escapeHtml(statusLabel(appointment.status)) + '</span></td>' +
                  '<td>' + actionButton + '</td>' +
                '</tr>';
              }).join('');
            }

            dom.appointmentsSummary.textContent = filtered.length + ' cita(s) mostradas de ' + todayAppointments.length + ' para hoy (' + config.todayKey + ').';
          }

          function renderCustomers() {
            const search = normalizeText(dom.customerSearch.value);
            const filtered = state.customers.filter((customer) => {
              const haystack = [customer.fullName, customer.businessName, customer.phone, customer.nit].join(' ');
              return normalizeText(haystack).includes(search);
            });

            if (filtered.length === 0) {
              dom.customersList.innerHTML = '<div class="empty">No hay clientes que coincidan con el filtro.</div>';
            } else {
              dom.customersList.innerHTML = filtered.map((customer) => {
                return '<article class="client-card">' +
                  '<strong>' + escapeHtml(customer.fullName || 'Sin nombre') + '</strong>' +
                  '<div class="meta">Empresa: ' + escapeHtml(customer.businessName || '-') + '</div>' +
                  '<div class="meta">Teléfono: ' + escapeHtml(customer.phone || '-') + '</div>' +
                  '<div class="meta">NIT: ' + escapeHtml(customer.nit || '-') + '</div>' +
                '</article>';
              }).join('');
            }

            dom.customersSummary.textContent = filtered.length + ' cliente(s) mostrados de ' + state.customers.length + '.';
          }

          async function loadData() {
            state.loading = true;
            dom.refreshButton.disabled = true;
            dom.appointmentsError.hidden = true;
            dom.customersError.hidden = true;

            try {
              const [appointmentsResponse, customersResponse] = await Promise.all([
                fetch('/api/appointments'),
                fetch('/api/customers')
              ]);

              if (!appointmentsResponse.ok) {
                throw new Error('No se pudieron cargar las citas.');
              }

              if (!customersResponse.ok) {
                throw new Error('No se pudieron cargar los clientes.');
              }

              const appointmentsPayload = await appointmentsResponse.json();
              const customersPayload = await customersResponse.json();

              state.appointments = Array.isArray(appointmentsPayload.data) ? appointmentsPayload.data : [];
              state.customers = Array.isArray(customersPayload.data) ? customersPayload.data : [];

              renderAppointments();
              renderCustomers();
            } catch (error) {
              const message = error instanceof Error ? error.message : 'Error inesperado';
              dom.appointmentsError.textContent = message;
              dom.customersError.textContent = message;
              dom.appointmentsError.hidden = false;
              dom.customersError.hidden = false;
              dom.appointmentsBody.innerHTML = '<tr><td colspan="5"><div class="empty">No se pudo cargar la información.</div></td></tr>';
              dom.customersList.innerHTML = '<div class="empty">No se pudo cargar la información.</div>';
            } finally {
              state.loading = false;
              dom.refreshButton.disabled = false;
            }
          }

          async function markCompleted(appointmentId) {
            const appointment = state.appointments.find((item) => Number(item.id) === Number(appointmentId));

            if (!appointment) {
              return;
            }

            const response = await fetch('/api/appointments/' + appointmentId, {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                customerId: appointment.customerId,
                appointmentDate: appointment.appointmentDate,
                appointmentHour: appointment.appointmentHour,
                status: 'completed'
              })
            });

            if (!response.ok) {
              const payload = await response.json().catch(function() { return {}; });
              throw new Error(payload.error || 'No se pudo marcar la cita como cumplida.');
            }

            await loadData();
          }

          dom.refreshButton.addEventListener('click', loadData);
          dom.appointmentSearch.addEventListener('input', renderAppointments);
          dom.customerSearch.addEventListener('input', renderCustomers);
          dom.appointmentsBody.addEventListener('click', function(event) {
            const target = event.target;

            if (!(target instanceof HTMLElement)) {
              return;
            }

            const button = target.closest('[data-complete]');
            if (!button) {
              return;
            }

            const appointmentId = button.getAttribute('data-complete');
            if (!appointmentId) {
              return;
            }

            markCompleted(appointmentId).catch(function(error) {
              alert(error instanceof Error ? error.message : 'No se pudo actualizar la cita.');
            });
          });

          loadData().catch(function(error) {
            alert(error instanceof Error ? error.message : 'No se pudo iniciar el panel.');
          });
        </script>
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
      SELECT a.id, a.daily_turn_number AS dailyTurnNumber, a.customer_id AS customerId, a.appointment_date AS appointmentDate,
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
      SELECT a.id, a.daily_turn_number AS dailyTurnNumber, a.customer_id AS customerId, a.appointment_date AS appointmentDate,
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
  const nextDailyTurnRows = await pool.query(
    `
      SELECT COALESCE(MAX(daily_turn_number), 0) + 1 AS nextDailyTurnNumber
      FROM appointments
      WHERE appointment_date = ?
    `,
    [payload.appointmentDate]
  ) as Array<{ nextDailyTurnNumber: number }>;

  const dailyTurnNumber = Number(nextDailyTurnRows[0]?.nextDailyTurnNumber ?? 1);

  await pool.query(
    `
      INSERT INTO appointments (customer_id, daily_turn_number, appointment_date, appointment_hour, start_at, status, canceled_at, cancel_reason)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      payload.customerId,
      dailyTurnNumber,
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
  const nextDailyTurnNumber = nextAppointmentDate === String(currentAppointment.appointmentDate)
    ? Number(currentAppointment.dailyTurnNumber)
    : Number((await pool.query(
      `
        SELECT COALESCE(MAX(daily_turn_number), 0) + 1 AS nextDailyTurnNumber
        FROM appointments
        WHERE appointment_date = ?
      `,
      [nextAppointmentDate]
    ) as Array<{ nextDailyTurnNumber: number }>)[0]?.nextDailyTurnNumber ?? 1);
  const nextCanceledAt = nextStatus === 'canceled'
    ? (payload.canceledAt ?? currentAppointment.canceledAt ?? null)
    : null;
  const nextCancelReason = nextStatus === 'canceled'
    ? (payload.cancelReason ?? currentAppointment.cancelReason ?? 'Cancelado manualmente')
    : null;

  await pool.query(
    `
      UPDATE appointments
      SET customer_id = ?, daily_turn_number = ?, appointment_date = ?, appointment_hour = ?, start_at = ?,
          status = ?, canceled_at = ?, cancel_reason = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    [
      nextCustomerId,
      nextDailyTurnNumber,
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

        if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/dashboard')) {
          sendHtml(response, 200, await buildDashboardPage());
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