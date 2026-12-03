import { parseSpendInput, type SpendInput, type SpendParseResult } from '../parsers/parseSpendInput';

export interface ParseRequest {
  readonly id: number;
  readonly input: SpendInput;
}

export type ParseResponse =
  | { readonly id: number; readonly ok: true; readonly result: SpendParseResult }
  | { readonly id: number; readonly ok: false; readonly error: string };

// Typed locally so the app can keep the DOM lib without pulling in the WebWorker lib.
const scope = self as unknown as {
  addEventListener(type: 'message', listener: (event: MessageEvent<ParseRequest>) => void): void;
  postMessage(message: ParseResponse): void;
};

scope.addEventListener('message', (event) => {
  const { id, input } = event.data;
  try {
    scope.postMessage({ id, ok: true, result: parseSpendInput(input) });
  } catch (error) {
    scope.postMessage({ id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
});
