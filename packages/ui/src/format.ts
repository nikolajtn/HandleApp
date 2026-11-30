const kr = new Intl.NumberFormat('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'long' });

export const formatKr = (n: number): string => kr.format(n);

export const formatDate = (iso: string): string => date.format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

/** ISO week number, as Danes name weeks ("uge 49"). */
export function isoWeek(iso: string): number {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
}

/** The plan is for the week starting on its Sunday, so name it after the days we eat. */
export const weekLabel = (weekStart: string): string => {
  const monday = new Date(`${weekStart.slice(0, 10)}T12:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() + 1);
  return `Uge ${isoWeek(monday.toISOString())}`;
};

export const statusLabel: Record<string, string> = {
  draft: 'Kladde',
  approved: 'Godkendt',
  in_cart: 'I kurven',
  ordered: 'Bestilt',
  rated: 'Bedømt',
};

export const glutenLabel: Record<string, string> = {
  approved: 'Godkendt',
  waiting: 'Venter på godkendelse',
  'blocked-by-label': 'Indeholder gluten',
};
