import { appConfig } from '../config/env';
import { pool, SqliteConnection } from '../db/pool';
import { Appointment } from '../models/conversation';
import { buildReminderTimestamp, formatDailyTurnNumber, formatDatabaseDateTime, formatBusinessDateTime, getBusinessHoursForDate, nowInBusinessZone } from '../utils/datetime';

const reminderMinutes = [30, 20, 5];

export class AppointmentService {
  async countForCustomerOnDate(customerId: number, appointmentDate: string, connection?: SqliteConnection): Promise<number> {
    const executor = connection ?? pool;
    const rows = await executor.query(
      `
        SELECT COUNT(*) AS total
        FROM appointments
        WHERE customer_id = ?
          AND appointment_date = ?
          AND status = 'pending'
      `,
      [customerId, appointmentDate]
    );

    return Number(rows[0]?.total ?? 0);
  }

  async countForSlot(appointmentDate: string, appointmentHour: number, connection?: SqliteConnection): Promise<number> {
    const executor = connection ?? pool;
    const rows = await executor.query(
      `
        SELECT COUNT(*) AS total
        FROM appointments
        WHERE appointment_date = ?
          AND appointment_hour = ?
          AND status = 'pending'
      `,
      [appointmentDate, appointmentHour]
    );

    return Number(rows[0]?.total ?? 0);
  }

  async getAvailableHoursForDate(appointmentDate: string): Promise<Array<{ hour: number; remaining: number }>> {
    const availableHours: Array<{ hour: number; remaining: number }> = [];
    const businessHours = getBusinessHoursForDate(appointmentDate);

    for (const hour of businessHours) {
      const booked = await this.countForSlot(appointmentDate, hour);
      const remaining = appConfig.turnCapacityPerHour - booked;

      const slotDateTime = new Date(`${appointmentDate}T${hour.toString().padStart(2, '0')}:00:00`);
      if (remaining > 0 && slotDateTime.getTime() > nowInBusinessZone().toJSDate().getTime()) {
        availableHours.push({ hour, remaining });
      }
    }

    return availableHours;
  }

  async getActiveAppointmentByPhone(phone: string): Promise<Appointment | null> {
    const rows = await pool.query(
      `
        SELECT a.id, a.daily_turn_number AS dailyTurnNumber, a.customer_id AS customerId, a.appointment_date AS appointmentDate,
               a.appointment_hour AS appointmentHour, a.start_at AS startAt, a.status
        FROM appointments a
        INNER JOIN customers c ON c.id = a.customer_id
        WHERE (c.phone = ? OR c.whatsapp_jid = ?)
          AND a.status = 'pending'
        ORDER BY a.start_at ASC
        LIMIT 1
      `,
      [phone, phone]
    );

    if (rows.length === 0) {
      return null;
    }

    return rows[0] as Appointment;
  }

  async getActiveAppointmentByCustomerId(customerId: number): Promise<Appointment | null> {
    const rows = await pool.query(
      `
        SELECT id, daily_turn_number AS dailyTurnNumber, customer_id AS customerId, appointment_date AS appointmentDate,
               appointment_hour AS appointmentHour, start_at AS startAt, status
        FROM appointments
        WHERE customer_id = ?
          AND status = 'pending'
        ORDER BY start_at ASC
        LIMIT 1
      `,
      [customerId]
    );

    if (rows.length === 0) {
      return null;
    }

    return rows[0] as Appointment;
  }

  async createAppointment(customerId: number, appointmentDate: string, appointmentHour: number, startAt: Date): Promise<Appointment> {
    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      if (startAt.getTime() <= nowInBusinessZone().toJSDate().getTime()) {
        throw new Error('No puedes agendar un turno en el pasado.');
      }

      const dailyCount = await this.countForCustomerOnDate(customerId, appointmentDate, connection);
      if (dailyCount >= appConfig.maxTurnsPerUserPerDay) {
        throw new Error(`Solo puedes tomar ${appConfig.maxTurnsPerUserPerDay} turno(s) por día.`);
      }

      const slotCount = await this.countForSlot(appointmentDate, appointmentHour, connection);
      if (slotCount >= appConfig.turnCapacityPerHour) {
        throw new Error('No hay cupos disponibles para esa hora.');
      }

      const nextDailyTurnRows = await connection.query(
        `
          SELECT COALESCE(MAX(daily_turn_number), 0) + 1 AS nextDailyTurnNumber
          FROM appointments
          WHERE appointment_date = ?
        `,
        [appointmentDate]
      ) as Array<{ nextDailyTurnNumber: number }>;

      const dailyTurnNumber = Number(nextDailyTurnRows[0]?.nextDailyTurnNumber ?? 1);

      const inserted = await connection.query(
        `
          INSERT INTO appointments (customer_id, daily_turn_number, appointment_date, appointment_hour, start_at, status)
          VALUES (?, ?, ?, ?, ?, 'pending')
        `,
        [customerId, dailyTurnNumber, appointmentDate, appointmentHour, formatDatabaseDateTime(startAt)]
      );

      const appointmentId = Number(inserted.insertId);

      await this.createReminders(connection, appointmentId, startAt);

      await connection.commit();

      return {
        id: appointmentId,
        dailyTurnNumber,
        customerId,
        appointmentDate,
        appointmentHour,
        startAt,
        status: 'pending'
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async cancelActiveAppointment(phone: string, reason = 'Cancelado por el usuario'): Promise<Appointment | null> {
    const appointment = await this.getActiveAppointmentByPhone(phone);
    if (!appointment) {
      return null;
    }

    await pool.query(
      `
        UPDATE appointments
        SET status = 'canceled', canceled_at = CURRENT_TIMESTAMP, cancel_reason = ?
        WHERE id = ?
      `,
      [reason, appointment.id]
    );

    return appointment;
  }

  async cancelActiveAppointmentByCustomerId(customerId: number, reason = 'Cancelado por el usuario'): Promise<Appointment | null> {
    const appointment = await this.getActiveAppointmentByCustomerId(customerId);
    if (!appointment) {
      return null;
    }

    await pool.query(
      `
        UPDATE appointments
        SET status = 'canceled', canceled_at = CURRENT_TIMESTAMP, cancel_reason = ?
        WHERE id = ?
      `,
      [reason, appointment.id]
    );

    return appointment;
  }

  async getDueReminders(limit = 50): Promise<Array<{ reminderId: number; reminderMinutes: number; appointmentId: number; phone: string; whatsappJid: string | null; fullName: string; businessName: string; startAt: string; scheduledFor: string }>> {
    const nowIso = new Date().toISOString();
    const rows = await pool.query(
      `
        SELECT r.id AS reminderId, r.reminder_minutes AS reminderMinutes, a.id AS appointmentId,
               c.phone, c.whatsapp_jid AS whatsappJid, c.full_name AS fullName, c.business_name AS businessName,
               a.start_at AS startAt,
               r.scheduled_for AS scheduledFor
        FROM appointment_reminders r
        INNER JOIN appointments a ON a.id = r.appointment_id
        INNER JOIN customers c ON c.id = a.customer_id
        WHERE r.sent_at IS NULL
          AND r.scheduled_for <= ?
          AND a.status = 'pending'
        ORDER BY r.scheduled_for ASC
        LIMIT ?
      `,
      [nowIso, limit]
    );

    return rows as Array<{ reminderId: number; reminderMinutes: number; appointmentId: number; phone: string; whatsappJid: string | null; fullName: string; businessName: string; startAt: string; scheduledFor: string }>;
  }

  async expireOverdueAppointments(): Promise<number> {
    const cutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const result = await pool.query(
      `
        UPDATE appointments
        SET status = 'expired', updated_at = CURRENT_TIMESTAMP
        WHERE status = 'pending'
          AND start_at <= ?
      `,
      [cutoff]
    );

    return Number(result.affectedRows ?? 0);
  }

  async markReminderAsSent(reminderId: number): Promise<void> {
    await pool.query('UPDATE appointment_reminders SET sent_at = CURRENT_TIMESTAMP WHERE id = ?', [reminderId]);
  }

  private async createReminders(connection: SqliteConnection, appointmentId: number, startAt: Date): Promise<void> {
    for (const minutesBefore of reminderMinutes) {
      await connection.query(
        `
          INSERT INTO appointment_reminders (appointment_id, reminder_minutes, scheduled_for)
          VALUES (?, ?, ?)
        `,
        [appointmentId, minutesBefore, formatDatabaseDateTime(buildReminderTimestamp(startAt, minutesBefore))]
      );
    }
  }
}
