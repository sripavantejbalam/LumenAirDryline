import type { HoverTarget } from '../../../application/mapDetails';
import type { Pt } from '../../../application/playback';

/** Shows the tooltip for a chart feature at a chart position. */
export type HoverHandler = (target: HoverTarget, at: Pt) => void;
