import { pool } from './pool';

export async function ensureSchema(): Promise<void> {
  const connection = await pool.getConnection();

  try {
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

    await connection.query(`
      CREATE TABLE IF NOT EXISTS appointments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL,
        appointment_date TEXT NOT NULL,
        appointment_hour INTEGER NOT NULL,
        start_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'canceled', 'completed')),
        canceled_at TEXT NULL,
        cancel_reason TEXT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);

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
    await connection.query(`CREATE INDEX IF NOT EXISTS idx_due_reminders ON appointment_reminders (sent_at, scheduled_for)`);
  } finally {
    connection.release();
  }
}
