import { pool } from '../db/pool';
import { Customer } from '../models/conversation';

export class CustomerService {
  async findByContact(phone: string, whatsappJid: string): Promise<Customer | null> {
    const rows = await pool.query(
      'SELECT id, phone, whatsapp_jid AS whatsappJid, full_name AS fullName, nit, business_name AS businessName FROM customers WHERE phone = ? LIMIT 1',
      [phone]
    );

    if (rows.length > 0) {
      return rows[0] as Customer;
    }

    const fallbackRows = await pool.query(
      'SELECT id, phone, whatsapp_jid AS whatsappJid, full_name AS fullName, nit, business_name AS businessName FROM customers WHERE whatsapp_jid = ? LIMIT 1',
      [whatsappJid]
    );

    if (fallbackRows.length === 0) {
      return null;
    }

    return fallbackRows[0] as Customer;
  }

  async upsertCustomer(phone: string, whatsappJid: string, fullName: string, nit: string, businessName: string): Promise<Customer> {
    await pool.query(
      `
        INSERT INTO customers (phone, whatsapp_jid, full_name, nit, business_name)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(phone) DO UPDATE SET
          whatsapp_jid = excluded.whatsapp_jid,
          full_name = excluded.full_name,
          nit = excluded.nit,
          business_name = excluded.business_name,
          updated_at = CURRENT_TIMESTAMP
      `,
      [phone, whatsappJid, fullName, nit, businessName]
    );

    const customer = await this.findByContact(phone, whatsappJid);
    if (!customer) {
      throw new Error('No se pudo leer el cliente después de guardarlo');
    }

    return customer;
  }
}
