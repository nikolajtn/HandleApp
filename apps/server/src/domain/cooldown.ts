// Dishes don't come back too soon, and dishes we disliked don't come back at all.

import type { DishServing, HouseholdConfig } from './types.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole weeks from a to b (b later than a gives a positive number). */
export function weeksBetween(aIsoDate: string, bIsoDate: string): number {
  const a = Date.parse(`${aIsoDate.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${bIsoDate.slice(0, 10)}T00:00:00Z`);
  return Math.floor((b - a) / (7 * DAY_MS));
}

export function addWeeks(isoDate: string, weeks: number): string {
  const t = Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`) + weeks * 7 * DAY_MS;
  return new Date(t).toISOString().slice(0, 10);
}

export type CooldownVerdict =
  | { ok: true }
  | { ok: false; reason: 'cooldown'; lastServed: string; availableFrom: string }
  | { ok: false; reason: 'retired'; averageScore: number };

export function checkDishCooldown(
  dishId: string,
  weekStart: string,
  servings: readonly DishServing[],
  averageScore: number | undefined,
  config: Pick<HouseholdConfig, 'dishCooldown'>,
): CooldownVerdict {
  const { minWeeksBeforeRepeat, neverRepeatBelowScore } = config.dishCooldown;

  if (averageScore !== undefined && averageScore < neverRepeatBelowScore) {
    return { ok: false, reason: 'retired', averageScore };
  }

  const lastServed = servings
    .filter((s) => s.dishId === dishId && s.weekStart <= weekStart)
    .map((s) => s.weekStart)
    .sort()
    .at(-1);

  if (lastServed === undefined) return { ok: true };

  const gap = weeksBetween(lastServed, weekStart);
  // A gap of exactly minWeeksBeforeRepeat is allowed: "not within 3 weeks"
  // means week 4 is fine. Served 1 Nov, minWeeks 3 → allowed from 29 Nov.
  if (gap > minWeeksBeforeRepeat) return { ok: true };
  return {
    ok: false,
    reason: 'cooldown',
    lastServed,
    availableFrom: addWeeks(lastServed, minWeeksBeforeRepeat + 1),
  };
}
