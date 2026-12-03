/** Types for palette.mjs, so TypeScript apps (e.g. a scaffolded app's costume test) can import it. */
export type Tokens = Record<string, string>;

export declare const TEXT_PAIRS: readonly (readonly [fg: string, bg: string, where: string])[];
export declare const PALETTE_TOKENS: readonly string[];
export declare function resolveToken(tokens: Tokens, name: string): string;
export declare function checkPalette(tokens: Tokens, ratio?: number): { fg: string; bg: string; where: string; ratio: number }[];
export declare function schemeOf(background: string): 'dark' | 'light';
export declare function ensureContrast(color: string, backgrounds: readonly string[], toward: string, ratio?: number): string;
export declare function derivePalette(options: {
  accent: string;
  background?: string | undefined;
  scheme?: 'dark' | 'light' | undefined;
  text?: string | undefined;
  alert?: string | undefined;
}): { scheme: 'dark' | 'light'; tokens: Tokens; adjustedBackground: string | null };
export declare function costumeCss(palette: { scheme: 'dark' | 'light'; tokens: Tokens }, title?: string): string;
