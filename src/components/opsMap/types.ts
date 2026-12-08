import type { HoverTarget } from '../../lib/mapDetails';
import type { Pt } from '../../lib/playback';

/** Shows the tooltip for a chart feature at a chart position. */
export type HoverHandler = (target: HoverTarget, at: Pt) => void;
