const FIELD_STEP = 52; // 36 px field + 16 px row gap (Figma 114:25166)

/** How many fields fit in a Flight data panel of the given size. */
export function flightDataLayout(width: number, height: number, count: number) {
  const cols = width < 220 ? 1 : 2;
  // 16 top pad + 14 title + 12 gap + 20 bottom pad, then rows of 36 with 16 gaps.
  const rows = Math.max(0, Math.floor((height - 16 - 14 - 12 - 20 + 16) / FIELD_STEP));
  return { cols, visible: Math.min(count, rows * cols) };
}
