// Timeline geometry (pure): chord block rectangles, ruler ticks, and where to scroll to keep the playhead in view.

export const ZOOMS = [24, 48, 96] as const; // pixels per second
export type Zoom = (typeof ZOOMS)[number];

export interface Block { left: number; width: number }

/** Pixel rectangle of a chord. Width never drops below `minWidth`, so a 0.3 s chord is still clickable. */
export function blockRect(start: number, end: number, pxPerSecond: number, minWidth = 14): Block {
  const left = Math.max(start, 0) * pxPerSecond;
  return { left, width: Math.max((end - Math.max(start, 0)) * pxPerSecond, minWidth) };
}

/** Time of the ruler ticks: every `step` seconds, with a step that keeps labels at least ~64 px apart. */
export function rulerTicks(duration: number, pxPerSecond: number): { time: number; major: boolean }[] {
  if (!(duration > 0) || !(pxPerSecond > 0)) return [];
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300];
  const step = steps.find((s) => s * pxPerSecond >= 64) ?? 600;
  const out = [];
  for (let t = 0; t <= duration + 1e-9; t += step) out.push({ time: t, major: true });
  return out;
}

/**
 * Where scrollLeft should go so the playhead stays visible while playing, or null to leave the view alone.
 * The playhead is brought back to 30% of the view when it gets within `margin` px of an edge.
 */
export function followScroll(playheadX: number, scrollLeft: number, viewWidth: number, margin = 48): number | null {
  if (viewWidth <= 0) return null;
  if (playheadX >= scrollLeft + margin && playheadX <= scrollLeft + viewWidth - margin) return null;
  return Math.max(playheadX - viewWidth * 0.3, 0);
}

/** "42 chords · 3 uncertain" */
export function summary(chords: readonly { uncertain: boolean }[]): string {
  const unsure = chords.filter((c) => c.uncertain).length;
  return `${chords.length} chord${chords.length === 1 ? "" : "s"}${unsure ? ` · ${unsure} uncertain` : ""}`;
}
