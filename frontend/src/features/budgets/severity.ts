import type { SeverityLabel } from '@kavo/shared';
import { AlertOctagon, CheckCircle2, Eye, type LucideIcon, TriangleAlert } from 'lucide-react';

import type { BadgeTone } from '../../components/ui/Badge';

/**
 * Presentation of D5 labels (Tier A, §7 "label → color mapping in code"): the
 * label comes from Jev; this only picks its words, icon and colour (§8.3:
 * emerald / amber / coral). Colour is never the only signal.
 */
export const SEVERITY_DISPLAY: Record<
  SeverityLabel,
  { text: string; icon: LucideIcon; tone: BadgeTone; bar: string }
> = {
  on_track: { text: 'On track', icon: CheckCircle2, tone: 'success', bar: 'bg-kavo-emerald' },
  watch: { text: 'Keep an eye on it', icon: Eye, tone: 'warning', bar: 'bg-kavo-amber' },
  close: { text: 'Close to the limit', icon: TriangleAlert, tone: 'warning', bar: 'bg-kavo-amber' },
  over: { text: 'Over the limit', icon: AlertOctagon, tone: 'danger', bar: 'bg-kavo-coral' },
};

/** Bar colour when no rating exists yet. */
export const UNRATED_BAR = 'bg-slate-400';
