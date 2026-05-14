import { pool } from './pool';

async function createAppointmentsTable(connection: Awaited<ReturnType<typeof pool.getConnection>>): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      daily_turn_number INTEGER NOT NULL,
      appointment_date TEXT NOT NULL,
      appointment_hour INTEGER NOT NULL,
      start_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'canceled', 'completed', 'expired')),
      canceled_at TEXT NULL,
      cancel_reason TEXT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE CASCADE ON UPDATE CASCADE
    )
  `);
}

async function createAppointmentRemindersTable(connection: Awaited<ReturnType<typeof pool.getConnection>>): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS appointment_reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER NOT NULL,
      reminder_minutes INTEGER NOT NULL,
      scheduled_for TEXT NOT NULL,
      sent_at TEXT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (appointment_id, reminder_minutes),
      FOREIGN KEY (appointment_id) REFERENCES appointments (id) ON DELETE CASCADE ON UPDATE CASCADE
    )
  `);
}

export async function ensureSchema(): Promise<void> {
  const connection = await pool.getConnection();

  try {
    await connection.query('PRAGMA foreign_keys = ON');

    await connection.query(`
      CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phone TEXT NOT NULL UNIQUE,
        whatsapp_jid TEXT NULL,
        full_name TEXT NOT NULL,
        nit TEXT NOT NULL,
        business_name TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const appointmentSchemaRows = await connection.query(
      `
        SELECT sql
        FROM sqlite_master
        WHERE type = 'table'
          AND name = 'appointments'
        LIMIT 1
      `
    ) as Array<{ sql: string | null }>;

    const appointmentTableSql = appointmentSchemaRows[0]?.sql ?? null;
    const appointmentColumns = await connection.query('PRAGMA table_info(appointments)') as Array<{ name: string }>;
    const hasDailyTurnNumber = appointmentColumns.some((column) => column.name === 'daily_turn_number');

    if (!appointmentTableSql) {
      await createAppointmentsTable(connection);
    } else if (appointmentTableSql.includes("'booked'") || !hasDailyTurnNumber) {
      await connection.beginTransaction();

      try {
        await connection.query('PRAGMA foreign_keys = OFF');
        await connection.query('ALTER TABLE appointments RENAME TO appointments_legacy');
        await createAppointmentsTable(connection);
        const legacyAppointments = await connection.query(
          `
            SELECT id, customer_id AS customerId, appointment_date AS appointmentDate, appointment_hour AS appointmentHour,
                   start_at AS startAt, status, canceled_at AS canceledAt, cancel_reason AS cancelReason,
                   created_at AS createdAt, updated_at AS updatedAt
            FROM appointments_legacy
            ORDER BY appointment_date ASC, start_at ASC, id ASC
          `
        ) as Array<{
          id: number;
          customerId: number;
          appointmentDate: string;
          appointmentHour: number;
          startAt: string;
          status: 'booked' | 'pending' | 'canceled' | 'completed' | 'expired';
          canceledAt: string | null;
          cancelReason: string | null;
          createdAt: string;
          updatedAt: string;
        }>;

        const turnCounters = new Map<string, number>();

        for (const appointment of legacyAppointments) {
          const nextTurnNumber = (turnCounters.get(appointment.appointmentDate) ?? 0) + 1;
          turnCounters.set(appointment.appointmentDate, nextTurnNumber);

          await connection.query(
            `
              INSERT INTO appointments (
                id, customer_id, daily_turn_number, appointment_date, appointment_hour, start_at,
                status, canceled_at, cancel_reason, created_at, updated_at
              )
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
            [
              appointment.id,
              appointment.customerId,
              nextTurnNumber,
              appointment.appointmentDate,
              appointment.appointmentHour,
              appointment.startAt,
              appointment.status === 'booked' ? 'pending' : appointment.status,
              appointment.canceledAt,
              appointment.cancelReason,
              appointment.createdAt,
              appointment.updatedAt
            ]
          );
        }

        await connection.query('DROP TABLE appointments_legacy');
        await connection.query('PRAGMA foreign_keys = ON');
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        await connection.query('PRAGMA foreign_keys = ON');
        throw error;
      }
    } else {
      await createAppointmentsTable(connection);
    }

    const reminderSchemaRows = await connection.query(
      `
        SELECT sql
        FROM sqlite_master
        WHERE type = 'table'
          AND name = 'appointment_reminders'
        LIMIT 1
      `
    ) as Array<{ sql: string | null }>;

    const reminderTableSql = reminderSchemaRows[0]?.sql ?? null;

    if (!reminderTableSql) {
      await createAppointmentRemindersTable(connection);
    } else if (reminderTableSql.includes('appointments_legacy')) {
      await connection.beginTransaction();

      try {
        await connection.query('PRAGMA foreign_keys = OFF');
        await connection.query('ALTER TABLE appointment_reminders RENAME TO appointment_reminders_legacy');
        await createAppointmentRemindersTable(connection);
        await connection.query(`
          INSERT INTO appointment_reminders (
            id, appointment_id, reminder_minutes, scheduled_for, sent_at, created_at
          )
          SELECT
            id,
            appointment_id,
            reminder_minutes,
            scheduled_for,
            sent_at,
            created_at
          FROM appointment_reminders_legacy
        `);
        await connection.query('DROP TABLE appointment_reminders_legacy');
        await connection.query('PRAGMA foreign_keys = ON');
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        await connection.query('PRAGMA foreign_keys = ON');
        throw error;
      }
    } else {
      await createAppointmentRemindersTable(connection);
    }

    await connection.query(`
      CREATE TABLE IF NOT EXISTS conversation_sessions (
        phone TEXT PRIMARY KEY,
        step TEXT NOT NULL DEFAULT 'idle' CHECK (
          step IN ('idle', 'awaiting_full_name', 'awaiting_nit', 'awaiting_business_name', 'awaiting_appointment', 'awaiting_date_selection', 'awaiting_time_selection')
        ),
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await connection.query(`CREATE INDEX IF NOT EXISTS idx_appointments_slot ON appointments (appointment_date, appointment_hour, status)`);
    await connection.query(`CREATE INDEX IF NOT EXISTS idx_appointments_customer_date ON appointments (customer_id, appointment_date, status)`);
    await connection.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_daily_turn ON appointments (appointment_date, daily_turn_number)`);
    await connection.query(`CREATE INDEX IF NOT EXISTS idx_due_reminders ON appointment_reminders (sent_at, scheduled_for)`);
  } finally {
    connection.release();
  }
}
