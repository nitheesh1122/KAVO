import { useSearchParams } from 'react-router';

/**
 * Dashboard date range (§8.2 "persisted per session"). Presets are anchored on
 * the month of the user's latest transaction, so an older statement still
 * shows data. The choice lives in the URL and is remembered for the browser
 * session. Date arithmetic only — no money is computed here.
 */
export const RANGE_PRESETS = [
  { id: 'month', label: 'Latest month', months: 1 },
  { id: '3m', label: '3 months', months: 3 },
  { id: '6m', label: '6 months', months: 6 },
  { id: 'all', label: 'All time', months: null },
] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number]['id'];

export interface ResolvedRange {
  from?: string;
  to?: string;
}

const STORAGE_KEY = 'kavo.dashboard.range';
const isPreset = (v: string | null | undefined): v is RangePreset =>
  RANGE_PRESETS.some((p) => p.id === v);

function remembered(): RangePreset | null {
  try {
    const value = sessionStorage.getItem(STORAGE_KEY);
    return isPreset(value) ? value : null;
  } catch {
    return null;
  }
}

function remember(preset: RangePreset) {
  try {
    sessionStorage.setItem(STORAGE_KEY, preset);
  } catch {
    // Storage can be unavailable (private mode); the URL still holds the choice.
  }
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/** Turns a preset into `from`/`to` days, given the latest transaction date. */
export function resolveRange(preset: RangePreset, latestIso: string | null): ResolvedRange {
  const months = RANGE_PRESETS.find((p) => p.id === preset)?.months ?? null;
  if (!latestIso || months === null) return {};
  const latest = new Date(latestIso);
  const year = latest.getUTCFullYear();
  const month = latest.getUTCMonth();
  return {
    from: day(new Date(Date.UTC(year, month - months + 1, 1))),
    to: day(new Date(Date.UTC(year, month + 1, 0))),
  };
}

export function useDashboardRange() {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('range');
  const preset: RangePreset = isPreset(fromUrl) ? fromUrl : (remembered() ?? 'month');

  const setPreset = (next: RangePreset) => {
    remember(next);
    setParams({ range: next }, { replace: true });
  };
  return { preset, setPreset };
}
