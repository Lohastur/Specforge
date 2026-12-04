import { explainHauntScore } from './verification';

export interface ScoreFormulaProps {
  /** Sum of the integer severity weights of the displayed result, or null before the first evaluation. */
  readonly totalWeight: number | null;
  readonly k?: number | undefined;
}

/** The Haunt Score formula with the live numbers (spec 06 REQ-VER-03): no black box. */
export function ScoreFormula({ totalWeight, k }: ScoreFormulaProps) {
  if (totalWeight === null) return null;
  const { text } = explainHauntScore(totalWeight, k);
  return (
    <p className="sf-formula" title="Bounded exponential saturation over integer rule weights: always an integer from 0 to 100.">
      {text}
    </p>
  );
}
