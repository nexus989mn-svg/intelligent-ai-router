/** One normalized timeline: readable final composition even without motion. */
export function cinematicPose(progress: number, reduced: boolean) {
  const p = reduced ? 0 : Math.max(0, Math.min(1, progress));
  const explosion = Math.max(0, (p - 0.35) / 0.65);
  return { progress: p, explosion, rotation: p * Math.PI * 1.4, flow: 0.25 + p * 0.75 };
}
