const DPI_SCALE_LUT = [232, 143, 34, 190, 198, 78, 3, 114, 6, 14, 183, 62, 199, 79, 2, 255, 133, 2, 162];

function clampPercent(val, min = 1, max = 99) {
  const n = Number(val);
  if (Number.isNaN(n)) return 50;
  return Math.max(min, Math.min(max, Math.round(n * 100) / 100));
}

function snapToGrid(val, step = 0.5) {
  return Math.round(val / step) * step;
}

function mapCurveByte(enc, idx) {
  const s = (idx * 7 + 19) & 0xff;
  const m = (idx * 29 + 113) & 0xff;
  return (((enc - s) & 0xff) ^ m);
}

module.exports = {
  DPI_SCALE_LUT,
  clampPercent,
  snapToGrid,
  mapCurveByte
};
