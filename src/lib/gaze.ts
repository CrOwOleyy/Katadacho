/** Largest eye shift, in drawing units, so the pupils stay inside the face. */
export const MAX_GAZE_X = 3.2;
export const MAX_GAZE_Y = 2.4;
/** Distance in CSS pixels at which the eyes reach their largest shift. */
export const GAZE_RANGE_PX = 220;

export interface Point {
  x: number;
  y: number;
}

/**
 * Eye shift that makes the mascot look at `target` from `eyes`.
 * Close to the face the shift is small, far away it reaches the edge of the eye.
 */
export function gazeToward(eyes: Point, target: Point): Point {
  const dx = target.x - eyes.x;
  const dy = target.y - eyes.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1) return { x: 0, y: 0 };
  const strength = Math.min(1, distance / GAZE_RANGE_PX);
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    x: round((dx / distance) * strength * MAX_GAZE_X),
    y: round((dy / distance) * strength * MAX_GAZE_Y),
  };
}
