import { DateTime } from 'luxon';
import { appConfig } from '../config/env';

const spanishWeekdays = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

interface BusinessHourRange {
  startHour: number;
  endHour: number;
}

export function normalizePhone(rawPhone: string): string {
  return rawPhone.replace(/@c\.us$/u, '').replace(/\D+/gu, '');
}

export function nowInBusinessZone(): DateTime {
  return DateTime.now().setZone(appConfig.timezone);
}

function parseBusinessHourRanges(rawRanges: string): BusinessHourRange[] {
  const trimmed = rawRanges.trim();
  if (!trimmed) {
    return [];
  }

  return trimmed.split(',').map((range) => range.trim()).filter(Boolean).map((range) => {
    const match = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/u.exec(range);

    if (!match) {
      throw new Error(`Rango de horario inválido: ${range}`);
    }

    const startHour = Number(match[1]);
    const startMinute = Number(match[2]);
    const endHour = Number(match[3]);
    const endMinute = Number(match[4]);

    if ([startHour, startMinute, endHour, endMinute].some((value) => Number.isNaN(value))) {
      throw new Error(`Rango de horario inválido: ${range}`);
    }

    if (startMinute !== 0 || endMinute !== 0) {
      throw new Error(`Solo se permiten horas exactas en el rango: ${range}`);
    }

    if (startHour < 0 || startHour > 23 || endHour < 0 || endHour > 23 || startHour > endHour) {
      throw new Error(`Rango de horario inválido: ${range}`);
    }

    return { startHour, endHour };
  });
}

function expandBusinessHourRanges(ranges: BusinessHourRange[]): number[] {
  const hours = new Set<number>();

  for (const range of ranges) {
    for (let hour = range.startHour; hour <= range.endHour; hour += 1) {
      hours.add(hour);
    }
  }

  return Array.from(hours).sort((left, right) => left - right);
}

export function getBusinessHoursForDate(appointmentDate: string): number[] {
  const dateTime = DateTime.fromFormat(appointmentDate, 'yyyy-LL-dd', { zone: appConfig.timezone });
  if (!dateTime.isValid) {
    return [];
  }

  const rawHours = dateTime.weekday === 6
    ? appConfig.appointmentSaturdayHours
    : dateTime.weekday === 7
      ? appConfig.appointmentSundayHours
      : appConfig.appointmentWeekdayHours;

  return expandBusinessHourRanges(parseBusinessHourRanges(rawHours));
}

export function formatDailyTurnNumber(turnNumber: number): string {
  return turnNumber.toString().padStart(3, '0');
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
