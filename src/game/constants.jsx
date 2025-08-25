// ========= СИСТЕМНЫЕ НАСТРОЙКИ =========

// размеры
export const ROWS = 3;
export const COLS = 5;

// линии (20)
export const LINE_PATTERNS = [
  [1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],
  [0,0,1,2,2],[2,2,1,0,0],[1,0,0,0,1],[1,2,2,2,1],[0,1,1,1,0],
  [2,1,1,1,2],[0,1,0,1,0],[2,1,2,1,2],[1,0,1,2,1],[1,2,1,0,1],
  [0,2,0,2,0],[2,0,2,0,2],[0,2,2,2,0],[2,0,0,0,2],[1,1,0,1,1],
];
export const NUM_LINES = LINE_PATTERNS.length; // 20

// ========= СТАВКИ =========

// максимум общей ставки (total) — 500 млн
export const MAX_TOTAL_BET = 500_000_000;

// Сетка ставок за линию — автогенерация до maxPerLine (= MAX_TOTAL_BET/NUM_LINES)
export const BETS_PER_LINE = (() => {
  // при 20 линиях максимум за линию:
  const maxPerLine = Math.floor(MAX_TOTAL_BET / NUM_LINES); // 25_000_000

  // базовая сетка + ступени вверх
  const base = [0.5, 1, 2, 5, 10, 15, 20, 30, 50, 75, 100, 150];
  const big = [
    200, 300, 500, 750,
    1_000, 1_500, 2_000, 3_000, 5_000, 7_500,
    10_000, 15_000, 20_000, 30_000, 50_000, 75_000,
    100_000, 150_000, 200_000, 300_000, 500_000, 750_000,
    1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000, 7_500_000,
    10_000_000, 15_000_000, 20_000_000, 25_000_000
  ].filter(v => v <= maxPerLine);

  return Array.from(new Set([...base, ...big])).sort((a, b) => a - b);
})();

// ========= СИМВОЛЫ / RTP =========

// ⚠️ Импорт картинок WILD/BONUS
// ПУТЬ: constants.js находится в ./game/, а ассеты — в ./assets/...
// Если у вас другая структура — скорректируйте относительный путь.
import wildImg from "../assets/symbols/wild.png";
import bonusImg from "../assets/symbols/bonus.png";

// Увеличиваем RTP на ~5% через повышение выплат (×1.05, округление)
const RTP_BOOST = 1.05;
const bump = (obj) =>
  Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, Math.round(v * RTP_BOOST)]));

// Базовые символы (выплаты уже с бустом)
// ⬇️ Немного уменьшены веса часто падающих фруктов, чтобы компенсировать рост WILD.
export const SYMBOLS = [
  { id: "seven",   emoji: "7️⃣", weight: 1.0, payouts: bump({ 5: 110, 4: 42, 3: 15, 2: 3 }) },
  { id: "diamond", emoji: "💎", weight: 2.0, payouts: bump({ 5: 85,  4: 34, 3: 10, 2: 2 }) },
  { id: "bar",     emoji: "🟥", weight: 6,   payouts: bump({ 5: 65,  4: 24, 3: 8 }) },   // было 7
  { id: "bell",    emoji: "🔔", weight: 10,  payouts: bump({ 5: 45,  4: 18, 3: 6 }) },   // было 11
  { id: "cherry",  emoji: "🍒", weight: 15,  payouts: bump({ 5: 30,  4: 12, 3: 5 }) },   // было 16
  { id: "lemon",   emoji: "🍋", weight: 18,  payouts: bump({ 5: 22,  4: 9,  3: 3 }) },   // было 20
  { id: "grape",   emoji: "🍇", weight: 20,  payouts: bump({ 5: 18,  4: 8,  3: 2 }) },   // было 22
];

// Спецсимволы с кастомными иконками
export const WILD  = {
  id: "wild",
  emoji: "🃏",      // фолбэк на случай, если не подгрузится img
  img: wildImg,
  weight: 2.6,      // ⬆️ БЫЛО 1.2 — увеличили шанс выпадения WILD ~в 2.2 раза
  payouts: bump({ 5: 120, 4: 35, 3: 7 })
};
export const BONUS = {
  id: "bonus",
  emoji: "🎁",      // фолбэк
  img: bonusImg,
  weight: 1.4       // без изменений (Scatter остаётся редким)
};

export const ALL_SYMBOLS = [...SYMBOLS, WILD, BONUS];

// Scatter: выплаты тоже с бустом
export const SCATTER_PAYOUTS   = bump({ 3: 0, 4: 4, 5: 12 });
export const SCATTER_FREESPINS = { 3: 6, 4: 9, 5: 12 };

export const FREESPIN_MULTIPLIER = 2;

// ========= ЭКОНОМИКА =========
export const START_COINS = 1000;
export const START_GEMS = 100;
export const START_FREESPINS = 0;

// бонус-бай
export const BONUS_BUY_GEMS_COST = 50;
export const BONUS_BUY_COINS_MULTIPLIER = 100;

// ========= МАГАЗИН =========
export const SHOP_OFFERS = [
  { id: "coins_small", label: "+100 Coins", gems: 10, give: { coins: 100 } },
  { id: "coins_big",   label: "+600 Coins", gems: 50, give: { coins: 600 } },
  { id: "fs_10",       label: "+10 Free Spins", gems: 30, give: { freespins: 10 } },
];
