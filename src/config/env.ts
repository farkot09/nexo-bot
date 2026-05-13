import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

loadEnv();

const envSchema = z.object({
  APP_PORT: z.string().default('3000'),
  APP_TIMEZONE: z.string().default('America/Bogota'),
  TURN_CAPACITY_PER_HOUR: z.string().default('5'),
  MAX_TURNS_PER_USER_PER_DAY: z.string().default('1'),
  DB_HOST: z.string().min(1),
  DB_PORT: z.string().default('3306'),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().min(1),
  WHATSAPP_CLIENT_ID: z.string().default('nexo-bot')
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Variables de entorno inválidas:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const env = parsed.data;

export const appConfig = {
  port: Number(env.APP_PORT),
  timezone: env.APP_TIMEZONE,
  turnCapacityPerHour: Number(env.TURN_CAPACITY_PER_HOUR),
  maxTurnsPerUserPerDay: Number(env.MAX_TURNS_PER_USER_PER_DAY),
  whatsappClientId: env.WHATSAPP_CLIENT_ID
};

export const dbConfig = {
  host: env.DB_HOST,
  port: Number(env.DB_PORT),
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME
};
