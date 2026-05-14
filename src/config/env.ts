import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

loadEnv();

const envSchema = z.object({
  APP_PORT: z.string().default('3000'),
  APP_TIMEZONE: z.string().default('America/Bogota'),
  TURN_CAPACITY_PER_HOUR: z.string().default('5'),
  MAX_TURNS_PER_USER_PER_DAY: z.string().default('1'),
  APPOINTMENT_WEEKDAY_HOURS: z.string().default('08:00-11:00,14:00-17:00'),
  APPOINTMENT_SATURDAY_HOURS: z.string().default('08:00-11:00'),
  APPOINTMENT_SUNDAY_HOURS: z.string().default(''),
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
  appointmentWeekdayHours: env.APPOINTMENT_WEEKDAY_HOURS,
  appointmentSaturdayHours: env.APPOINTMENT_SATURDAY_HOURS,
  appointmentSundayHours: env.APPOINTMENT_SUNDAY_HOURS,
  whatsappClientId: env.WHATSAPP_CLIENT_ID
};

export const sqliteConfig = {
  filePath: env.SQLITE_PATH
};
