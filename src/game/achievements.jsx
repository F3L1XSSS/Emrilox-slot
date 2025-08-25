export const LEVEL_MILESTONES = [25, 50, 75, 100, 125, 150, 175, 200, 250, 300, 350, 400, 450, 500, 600, 750];
export const BALANCE_MILESTONES = [
  2000, 5000, 10000, 20000, 30000, 50000, 75000, 100000, 150000, 200000,
  300000, 400000, 500000, 600000, 700000, 800000, 900000, 950000, 980000, 1000000
];

export function buildAchievements(backgrounds) {
  const list = [];

  LEVEL_MILESTONES.forEach((lvl, i) => {
    list.push({ id: `lvl_${lvl}`, title: `Reach level ${lvl}`, type: "level", need: lvl, rewardGems: 2 + Math.floor(i / 3) });
  });

  BALANCE_MILESTONES.forEach((coins, i) => {
    list.push({ id: `bank_${coins}`, title: `Hold ${coins.toLocaleString()} coins`, type: "bank", need: coins, rewardGems: 1 + Math.min(6, Math.floor(i / 3)) });
  });

  backgrounds.filter(b => b.cost > 0).forEach((b) => {
    list.push({ id: `bg_${b.id}`, title: `Own background: ${b.name}`, type: "bg_one", need: b.id, rewardGems: 3 });
  });

  [1,2,3,4].forEach((n) => list.push({ id: `bg_count_${n}`, title: `Own ${n} backgrounds`, type: "bg_count", need: n, rewardGems: 2 + (n - 1) }));

  const SPIN_SPEND = [5_000, 15_000, 40_000, 100_000, 250_000, 500_000];
  SPIN_SPEND.forEach((sum, i) => {
    list.push({ id: `spend_${sum}`, title: `Total spend ${sum.toLocaleString()} coins`, type: "spend", need: sum, rewardGems: 2 + i });
  });

  return list.slice(0, 50);
}
