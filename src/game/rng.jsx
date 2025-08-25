import { ROWS, COLS, ALL_SYMBOLS } from "./constants";

export function weightedRandom(symbols) {
  const total = symbols.reduce((acc, s) => acc + s.weight, 0);
  const r = Math.random() * total;
  let acc = 0;
  for (const s of symbols) {
    acc += s.weight;
    if (r <= acc) return s;
  }
  return symbols[symbols.length - 1];
}

export function spinReel(n = ROWS) {
  return Array.from({ length: n }, () => weightedRandom(ALL_SYMBOLS));
}

export function initialReels() {
  return Array.from({ length: COLS }, () => spinReel());
}

export function cloneReels(reels) {
  return reels.map((col) => col.slice());
}
