/**
 * Wire types for TypeSafe System One (`POST /v1/systemone`). Shapes follow the
 * published System One reference; `client.ts` validates every response, so a
 * format change surfaces as a failed decision (→ review), never a wrong answer.
 */

export type JevQuestion =
  | { type: 'noul'; instructions: string; criteria: { true: string; false: string } }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }
  | { type: 'score'; instructions: string; criteria: string[] };

export type JevQuestions = Record<string, JevQuestion>;

export type JevAnswer =
  | { type: 'noul'; noul: number }
  | {
      type: 'choice';
      choice: string;
      confidence: number;
      probabilities: Record<string, number>;
    }
  | {
      type: 'score';
      score: number;
      confidence: number;
      probabilities: Record<string, number>;
    }
  | { type: 'refusal' };

export type JevAnswers = Record<string, JevAnswer>;

export interface JevUsage {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/** JSON-serialisable state. Numbers are rejected by the privacy guard (`privacy.ts`). */
export type JevStateValue =
  string | boolean | null | JevStateValue[] | { [key: string]: JevStateValue };
export type JevState = { [key: string]: JevStateValue };
