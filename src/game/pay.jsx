import {
  LINE_PATTERNS, NUM_LINES, ROWS, COLS,
  SYMBOLS, WILD, BONUS,
  SCATTER_PAYOUTS, SCATTER_FREESPINS, FREESPIN_MULTIPLIER
} from "./constants";

export const isBonus = (s) => s?.id === "bonus";
export const isWild  = (s) => s?.id === "wild";

export function payoutFor(symbolId, count) {
  const pool = symbolId === "wild" ? WILD.payouts : SYMBOLS.find((s) => s.id === symbolId)?.payouts;
  if (!pool) return 0;
  return pool[count] ?? 0;
}

export function totalBet(betPerLine) {
  return betPerLine * NUM_LINES;
}

export function evaluateLine(symbolsOnLine) {
  const first = symbolsOnLine[0];
  if (!first || isBonus(first)) return { count: 0, base: null, winMult: 0 };

  let base = null;
  if (!isWild(first)) base = first;
  else {
    for (let i = 1; i < symbolsOnLine.length; i++) {
      const s = symbolsOnLine[i];
      if (!s || isBonus(s)) break;
      if (!isWild(s)) { base = s; break; }
    }
    if (!base) base = WILD;
  }

  let count = 0;
  for (let i = 0; i < symbolsOnLine.length; i++) {
    const s = symbolsOnLine[i];
    if (!s || isBonus(s)) break;
    if (isWild(s) || s.id === base.id) count++; else break;
  }

  const winMult = payoutFor(base.id, count);
  return { count, base, winMult };
}

export function evaluateSpin(matrix, betPerLine, inFreeSpins) {
  let lineWins = [];
  let totalWinCoins = 0;

  for (let li = 0; li < NUM_LINES; li++) {
    const pattern = LINE_PATTERNS[li];
    const symbols = pattern.map((row, col) => matrix[col][row]);
    const { count, base, winMult } = evaluateLine(symbols);
    if (winMult > 0) {
      const coins = winMult * betPerLine;
      lineWins.push({ lineIndex: li, symbol: base, count, mult: winMult, coins });
      totalWinCoins += coins;
    }
  }

  let scatterCount = 0;
  for (let c = 0; c < COLS; c++)
    for (let r = 0; r < ROWS; r++)
      if (isBonus(matrix[c][r])) scatterCount++;

  let scatterCoins = 0;
  if (scatterCount >= 3) {
    const mult = SCATTER_PAYOUTS[scatterCount] || SCATTER_PAYOUTS[3];
    scatterCoins = mult * totalBet(betPerLine);
    totalWinCoins += scatterCoins;
  }

  if (inFreeSpins) {
    totalWinCoins *= FREESPIN_MULTIPLIER;
    lineWins = lineWins.map((w) => ({ ...w, coins: w.coins * FREESPIN_MULTIPLIER }));
    scatterCoins *= FREESPIN_MULTIPLIER;
  }

  const retriggerFS =
    scatterCount >= 3 ? SCATTER_FREESPINS[scatterCount] || SCATTER_FREESPINS[3] : 0;

  return { totalWinCoins, lineWins, scatterCount, scatterCoins, retriggerFS };
}
