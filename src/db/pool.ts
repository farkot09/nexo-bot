import mariadb from 'mariadb';
import { dbConfig } from '../config/env';

export const pool = mariadb.createPool({
  host: dbConfig.host,
  port: dbConfig.port,
  user: dbConfig.user,
  password: dbConfig.password,
  database: dbConfig.database,
  connectionLimit: 10,
  multipleStatements: false
});
