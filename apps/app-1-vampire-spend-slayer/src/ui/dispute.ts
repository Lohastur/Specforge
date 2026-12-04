import { formatCents } from '../domain/spend';
import type { SlayCard } from './slayCards';

/**
 * Plain-text summary to paste into a bank dispute or a support ticket
 * (spec 06 REQ-APP1-06). Built only from the card, so the same card always
 * yields the same text.
 */
export function disputeSummary(card: SlayCard): string {
  const impact =
    card.cadence === 'one-time'
      ? `${formatCents(card.annualizedDrainCents)} refund due (one-time)`
      : card.cadence === 'irregular'
        ? `${formatCents(card.annualizedDrainCents)} (irregular billing, counted once)`
        : `${formatCents(card.annualizedDrainCents)} per year (${formatCents(card.drainCents)} per charge, billed ${card.cadence})`;
  return [
    `Vendor: ${card.vendor}`,
    `Issue: ${card.monsterClass} (${card.ruleId}, severity weight ${card.severityWeight})`,
    `Impact: ${impact}`,
    `Details: ${card.explanation}`,
    `Transactions: ${card.recordIds.join(', ')}`,
    `Audit hash (SHA-256): ${card.auditHash}`,
    'Found by Vampire Spend Slayer (SpecForge), computed entirely on this device.',
  ].join('\n');
}
