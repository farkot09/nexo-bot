import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

loadEnv();

const envSchema = z.object({
  APP_PORT: z.string().default('3000'),
  APP_TIMEZONE: z.string().default('America/Bogota'),
  TURN_CAPACITY_PER_HOUR: z.string().default('5'),
  MAX_TURNS_PER_USER_PER_DAY: z.string().default('1'),
  SQLITE_PATH: z.string().default('data/nexo-bot.sqlite'),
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

export const sqliteConfig = {
  filePath: env.SQLITE_PATH
};
