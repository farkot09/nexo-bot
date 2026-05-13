import { pool } from '../db/pool';
import { Customer } from '../models/conversation';

export class CustomerService {
  async findByPhone(phone: string): Promise<Customer | null> {
    const rows = await pool.query(
      'SELECT id, phone, full_name AS fullName, nit, business_name AS businessName FROM customers WHERE phone = ? LIMIT 1',
      [phone]
    );

    if (rows.length === 0) {
      return null;
    }

    return rows[0] as Customer;
  }

  async upsertCustomer(phone: string, fullName: string, nit: string, businessName: string): Promise<Customer> {
    await pool.query(
      `
        INSERT INTO customers (phone, full_name, nit, business_name)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          full_name = VALUES(full_name),
          nit = VALUES(nit),
          business_name = VALUES(business_name),
          updated_at = CURRENT_TIMESTAMP
      `,
      [phone, fullName, nit, businessName]
    );

    const customer = await this.findByPhone(phone);
    if (!customer) {
      throw new Error('No se pudo leer el cliente después de guardarlo');
    }

    return customer;
  }
}
