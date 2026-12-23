import type { ScheduleDay, ScheduleItem } from '@/types';

export interface NextReleaseTarget {
  day: ScheduleDay;
  dayIndex: number;
  item: ScheduleItem;
  itemIndex: number;
  isToday: boolean;
  isTomorrow: boolean;
  timeLabel: string;
}

const JS_DAY_TO_SCHEDULE_ID = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

const JS_DAY_TO_ITALIAN_NAME = [
  'domenica',
  'lunedi',
  'martedi',
  'mercoledi',
  'giovedi',
  'venerdi',
  'sabato',
] as const;

function normalizeDayName(name?: string): string {
  if (!name) return '';
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function getDayIdFromDate(date: Date = new Date()): string {
  return JS_DAY_TO_SCHEDULE_ID[date.getDay()];
}

export function parseScheduleTimeToMinutes(time?: string): number | null {
  if (!time) return null;
  const match = time.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function normalizeTimestampMs(timestamp?: number): number | null {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) {
    return null;
  }
  return timestamp < 1e12 ? timestamp * 1000 : timestamp;
}

function isSameLocalDate(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function buildScheduleItemKey(item: ScheduleItem, index: number): string {
  return `${item.id}-${item.time}-${index}`;
}

export function findTodayScheduleDay(
  days: ScheduleDay[] | undefined,
  now: Date = new Date()
): { day: ScheduleDay; index: number } | null {
  if (!days || days.length === 0) return null;

  const targetDayId = getDayIdFromDate(now);
  const byIdIndex = days.findIndex(
    (d) => d.dayId?.trim().toLowerCase() === targetDayId
  );
  if (byIdIndex >= 0) {
    return { day: days[byIdIndex], index: byIdIndex };
  }

  const targetItalianName = JS_DAY_TO_ITALIAN_NAME[now.getDay()];
  const byNameIndex = days.findIndex(
    (d) => normalizeDayName(d.dayName) === targetItalianName
  );
  if (byNameIndex >= 0) {
    return { day: days[byNameIndex], index: byNameIndex };
  }

  const markedTodayIndex = days.findIndex((d) => d.isToday);
  if (markedTodayIndex >= 0) {
    return { day: days[markedTodayIndex], index: markedTodayIndex };
  }

  return { day: days[0], index: 0 };
}

function isItemUpcomingToday(item: ScheduleItem, now: Date, nowMinutes: number): boolean {
  if (item.isDone || item.isPause) return false;

  const tsMs = normalizeTimestampMs(item.timestamp);
  if (tsMs !== null && isSameLocalDate(new Date(tsMs), now)) {
    return tsMs > now.getTime();
  }

  const itemMinutes = parseScheduleTimeToMinutes(item.time);
  if (itemMinutes !== null) {
    return itemMinutes > nowMinutes;
  }

  return false;
}

function getItemSortKeyToday(item: ScheduleItem, now: Date): number {
  const tsMs = normalizeTimestampMs(item.timestamp);
  if (tsMs !== null && isSameLocalDate(new Date(tsMs), now)) {
    return tsMs;
  }
  const itemMinutes = parseScheduleTimeToMinutes(item.time);
  if (itemMinutes !== null) {
    const d = new Date(now);
    d.setHours(Math.floor(itemMinutes / 60), itemMinutes % 60, 0, 0);
    return d.getTime();
  }
  return Number.POSITIVE_INFINITY;
}

function formatNextReleaseTimeLabel(
  day: ScheduleDay,
  item: ScheduleItem,
  options: { isToday: boolean; isTomorrow: boolean; wrapped: boolean }
): string {
  const timeStr = item.time?.trim() || '';

  if (options.isToday) {
    return timeStr ? `OGGI · ${timeStr}` : 'OGGI';
  }

  const dayName = day.dayName?.trim() || '';
  const dayLabel = options.wrapped ? '' : day.dayLabel?.trim() || '';
  const dayParts = [dayName, dayLabel].filter(Boolean).join(' ');

  if (options.isTomorrow) {
    const prefix = dayParts ? `DOMANI, ${dayParts}` : 'DOMANI';
    return timeStr ? `${prefix} - ${timeStr}` : prefix;
  }

  if (dayParts) {
    return timeStr ? `${dayParts} - ${timeStr}` : dayParts;
  }

  return timeStr;
}

export function findNextReleaseTarget(
  days: ScheduleDay[] | undefined,
  now: Date = new Date()
): NextReleaseTarget | null {
  const todayMatch = findTodayScheduleDay(days, now);
  if (!todayMatch || !days) return null;

  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  // 1. Look for the earliest upcoming (non-done, non-paused) item in today's list
  let bestTodayIndex = -1;
  let bestTodaySortKey = Number.POSITIVE_INFINITY;

  for (let i = 0; i < todayMatch.day.items.length; i++) {
    const item = todayMatch.day.items[i];
    if (!isItemUpcomingToday(item, now, nowMinutes)) continue;
    const sortKey = getItemSortKeyToday(item, now);
    if (sortKey < bestTodaySortKey) {
      bestTodaySortKey = sortKey;
      bestTodayIndex = i;
    }
  }

  if (bestTodayIndex >= 0) {
    const item = todayMatch.day.items[bestTodayIndex];
    return {
      day: todayMatch.day,
      dayIndex: todayMatch.index,
      item,
      itemIndex: bestTodayIndex,
      isToday: true,
      isTomorrow: false,
      timeLabel: formatNextReleaseTimeLabel(todayMatch.day, item, {
        isToday: true,
        isTomorrow: false,
        wrapped: false,
      }),
    };
  }

  // 2. Otherwise pick the first non-paused item of the next day (wrapping only if needed)
  if (days.length > 1) {
    for (let offset = 1; offset < days.length; offset++) {
      const rawIndex = todayMatch.index + offset;
      const wrapped = rawIndex >= days.length;
      const nextDayIndex = rawIndex % days.length;
      const nextDay = days[nextDayIndex];
      if (!nextDay || nextDay.items.length === 0) continue;

      const firstPlayableIndex = nextDay.items.findIndex((it) => !it.isPause);
      if (firstPlayableIndex < 0) continue;

      const item = nextDay.items[firstPlayableIndex];
      const isTomorrow = offset === 1;
      return {
        day: nextDay,
        dayIndex: nextDayIndex,
        item,
        itemIndex: firstPlayableIndex,
        isToday: false,
        isTomorrow,
        timeLabel: formatNextReleaseTimeLabel(nextDay, item, {
          isToday: false,
          isTomorrow,
          wrapped,
        }),
      };
    }
  }

  return null;
}
