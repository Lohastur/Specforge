import { DEFAULT_SEED, createSeededRng } from '@specforge/skeleton-core';

/**
 * Deterministic demo data (seed 20261031): 40 bank rows + 8 usage rows.
 * Planted anomalies: 2 fee creeps (Netflix, Adobe), 1 duplicate charge
 * (Spotify), 2 zombie subscriptions (Zoom, Notion). Slack's price jump is a
 * legitimate plan upgrade and Dropbox has telemetry but no charges; both are
 * there to prove the rules do not over-fire. Noise merchants appear once each
 * so they can never form a recurring pattern.
 */
export interface SpendFixture {
  readonly bankCsv: string;
  readonly usageCsv: string;
}

interface Subscription {
  readonly vendor: string;
  /** Amount in cents for each of the 4 monthly cycles. */
  readonly cycles: readonly [number, number, number, number];
  readonly upgradeCycle?: number;
}

const SUBSCRIPTIONS: readonly Subscription[] = [
  { vendor: 'Netflix', cycles: [1549, 1549, 1799, 1799] },
  { vendor: 'Adobe Creative Cloud', cycles: [5499, 5499, 5499, 5999] },
  { vendor: 'Slack', cycles: [8750, 8750, 10500, 10500], upgradeCycle: 2 },
  { vendor: 'Zoom', cycles: [1599, 1599, 1599, 1599] },
  { vendor: 'Notion', cycles: [1000, 1000, 1000, 1000] },
  { vendor: 'Spotify', cycles: [1199, 1199, 1199, 1199] },
  { vendor: 'Figma', cycles: [1500, 1500, 1500, 1500] },
];

const NOISE_MERCHANTS = [
  'Corner Bodega, Brooklyn',
  'Blue Bottle Coffee',
  'Whole Foods Market',
  'Shell Station #4471',
  'Uber Trip',
  'Powell\'s Books',
  'Trader Joe\'s',
  'CVS Pharmacy',
  'Delta Air Lines',
  'Home Depot',
  'Chipotle',
];

const USAGE: readonly { vendor: string; activeSeats: number; daysSinceLastLogin: number }[] = [
  { vendor: 'Netflix', activeSeats: 1, daysSinceLastLogin: 2 },
  { vendor: 'Adobe Creative Cloud', activeSeats: 1, daysSinceLastLogin: 5 },
  { vendor: 'Slack', activeSeats: 14, daysSinceLastLogin: 0 },
  { vendor: 'Zoom', activeSeats: 0, daysSinceLastLogin: 12 },
  { vendor: 'Notion', activeSeats: 1, daysSinceLastLogin: 94 },
  { vendor: 'Spotify', activeSeats: 1, daysSinceLastLogin: 1 },
  { vendor: 'Figma', activeSeats: 3, daysSinceLastLogin: 3 },
  { vendor: 'Dropbox', activeSeats: 0, daysSinceLastLogin: 200 },
];

const MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10'] as const;
const DUPLICATE_VENDOR = 'Spotify';
const DUPLICATE_CYCLE = 1;

const pad = (n: number) => n.toString().padStart(2, '0');

function money(cents: number): string {
  return `${Math.floor(cents / 100)}.${pad(cents % 100)}`;
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

interface Row {
  date: string;
  vendor: string;
  cents: number;
  description: string;
  planUpgrade: boolean;
}

export function createSpendFixture(seed: number = DEFAULT_SEED): SpendFixture {
  const rng = createSeededRng(seed);
  const rows: Row[] = [];

  for (const sub of SUBSCRIPTIONS) {
    const billingDay = rng.int(1, 9);
    const hour = rng.int(6, 20);
    const minute = rng.int(0, 59);
    sub.cycles.forEach((cents, cycle) => {
      const date = `${MONTHS[cycle]}-${pad(billingDay)} ${pad(hour)}:${pad(minute)}`;
      const planUpgrade = sub.upgradeCycle === cycle;
      rows.push({ date, vendor: sub.vendor, cents, description: planUpgrade ? 'Plan upgrade: Pro tier' : 'Subscription', planUpgrade });
      if (sub.vendor === DUPLICATE_VENDOR && cycle === DUPLICATE_CYCLE) {
        const dupHour = hour + rng.int(2, 3);
        rows.push({
          date: `${MONTHS[cycle]}-${pad(billingDay)} ${pad(dupHour)}:${pad(minute)}`,
          vendor: sub.vendor,
          cents,
          description: 'Subscription',
          planUpgrade: false,
        });
      }
    });
  }

  for (const merchant of NOISE_MERCHANTS) {
    const month = rng.pick(MONTHS);
    const date = `${month}-${pad(rng.int(10, 28))} ${pad(rng.int(7, 22))}:${pad(rng.int(0, 59))}`;
    rows.push({ date, vendor: merchant, cents: rng.int(350, 24_999), description: 'Card purchase', planUpgrade: false });
  }

  // Newest first, as most banks export. Ties broken by vendor for a stable file.
  rows.sort((a, b) => (a.date === b.date ? (a.vendor < b.vendor ? -1 : 1) : a.date < b.date ? 1 : -1));

  const bankLines = ['id,date,vendor,amount,currency,description,plan_upgrade'];
  rows.forEach((row, i) => {
    const id = `TX-${pad(Math.floor((rows.length - i) / 100))}${pad((rows.length - i) % 100)}`;
    bankLines.push(
      [id, row.date, csvCell(row.vendor), money(row.cents), 'USD', csvCell(row.description), row.planUpgrade ? 'true' : 'false'].join(','),
    );
  });

  const usageLines = ['id,reported_at,vendor,active_seats,days_since_last_login'];
  USAGE.forEach((u, i) => {
    usageLines.push([`USE-${pad(i + 1)}`, '2026-10-28', csvCell(u.vendor), u.activeSeats, u.daysSinceLastLogin].join(','));
  });

  return { bankCsv: `${bankLines.join('\n')}\n`, usageCsv: `${usageLines.join('\n')}\n` };
}
