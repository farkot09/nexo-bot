import { DateTime } from 'luxon';
import { appConfig } from '../config/env';

const spanishWeekdays = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

export function normalizePhone(rawPhone: string): string {
  return rawPhone.replace(/@c\.us$/u, '').replace(/\D+/gu, '');
}

export function nowInBusinessZone(): DateTime {
  return DateTime.now().setZone(appConfig.timezone);
}

export function getUpcomingAppointmentDates(count = 7): Array<{ value: string; label: string }> {
  const baseDate = nowInBusinessZone().startOf('day');

  return Array.from({ length: count }, (_, index) => {
    const date = baseDate.plus({ days: index });
    return {
      value: date.toFormat('yyyy-LL-dd'),
      label: `${spanishWeekdays[date.weekday - 1]} ${date.toFormat('dd/LL')}`
    };
  });
}

export function formatHourLabel(hour: number): string {
  return `${hour.toString().padStart(2, '0')}:00`;
}

export function formatDatabaseDateTime(value: Date): string {
  return DateTime.fromJSDate(value, { zone: appConfig.timezone }).toUTC().toISO({ suppressMilliseconds: false }) ?? value.toISOString();
}

export function parseAppointmentInput(input: string): { appointmentDate: string; appointmentHour: number; startAt: Date } | null {
  const trimmed = input.trim();
  const match = /^([0-9]{4}-[0-9]{2}-[0-9]{2})\s+([0-9]{1,2})(?::([0-9]{2}))?$/.exec(trimmed);

  if (!match) {
    return null;
  }

  const [, datePart, hourPart, minutePart = '00'] = match;
  const hour = Number(hourPart);
  const minute = Number(minutePart);

  if (Number.isNaN(hour) || hour < 0 || hour > 23 || minute !== 0) {
    return null;
  }

  const dateTime = DateTime.fromFormat(`${datePart} ${hour.toString().padStart(2, '0')}:00`, 'yyyy-MM-dd HH:mm', {
    zone: appConfig.timezone
  });

  if (!dateTime.isValid) {
    return null;
  }

  return {
    appointmentDate: dateTime.toFormat('yyyy-LL-dd'),
    appointmentHour: dateTime.hour,
    startAt: dateTime.startOf('hour').toJSDate()
  };
}

export function formatBusinessDateTime(value: Date | string): string {
  const dateTime = typeof value === 'string'
    ? DateTime.fromISO(value, { zone: 'utc' }).setZone(appConfig.timezone)
    : DateTime.fromJSDate(value, { zone: appConfig.timezone });

  return dateTime.toFormat('yyyy-LL-dd HH:mm');
}

export function buildReminderTimestamp(startAt: Date, minutesBefore: number): Date {
  return DateTime.fromJSDate(startAt, { zone: appConfig.timezone }).minus({ minutes: minutesBefore }).toJSDate();
}
