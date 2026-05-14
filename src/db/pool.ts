import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { sqliteConfig } from '../config/env';

function isSelectQuery(sql: string): boolean {
  return /^\s*(select|with|explain)/i.test(sql) || /^\s*pragma\b/i.test(sql) && !/=/u.test(sql);
}

function openDatabase(): Database.Database {
  const filePath = path.resolve(process.cwd(), sqliteConfig.filePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  const database = new Database(filePath);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  database.pragma('busy_timeout = 30000');

  return database;
}

const database = openDatabase();

async function execute(sql: string, params: unknown[] = []): Promise<any> {
  const statement = database.prepare(sql);

  if (isSelectQuery(sql)) {
    return statement.all(...params) as Array<Record<string, unknown>>;
  }

  const result = statement.run(...params);
  return {
    insertId: Number(result.lastInsertRowid ?? 0),
    affectedRows: result.changes
  };
}

export class SqliteConnection {
  async query(sql: string, params: unknown[] = []): Promise<any> {
    return execute(sql, params);
  }

  async beginTransaction(): Promise<void> {
    database.exec('BEGIN TRANSACTION');
  }

  async commit(): Promise<void> {
    database.exec('COMMIT');
  }

  async rollback(): Promise<void> {
    database.exec('ROLLBACK');
  }

  release(): void {}
}

export const pool = {
  async query(sql: string, params: unknown[] = []): Promise<any> {
    return execute(sql, params);
  },
  async getConnection(): Promise<SqliteConnection> {
    return new SqliteConnection();
  },
  async end(): Promise<void> {
    if (database.open) {
      database.close();
    }
  }
};
