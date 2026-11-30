import type { DishIcon as Icon } from '@madplan/contracts';

// Simple line glyphs, one per kind of dish. Placeholder for AI images later.
const paths: Record<Icon, string> = {
  soup: 'M8 22h28a14 14 0 0 1-28 0Zm6-8c0-3 3-3 3-6M22 14c0-3 3-3 3-6M30 14c0-3 3-3 3-6',
  curry: 'M6 22h32a16 12 0 0 1-32 0Zm8-2c2-5 6-7 10-5s7 0 8-3',
  pasta: 'M8 24h28a14 12 0 0 1-28 0Zm4-2c4-8 8 0 12-8s8 0 12-6M14 22c3-4 6 2 9-4',
  oven: 'M6 16h32v18H6Zm4 4h24M12 12h20',
  salad: 'M6 22h32a16 12 0 0 1-32 0Zm8-2c0-6 4-8 8-8s8 2 8 8M18 16c2-4 6-6 10-4',
  fish: 'M6 22c6-8 18-10 26 0-8 10-20 8-26 0Zm26 0 6-6v12Zm-18-2h0',
  stew: 'M8 18h28v6a14 10 0 0 1-28 0Zm-4 0h36M16 12l2-4M22 12l2-4M28 12l2-4',
  other: 'M22 8a14 14 0 1 1 0 28 14 14 0 0 1 0-28Zm-5 14h10',
};

export function DishIcon({ icon }: { icon: Icon }) {
  return (
    <svg className="mp-icon" viewBox="0 0 44 44" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[icon] ?? paths.other} />
    </svg>
  );
}
