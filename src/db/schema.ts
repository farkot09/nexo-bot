import { pool } from './pool';

export async function ensureSchema(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS customers (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      phone VARCHAR(32) NOT NULL,
      full_name VARCHAR(120) NOT NULL,
      nit VARCHAR(40) NOT NULL,
      business_name VARCHAR(160) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uniq_customers_phone (phone)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS appointments (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      customer_id BIGINT UNSIGNED NOT NULL,
      appointment_date DATE NOT NULL,
      appointment_hour TINYINT UNSIGNED NOT NULL,
      start_at DATETIME NOT NULL,
      status ENUM('booked', 'canceled', 'completed') NOT NULL DEFAULT 'booked',
      canceled_at DATETIME NULL DEFAULT NULL,
      cancel_reason VARCHAR(255) NULL DEFAULT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_appointments_slot (appointment_date, appointment_hour, status),
      KEY idx_appointments_customer_date (customer_id, appointment_date, status),
      CONSTRAINT fk_appointments_customer FOREIGN KEY (customer_id) REFERENCES customers (id)
        ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS appointment_reminders (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      appointment_id BIGINT UNSIGNED NOT NULL,
      reminder_minutes TINYINT UNSIGNED NOT NULL,
      scheduled_for DATETIME NOT NULL,
      sent_at DATETIME NULL DEFAULT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uniq_reminder (appointment_id, reminder_minutes),
      KEY idx_due_reminders (sent_at, scheduled_for),
      CONSTRAINT fk_reminders_appointment FOREIGN KEY (appointment_id) REFERENCES appointments (id)
        ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversation_sessions (
      phone VARCHAR(32) NOT NULL,
      step ENUM('idle', 'awaiting_full_name', 'awaiting_nit', 'awaiting_business_name', 'awaiting_appointment') NOT NULL DEFAULT 'idle',
      payload LONGTEXT NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (phone)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}
