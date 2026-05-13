import { pool } from '../db/pool';
import { ConversationPayload, ConversationSession, ConversationStep } from '../models/conversation';

const emptyPayload: ConversationPayload = {};

export class ConversationService {
  async getSession(phone: string): Promise<ConversationSession> {
    const rows = await pool.query(
      'SELECT phone, step, payload FROM conversation_sessions WHERE phone = ? LIMIT 1',
      [phone]
    );

    if (rows.length === 0) {
      return {
        phone,
        step: 'idle',
        payload: { ...emptyPayload }
      };
    }

    const row = rows[0] as { phone: string; step: ConversationStep; payload: string };

    return {
      phone: row.phone,
      step: row.step,
      payload: this.parsePayload(row.payload)
    };
  }

  async saveSession(phone: string, step: ConversationStep, payload: ConversationPayload): Promise<void> {
    await pool.query(
      `
        INSERT INTO conversation_sessions (phone, step, payload)
        VALUES (?, ?, ?)
        ON CONFLICT(phone) DO UPDATE SET step = excluded.step, payload = excluded.payload, updated_at = CURRENT_TIMESTAMP
      `,
      [phone, step, JSON.stringify(payload)]
    );
  }

  async clearSession(phone: string): Promise<void> {
    await pool.query('DELETE FROM conversation_sessions WHERE phone = ?', [phone]);
  }

  private parsePayload(payload: string): ConversationPayload {
    try {
      const parsed = JSON.parse(payload) as ConversationPayload;
      return parsed ?? { ...emptyPayload };
    } catch {
      return { ...emptyPayload };
    }
  }
}
