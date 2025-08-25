import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

// assets
import bgDefault from "./assets/ddd.jpg";
import trackMain from "./assets/music/main.wav";
import neonBg   from '/bg/neon.png'
import palaceBg from '/bg/palace.png'
import oceanBg  from '/bg/ocean.png'

// storage & services
import { LS_KEYS } from "./storage/keys";
import useLocalStorageNumber from "./hooks/useLocalStorageNumber";
import { db, API } from "./services/db";

// components
import Modal from "./components/Modal";
import AccountModal from "./components/AccountModal";
import LevelBadge from "./components/LevelBadge";
import CoinBurst from "./components/CoinBurst";


// hooks
import useSoundEngine from "./hooks/useSoundEngine";
import useBackgroundMusic from "./hooks/useBackgroundMusic";


// game utils
import {
  BETS_PER_LINE, FREESPIN_MULTIPLIER, SCATTER_FREESPINS, SHOP_OFFERS,
  START_COINS, START_GEMS, START_FREESPINS, BONUS_BUY_GEMS_COST, BONUS_BUY_COINS_MULTIPLIER, SYMBOLS, WILD, SCATTER_PAYOUTS, NUM_LINES, BONUS
} from "./game/constants";
import { initialReels, spinReel, cloneReels } from "./game/rng";
import { evaluateSpin, totalBet } from "./game/pay";
import { buildAchievements } from "./game/achievements";

// utils
import { fmt } from "./utils/format";
import { nextLevelCost } from "./utils/level";

// ===== APP =====
export default function App() {
  // economy
  const [coins, setCoins] = useLocalStorageNumber(LS_KEYS.coins, START_COINS);
  const [gems, setGems] = useLocalStorageNumber(LS_KEYS.gems, START_GEMS);
  const [freeSpins, setFreeSpins] = useLocalStorageNumber(LS_KEYS.fs, START_FREESPINS);
  const [betPerLine, setBetPerLine] = useLocalStorageNumber(LS_KEYS.bet, 2);

  // levels
  const [level, setLevel] = useLocalStorageNumber(LS_KEYS.level, 1);
  const [xp, setXp] = useLocalStorageNumber(LS_KEYS.levelXp, 0);

  const [totalSpent, setTotalSpent] = useState(() => Number(localStorage.getItem("emrilox_total_spent") || 0));
  useEffect(() => localStorage.setItem("emrilox_total_spent", String(totalSpent)), [totalSpent]);

  // daily
  const [lastDailyTs, setLastDailyTs] = useLocalStorageNumber(LS_KEYS.lastDailyTs, 0);
  const DAILY_BONUS_GEMS = 20;

  const [bonusLocked, setBonusLocked] = useState(false);

  // backgrounds
  const BACKGROUNDS = [
    { id: "classic",  name: "Classic Casino", src: bgDefault,          cost: 0 },
    { id: "neon",     name: "Neon Night",     src: neonBg,     cost: 8000 },
    { id: "palace",   name: "Lava Palace",    src: palaceBg,   cost: 12000 },
    { id: "ocean",    name: "Ocean View",     src: oceanBg,    cost: 9000 },
  ];
  const [selectedBgId, setSelectedBgId] = useState(() => localStorage.getItem(LS_KEYS.bgSelected) || "classic");
  const [unlockedBgs, setUnlockedBgs] = useState(() => {
    try {
      const raw = localStorage.getItem(LS_KEYS.bgUnlocked);
      const arr = raw ? JSON.parse(raw) : ["classic"];
      return Array.isArray(arr) ? arr : ["classic"];
    } catch { return ["classic"]; }
  });
  useEffect(() => localStorage.setItem(LS_KEYS.bgSelected, selectedBgId), [selectedBgId]);
  useEffect(() => localStorage.setItem(LS_KEYS.bgUnlocked, JSON.stringify(unlockedBgs)), [unlockedBgs]);
  const currentBgUrl = useMemo(
    () => (BACKGROUNDS.find(b => b.id === selectedBgId)?.src || bgDefault),
    [selectedBgId]
  );

  function buyOrSelectBackground(bg) {
    if (unlockedBgs.includes(bg.id)) {
      setSelectedBgId(bg.id);
      setMessage(`Background set: ${bg.name}`);
      maybeUpdateAchievements("bg", bg.id);
      return;
    }
    if (coins < bg.cost) { setMessage(`Need ${bg.cost} coins to buy "${bg.name}".`); return; }
    setCoins(c => c - bg.cost);
    setUnlockedBgs((u) => {
      const nu = Array.from(new Set([...u, bg.id]));
      setTimeout(() => { maybeUpdateAchievements("bg", bg.id, nu.length); }, 0);
      return nu;
    });
    setSelectedBgId(bg.id);
    setMessage(`Purchased background: ${bg.name}`);
  }

  // ui
  const [reels, setReels] = useState(initialReels);
  const [spinning, setSpinning] = useState(false);
  const [auto, setAuto] = useState(false);
  const [fast, setFast] = useState(() => localStorage.getItem(LS_KEYS.fast) === "1");
  const [message, setMessage] = useState("Welcome! Free demo.");
  const [lastWin, setLastWin] = useState(0);

  // modals
  const [showPaytable, setShowPaytable] = useState(false);
  const [showWallet, setShowWallet] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [levelUpInfo, setLevelUpInfo] = useState(null);
  const [rescueShown, setRescueShown] = useState(false);
  const [showDaily, setShowDaily] = useState(false);

  // ===== Bonus Buy flow (coins) =====
const [confirmBonus, setConfirmBonus] = useState(null); 
// { cost, totalBetNow } | null — для модалки подтверждения

const [fsAward, setFsAward] = useState(null);
// { scatters, fs } | null — для модалки "вы выиграли N FS"

// helper: сделать финальные 5×3 колонки с гарантированными 3–5 скаттерами
function buildForcedScatterCols() {
  // берём случайные колонки как обычно:
  const cols = Array.from({ length: 5 }, () => spinReel());

  // сколько скаттеров форсируем (3..5)
  const scatters = 3 + Math.floor(Math.random() * 3);

  // список всех 15 позиций [ {col,row}, ... ]
  const cells = [];
  for (let col = 0; col < 5; col++) {
    for (let row = 0; row < 3; row++) cells.push({ col, row });
  }
  // перемешаем и возьмём первые N
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  const chosen = cells.slice(0, scatters);

  // проставляем BONUS (scatter) в выбранные клетки
  for (const { col, row } of chosen) {
    cols[col] = [...cols[col]];
    cols[col][row] = BONUS;
  }
  return { cols, scatters };
}

// helper: прокрутка «покупного» спина и начисление FS
async function runBonusBuyCoinsSpin(forced) {
  // forced = { cols, scatters }
  setSpinning(true);
  setLastWin(0);
  setMessage("Bonus spin…");
  sounds.spin();

  // крутим анимацию на принудительный результат
  await animateReels(forced.cols);

  // считаем выплату как обычно (это обычный спин, не фриспин)
  const { totalWinCoins, lineWins, scatterCount, scatterCoins, retriggerFS } =
    evaluateSpin(forced.cols, betPerLine, false);

  if (lineWins.length) computeHighlight(lineWins);

  if (totalWinCoins > 0) {
    setCoins((c) => {
      const nc = c + totalWinCoins;
      setTimeout(() => { maybeUpdateAchievements("bank", nc); }, 0);
      return nc;
    });
    setMessage(
      `🎉 Win ${totalWinCoins} coins!` + (scatterCoins > 0 ? " + scatter" : "")
    );
    setLastWin(totalWinCoins);
    sounds.win();
  } else {
    setMessage("No win.");
  }

  // начисляем FS, гарантированно будет от 3 до 5 скаттеров → есть retriggerFS
  if (retriggerFS > 0) {
    setBonusLocked(true);
    grantFreeSpins(retriggerFS);
    // покажем модалку-уведомление
    setFsAward({ scatters: scatterCount, fs: retriggerFS });
  }

  setSpinning(false);
}


  // achievements state
  const ACHS = useMemo(() => buildAchievements(BACKGROUNDS), []); // eslint-disable-line
  const [achState, setAchState] = useState(() => {
    try {
      const raw = localStorage.getItem(LS_KEYS.achievements);
      return raw ? JSON.parse(raw) : { claimed: [], seenBadgeTs: 0 };
    } catch { return { claimed: [], seenBadgeTs: 0 }; }
  });
  useEffect(() => localStorage.setItem(LS_KEYS.achievements, JSON.stringify(achState)), [achState]);
  const [showAchievements, setShowAchievements] = useState(false);

  const [highlightCells, setHighlightCells] = useState(new Set());

  // refs
  const coinsRef = useRef(coins);
  const gemsRef = useRef(gems);
  const autoRef = useRef(auto);
  const spinningRef = useRef(spinning);
  const freeSpinsRef = useRef(freeSpins);
  const levelRef = useRef(level);
  const xpRef = useRef(xp);
  const timeoutsRef = useRef([]);

  useEffect(() => { coinsRef.current = coins; }, [coins]);
  useEffect(() => { gemsRef.current = gems; }, [gems]);
  useEffect(() => { autoRef.current = auto; }, [auto]);
  useEffect(() => { spinningRef.current = spinning; }, [spinning]);
  useEffect(() => { freeSpinsRef.current = freeSpins; }, [freeSpins]);
  useEffect(() => { levelRef.current = level; }, [level]);
  useEffect(() => { xpRef.current = xp; }, [xp]);
  useEffect(() => { localStorage.setItem(LS_KEYS.fast, fast ? "1" : "0"); }, [fast]);
  useEffect(() => () => { timeoutsRef.current.forEach(clearTimeout); timeoutsRef.current = []; }, []);

  const totalBetNow = useMemo(() => totalBet(betPerLine), [betPerLine]);
  const minTotalBet = useMemo(() => totalBet(Math.min(...BETS_PER_LINE)), []);
  const canSpin = !spinning && (freeSpins > 0 || coins >= totalBetNow);

  function schedule(fn, ms) {
    const id = setTimeout(fn, ms);
    timeoutsRef.current.push(id);
    return id;
  }

  // session
  const [session, setSession] = useState(() => {
    try { return JSON.parse(localStorage.getItem("emrilox_session") || "null"); }
    catch { return null; }
  });
  useEffect(() => {
    if (session) localStorage.setItem("emrilox_session", JSON.stringify(session));
    else localStorage.removeItem("emrilox_session");
  }, [session]);

  async function handleLogin({ userId, displayName }) {
    await fetch(`${API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ userId, displayName }),
    }).catch(() => {});
    setSession({ userId, displayName });

    try {
      const res = await db.loadProfile(userId);
      if (res?.ok && res.data) {
        const d = res.data;
        if (typeof d.coins === "number") setCoins(d.coins);
        if (typeof d.gems === "number") setGems(d.gems);
        if (typeof d.freeSpins === "number") setFreeSpins(d.freeSpins);
        if (typeof d.betPerLine === "number") setBetPerLine(d.betPerLine);
      }
    } catch (e) {
      console.warn("Login profile sync failed", e);
    }
  }
  function handleLogout() {
    fetch(`${API}/auth/logout`, { method: "POST", credentials: "include" })
      .catch(() => {})
      .finally(() => setSession(null));
  }

  useEffect(() => {
    if (!session) return;
    schedule(() => {
      db.saveProfile(session.userId, { coins, gems, freeSpins, betPerLine, updatedAt: Date.now() });
    }, 100);
  }, [coins, gems, freeSpins, betPerLine, session]); // eslint-disable-line

  // sounds & music
  const { sounds, setVolume, volume } = useSoundEngine();
  const { audioRef: musicRef, musicOn, setMusicOn, musicVolume, setMusicVolume } = useBackgroundMusic(trackMain);

  // level / daily / rescue
  function addSpendProgress(amount) {
    let newXp = xpRef.current + amount;
    let curLevel = levelRef.current;
    let gained = 0;
    while (newXp >= nextLevelCost(curLevel)) {
      newXp -= nextLevelCost(curLevel);
      curLevel += 1;
      gained += 1;
    }
    if (gained > 0) {
      setLevel(curLevel);
      setXp(newXp);
      setGems((g) => g + gained);
      if (curLevel % 25 === 0) setLevelUpInfo({ gained, newLevel: curLevel });
      maybeUpdateAchievements("level", curLevel);
    } else {
      setXp(newXp);
    }
  }

  useEffect(() => {
    const now = Date.now();
    if (now - lastDailyTs >= 24 * 60 * 60 * 1000) setShowDaily(true);
  }, []); // eslint-disable-line

  function claimDaily() {
    setGems((g) => g + DAILY_BONUS_GEMS);
    const now = Date.now();
    setLastDailyTs(now);
    setShowDaily(false);
    setMessage(`🎉 Daily Bonus: +${DAILY_BONUS_GEMS} 💎`);
  }

  useEffect(() => {
    if (freeSpinsRef.current > 0) return;
    if (coins < minTotalBet && !rescueShown) {
      const last = Number(localStorage.getItem(LS_KEYS.rescueTs) || 0);
      const now = Date.now();
      if (now - last < 500) return;
      localStorage.setItem(LS_KEYS.rescueTs, String(now));
      setCoins((c) => c + 500);
      setGems((g) => g + 3);
      setRescueShown(true);
    }
  }, [coins, minTotalBet, rescueShown, freeSpins]); // eslint-disable-line

  async function animateReels(finalCols) {
    const steps = fast ? 6 : 12;
    const baseDelay = fast ? 20 : 40;
    for (let col = 0; col < 5; col++) {
      for (let i = 0; i < steps; i++) {
        setReels((prev) => {
          const c = cloneReels(prev);
          c[col] = spinReel();
          return c;
        });
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => schedule(r, baseDelay + i * (fast ? 6 : 10)));
      }
      setReels((prev) => {
        const c = cloneReels(prev);
        c[col] = finalCols[col];
        return c;
      });
      sounds.stop();
    }
  }

  function grantFreeSpins(n) {
    if (n <= 0) return;
    setFreeSpins((fs) => fs + n);
    setMessage(`🎁 Bonus! +${n} Free Spins`);
    sounds.bonus();
  }

  function computeHighlight(lineWins) {
    const hs = new Set();
    for (const w of lineWins) {
      const pattern = [ // локальный доступ к паттернам через индексы (хитерский трюк)
        [1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],
        [0,0,1,2,2],[2,2,1,0,0],[1,0,0,0,1],[1,2,2,2,1],[0,1,1,1,0],
        [2,1,1,1,2],[0,1,0,1,0],[2,1,2,1,2],[1,0,1,2,1],[1,2,1,0,1],
        [0,2,0,2,0],[2,0,2,0,2],[0,2,2,2,0],[2,0,0,0,2],[1,1,0,1,1],
      ][w.lineIndex];
      for (let col = 0; col < w.count; col++) {
        const row = pattern[col];
        hs.add(`${col}-${row}`);
      }
    }
    setHighlightCells(hs);
    schedule(() => setHighlightCells(new Set()), fast ? 500 : 900);
  }

  function isHighlighted(col, row) {
    return highlightCells.has(`${col}-${row}`);
  }

  async function handleSpin() {
    if (spinningRef.current) return;
    const usingFS = freeSpinsRef.current > 0;

    if (!usingFS && coinsRef.current < minTotalBet) {
      setRescueShown(true);
      setMessage("You've received a small refill to continue playing.");
      return;
    }
    if (!usingFS && coinsRef.current < totalBetNow) return;

    if (musicRef.current && musicOn) {
      musicRef.current.muted = false;
      musicRef.current.play().catch(() => {});
    }

    setSpinning(true);
    setLastWin(0);
    setMessage(usingFS ? `Free Spin… (${freeSpinsRef.current} left)` : "Spinning…");
    sounds.spin();

    if (!usingFS) {
      setCoins((c) => c - totalBetNow);
      setTotalSpent((t) => t + totalBetNow);
      addSpendProgress(totalBetNow);
    } else {
      setFreeSpins((fs) => Math.max(0, fs - 1));
    }

    const finalCols = Array.from({ length: 5 }, () => spinReel());
    await animateReels(finalCols);

    const { totalWinCoins, lineWins, scatterCount, scatterCoins, retriggerFS } =
      evaluateSpin(finalCols, betPerLine, usingFS || freeSpinsRef.current > 0);

    if (lineWins.length) computeHighlight(lineWins);

    if (totalWinCoins > 0) {
      setCoins((c) => {
        const nc = c + totalWinCoins;
        setTimeout(() => { maybeUpdateAchievements("bank", nc); }, 0);
        return nc;
      });
      setMessage(
        `🎉 Win ${totalWinCoins} coins!` +
        (scatterCoins > 0 ? " + scatter" : "") +
        (usingFS || freeSpinsRef.current > 0 ? ` (×${FREESPIN_MULTIPLIER})` : "")
      );
      setLastWin(totalWinCoins);
      sounds.win();
    } else {
      setMessage(usingFS || freeSpinsRef.current > 0 ? "No win in free spin." : "No win. Try again!");
    }

    if (retriggerFS > 0) grantFreeSpins(retriggerFS);
    setSpinning(false);

    if (autoRef.current) {
      schedule(() => {
        if (!spinningRef.current && (freeSpinsRef.current > 0 || coinsRef.current >= totalBetNow)) {
          handleSpin();
        }
      }, fast ? 200 : 500);
    }
    setTimeout(() => maybeUpdateAchievements("spend", totalSpent + totalBetNow), 0);
  }

  function spendGems(n) {
    if (gemsRef.current < n) return false;
    setGems((g) => g - n);
    return true;
  }

  function buyOffer(offer) {
    if (!spendGems(offer.gems)) { setMessage("Not enough Gems."); return; }
    if (offer.give.coins) setCoins((c) => {
      const nc = c + offer.give.coins;
      setTimeout(() => maybeUpdateAchievements("bank", nc), 0);
      return nc;
    });
    if (offer.give.freespins) grantFreeSpins(offer.give.freespins);
    setMessage(`Purchased: ${offer.label}`);
  }

  function bonusBuyWithGems() {
    if (!spendGems(BONUS_BUY_GEMS_COST)) { setMessage("Not enough Gems for Bonus Buy."); return; }
    grantFreeSpins(SCATTER_FREESPINS[3]);
  }
function bonusBuyWithCoins() {
  const cost = BONUS_BUY_COINS_MULTIPLIER * totalBetNow;
  if (coinsRef.current < cost) { setMessage(`Need ${cost} coins to buy bonus.`); return; }

  // вместо мгновенной покупки — открываем подтверждение
  setConfirmBonus({ cost, totalBetNow });
}

async function confirmBonusBuyCoinsProceed() {
  if (!confirmBonus) return;
  const { cost } = confirmBonus;

try {
    // списываем монеты и учитываем траты
    setCoins((c) => c - cost);
    setTotalSpent((t) => t + cost);
    addSpendProgress(cost);
    setTimeout(() => maybeUpdateAchievements("spend", totalSpent + cost), 0);

    // форс-спин со скаттерами
    const forced = buildForcedScatterCols();
    await runBonusBuyCoinsSpin(forced);
  } catch (e) {
    console.error("Bonus buy failed:", e);
    setMessage("Bonus buy failed. Try again.");
  } finally {
    setConfirmBonus(null); // закрыть всегда
  }
}

useEffect(() => {
  if (bonusLocked && freeSpins === 0) {
    setBonusLocked(false);            // 🔓 возвращаем возможность менять ставку
  }
}, [freeSpins, bonusLocked]);

  async function startCheckout(realMoneyPack) {
    if (!session) { setMessage("Sign in first."); return; }
    try {
      const res = await fetch(`${API}/pay/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ packId: realMoneyPack.id }),
      });
      const data = await res.json();

      if (data?.ok && data.mocked) {
        setMessage(`✅ Test purchase credited: +${data.gemsAdded} 💎`);
        const r = await db.loadProfile(session.userId);
        if (r?.ok && r.data) {
          if (typeof r.data.gems === "number") setGems(r.data.gems);
          if (typeof r.data.coins === "number") setCoins(r.data.coins);
          if (typeof r.data.freeSpins === "number") setFreeSpins(r.data.freeSpins);
          if (typeof r.data.betPerLine === "number") setBetPerLine(r.data.betPerLine);
        }
        return;
      }

      if (data?.ok && data.url) {
        window.location.href = data.url;
      } else {
        setMessage("Checkout init failed.");
      }
    } catch (e) {
      setMessage("Payment error.");
    }
  }

  const claimableIds = useMemo(() => {
    const res = [];
    for (const a of ACHS) {
      if (achState.claimed.includes(a.id)) continue;
      if (a.type === "level" && level >= a.need) res.push(a.id);
      if (a.type === "bank" && coins >= a.need) res.push(a.id);
      if (a.type === "bg_one" && unlockedBgs.includes(a.need)) res.push(a.id);
      if (a.type === "bg_count" && unlockedBgs.filter(id => id !== "classic").length >= a.need) res.push(a.id);
      if (a.type === "spend" && totalSpent >= a.need) res.push(a.id);
    }
    return res;
  }, [ACHS, achState.claimed, level, coins, unlockedBgs, totalSpent]);

  const hasBadge = claimableIds.length > 0;
  function maybeUpdateAchievements() { /* триггер пересчёта через state */ }

  function claimAchievement(id) {
    const a = ACHS.find(x => x.id === id);
    if (!a) return;
    if (achState.claimed.includes(id)) return;

    let ok = false;
    if (a.type === "level") ok = level >= a.need;
    if (a.type === "bank") ok = coins >= a.need;
    if (a.type === "bg_one") ok = unlockedBgs.includes(a.need);
    if (a.type === "bg_count") ok = unlockedBgs.filter(id => id !== "classic").length >= a.need;
    if (a.type === "spend") ok = totalSpent >= a.need;
    if (!ok) return;

    setAchState((s) => ({ ...s, claimed: [...s.claimed, id] }));
    setGems((g) => g + (a.rewardGems || 1));
    setMessage(`🏆 ${a.title} — +${a.rewardGems || 1} 💎`);
  }

  // reels UI
  const reelUI = useMemo(() => (
    <div className="flex justify-center items-center mt-4 gap-3 max-[480px]:gap-2 max-[380px]:gap-1.5">
      {reels.map((col, i) => (
        <motion.div
          key={i}
          style={{ "--cell": "clamp(38px, 15vw, 60px)" }}
          className="bg-slate-900/70 border border-slate-700 rounded-xl 
                     p-2 max-[420px]:p-1.5 max-[360px]:p-1
                     flex flex-col items-center 
                     gap-2 max-[420px]:gap-1.5 max-[380px]:gap-1
                     shadow-[0_0_18px_rgba(148,163,184,0.08)]"
          initial={{ y: -10, opacity: 0.8 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 280, damping: 24 }}
        >
          {col.map((r, j) => (
            <motion.div
              key={`${r.id}-${i}-${j}-${r.emoji}`}
              className={
                "flex items-center justify-center bg-slate-800/50 rounded-lg shadow-inner " +
                (isHighlighted(i, j) ? "ring-4 ring-emerald-400" : "")
              }
              style={{
                width:  "var(--cell)",
                height: "var(--cell)",
                fontSize: "calc(var(--cell) * 0.55)",
              }}
              title={r.id}
              initial={{ scale: 0.9, rotate: -1, opacity: 0.6 }}
              animate={{ scale: isHighlighted(i, j) ? 1.05 : 1, rotate: 0, opacity: 1 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              whileTap={{ scale: 0.98 }}
            >
              {r.img ? (
  <img
    src={r.img}
    alt={r.id}
    className="w-[80%] h-[80%] object-contain pointer-events-none select-none"
    draggable={false}
  />
) : (
  r.emoji
)}
            </motion.div>
          ))}
        </motion.div>
      ))}
    </div>
  ), [reels, highlightCells]); // eslint-disable-line


function BetTotalControl({
  betPerLine, setBetPerLine, linesCount = 20,
  spinning = false, minTotal = 10
}) {
  const idx = Math.max(0, BETS_PER_LINE.indexOf(betPerLine));
  const canDec = idx > 0;
  const canInc = idx < BETS_PER_LINE.length - 1;
  const total = Math.round(betPerLine * linesCount);

  const rootRef = React.useRef(null);

  const setIdx = (i) => {
    if (i < 0 || i >= BETS_PER_LINE.length) return;
    setBetPerLine(BETS_PER_LINE[i]);
  };
  const dec = () => canDec && setIdx(idx - 1);
  const inc = () => canInc && setIdx(idx + 1);

  // ---- ЗАМЕНА useHold на Pointer Events ----
  const useHold = (fn, deps) => {
    const t = React.useRef();
    const running = React.useRef(false);

    // eslint-disable-next-line react-hooks/exhaustive-deps
    return React.useCallback((e) => {
      // игнорим не-основную кнопку мыши
      if (e.pointerType === 'mouse' && e.buttons !== 1) return;
      if (running.current || spinning) return;

      // чтобы браузер не генерил "клик"/mouse-события после тача
      e.preventDefault();

      running.current = true;
      fn();

      t.current = setTimeout(function rep() {
        fn();
        t.current = setTimeout(rep, 90);
      }, 420);

      const stop = () => {
        running.current = false;
        clearTimeout(t.current);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
        window.removeEventListener('pointerleave', stop);
      };

      window.addEventListener('pointerup', stop, { once: true });
      window.addEventListener('pointercancel', stop, { once: true });
      window.addEventListener('pointerleave', stop, { once: true });
    }, deps);
  };

  const holdDec = useHold(() => { if (!spinning) dec(); }, [spinning, idx, canDec]);
  const holdInc = useHold(() => { if (!spinning) inc(); }, [spinning, idx, canInc]);

  // клавиатура + колесо оставляем как было
  React.useEffect(() => {
    const el = rootRef.current; if (!el) return;
    const onKey = (e) => {
      if (spinning) return;
      if (e.key === "ArrowLeft" || e.key === "PageDown") { e.preventDefault(); dec(); }
      if (e.key === "ArrowRight" || e.key === "PageUp")  { e.preventDefault(); inc(); }
    };
    const onWheel = (e) => {
      if (spinning) return;
      if (Math.abs(e.deltaY) < 1) return;
      e.preventDefault();
      e.deltaY > 0 ? dec() : inc();
    };
    el.addEventListener("keydown", onKey);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("wheel", onWheel);
    };
  }, [spinning, idx]); // eslint-disable-line

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      // важно для мобилок — убирает лишние жесты/задержки
      style={{ touchAction: 'manipulation' }}
      className="w-full max-w-[620px] mx-auto bg-slate-900/60 border border-slate-800 rounded-xl p-2.5 sm:p-3 shadow-[0_0_22px_rgba(2,6,23,0.35)] focus:outline-none focus:ring-2 focus:ring-indigo-400"
      aria-label="Bet control"
    >
      <div className="flex items-center justify-between text-[10px] sm:text-xs uppercase text-slate-400 px-1">
        <span>BET (TOTAL, COINS)</span>
        <span>MIN: {minTotal}</span>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onPointerDown={holdDec}          // ← заменили onMouseDown/onTouchStart
          onContextMenu={(e) => e.preventDefault()}
          disabled={!canDec || spinning}
          className={"h-10 w-10 sm:h-11 sm:w-11 rounded-xl grid place-items-center border transition " +
            (canDec && !spinning
              ? "bg-slate-800 hover:bg-slate-700 border-slate-700"
              : "bg-slate-800/50 border-slate-800 opacity-60 cursor-not-allowed")}
          title="Decrease bet"
        >
          <span className="text-lg">◀</span>
        </button>

        <div className="flex-1 h-12 sm:h-14 rounded-xl border border-slate-700 bg-slate-900/40 grid place-items-center px-2">
          <div className="leading-tight -translate-y-[1px] text-center">
            <div className="text-lg sm:text-xl font-bold tabular-nums select-none">
              {total.toLocaleString()} <span className="align-middle">🪙</span>
            </div>
            <div className="text-[10px] sm:text-[11px] text-slate-400">
              {betPerLine} / line × {linesCount} lines
            </div>
          </div>
        </div>

        <button
          type="button"
          onPointerDown={holdInc}          // ← заменили onMouseDown/onTouchStart
          onContextMenu={(e) => e.preventDefault()}
          disabled={!canInc || spinning}
          className={"h-10 w-10 sm:h-11 sm:w-11 rounded-xl grid place-items-center border transition " +
            (canInc && !spinning
              ? "bg-slate-800 hover:bg-slate-700 border-slate-700"
              : "bg-slate-800/50 border-slate-800 opacity-60 cursor-not-allowed")}
          title="Increase bet"
        >
          <span className="text-lg">▶</span>
        </button>
      </div>

      <div aria-live="polite" className="sr-only">Total bet {total}</div>
    </div>
  );
}


// ========================= RETURN =========================
return (
  // 🔷 ФОН
  <div
    className="min-h-dvh flex flex-col text-white bg-cover bg-center bg-no-repeat bg-black overflow-hidden"
    style={{ backgroundImage: `url('${currentBgUrl}')` }}
  >
    {/* MAIN */}
    <main className="flex-1 px-3 sm:px-4 py-4 flex flex-col items-center bg-gradient-to-b from-slate-950/80 to-black/90">

      {/* ===== TOP HUD ===== */}
      <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-3">
        {/* Балансы + FX/Music в одной линии */}
        <div className="flex items-center gap-3 bg-slate-900/70 border border-slate-800 rounded-2xl px-3 py-2 flex-1 min-w-[280px] min-w-0 flex-wrap shadow-[0_0_24px_rgba(2,6,23,0.35)] backdrop-blur-sm">
          {/* Coins (анимация при изменении) */}
          <div className="flex items-center gap-1.5 mr-1">
            <span className="text-xl drop-shadow">🪙</span>
            <motion.span
              key={`coins-${coins}`}
              initial={{ scale: 0.95, y: 0, opacity: 0.7 }}
              animate={{ scale: 1.06, y: -1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 500, damping: 24 }}
              className="font-extrabold tabular-nums text-emerald-300"
              title="Coins"
            >
              {coins}
            </motion.span>
            <button
              onClick={() => { setShowWallet(true); }}
              className="ml-1 px-2 py-0.5 text-xs rounded-full bg-gradient-to-b from-amber-400 to-amber-300 text-slate-900 font-bold hover:from-amber-300 hover:to-amber-200 shadow-[0_4px_14px_rgba(251,191,36,0.35)]"
              title="Open Shop"
            >
              +
            </button>
          </div>

          <div className="hidden sm:block w-px h-5 bg-slate-700/70 mx-1" />

          {/* Gems */}
          <div className="flex items-center gap-1.5">
            <span className="text-xl drop-shadow">💎</span>
            <motion.span
              key={`gems-${gems}`}
              initial={{ scale: 0.95, opacity: 0.7 }}
              animate={{ scale: 1.04, opacity: 1 }}
              transition={{ type: "spring", stiffness: 500, damping: 24 }}
              className="font-extrabold tabular-nums text-cyan-300"
              title="Gems"
            >
              {gems}
            </motion.span>
            <button
              onClick={() => { setShowWallet(true); }}
              className="ml-1 px-2 py-0.5 text-xs rounded-full bg-gradient-to-b from-fuchsia-500 to-fuchsia-400 text-white font-bold hover:from-fuchsia-400 hover:to-fuchsia-300 shadow-[0_4px_14px_rgba(217,70,239,0.45)]"
              title="Open Shop"
            >
              +
            </button>
          </div>

          <div className="hidden sm:block w-px h-5 bg-slate-700/70 mx-1" />

          {/* Free Spins */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] sm:text-xs uppercase text-slate-400">FS</span>
            <span className="font-semibold tabular-nums">{freeSpins}</span>
            {freeSpins > 0 && (
              <span className="text-[10px] sm:text-xs text-emerald-300 ml-1">×{FREESPIN_MULTIPLIER}</span>
            )}
          </div>

          {/* FX + Music (в одной линии, справа) */}
          <div className="ml-auto flex items-center gap-3 whitespace-nowrap">
            {/* FX */}
            <div className="flex items-center gap-2">
              <span className="text-[10px] sm:text-xs text-slate-400">🔊 FX</span>
              <input
                type="range"
                min="0" max="1" step="0.05"
                defaultValue={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="accent-emerald-400 w-24 sm:w-28"
                title="FX Volume"
              />
            </div>
            {/* Music */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setMusicOn(v => !v)}
                className={
                  "px-2 py-1 rounded-full border shadow-inner transition " +
                  (musicOn
                    ? "bg-emerald-600/70 border-emerald-400"
                    : "bg-slate-800 border-slate-700 hover:bg-slate-700")
                }
                title="Music"
              >
                🎵
              </button>
              <input
                type="range"
                min="0" max="1" step="0.05"
                value={musicVolume}
                onChange={(e) => setMusicVolume(Number(e.target.value))}
                className="accent-indigo-400 w-24 sm:w-28"
                title="Music Volume"
              />
            </div>
          </div>
        </div>

        {/* Уровень */}
        <div className="shrink-0">
          <LevelBadge level={level} xp={xp} cost={nextLevelCost(level)} />
        </div>

        {/* Справа: Achievements / Info / Account */}
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          {/* ACHIEVEMENTS */}
          <button
            onClick={() => setShowAchievements(true)}
            className="relative p-2 rounded-full bg-slate-900/70 border border-slate-800 hover:bg-slate-800 shadow-[0_0_14px_rgba(148,163,184,0.25)] transition"
            title="Achievements"
          >
            🏆
            <AnimatePresence>
              {hasBadge && (
                <motion.span
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-fuchsia-500 text-[10px] grid place-items-center"
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  exit={{ scale: 0 }}
                  transition={{ type: "spring", stiffness: 500, damping: 24 }}
                >
                  {Math.min(9, claimableIds.length)}
                </motion.span>
              )}
            </AnimatePresence>
          </button>

          {/* Info */}
          <button
            onClick={() => { setShowPaytable(true); }}
            className="p-2 rounded-full bg-slate-900/70 border border-slate-800 hover:bg-slate-800 shadow-[0_0_14px_rgba(148,163,184,0.25)] transition"
            title="Paytable"
          >
            𝑖
          </button>

          {/* Account */}
          <button
            onClick={() => setShowAccount(true)}
            className="px-3 py-2 rounded-2xl bg-gradient-to-b from-slate-900/80 to-slate-900/40 border border-slate-700 hover:from-slate-800/90 hover:to-slate-800/50 max-w-[46vw] sm:max-w-none truncate shadow-[0_6px_24px_rgba(2,6,23,0.35)]"
            title={session ? `Logged in as ${session.displayName || session.userId}` : "Sign in"}
          >
            {session ? `👤 ${session.displayName || session.userId}` : "👤 Sign in"}
          </button>
        </div>
      </div>

      {/* ===== Заголовок ===== */}
      <h1 className="text-2xl sm:text-4xl font-extrabold mt-4 text-center drop-shadow-[0_4px_24px_rgba(99,102,241,0.35)]">
        🎰 Emrilox Slots — 5×3 · 20 Lines
      </h1>
      <p className="text-slate-400 mb-2 text-[11px] sm:text-sm">Demo · No real money · RTP tuned lower</p>

      {/* ===== Рилы + бонусы ===== */}
      <div className="relative w-full max-w-4xl mt-2">
        {/* масштаб на мобилке */}
        <div className="px-1 overflow-x-auto [transform-origin:center]">
          {reelUI}
        </div>

        {/* Монетки при выигрыше */}
        {lastWin > 0 && <CoinBurst triggerKey={String(lastWin)} />}

        {/* Победный тостер */}
<AnimatePresence>
  {lastWin > 0 && (
    <motion.div
      key={`lastwin-${lastWin}`}
      initial={{ y: -8, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: -8, opacity: 0 }}
      transition={{ type: "spring", stiffness: 360, damping: 28 }}
      className="absolute left-1/2 -translate-x-1/2 top-2 text-emerald-300 font-extrabold text-sm pointer-events-none"
    >
      +{lastWin.toLocaleString()} 🪙
    </motion.div>
  )}
</AnimatePresence>

        {/* Боковые кнопки бонуса — ≥ sm */}
        <div className="hidden sm:flex flex-col items-center gap-3 absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2">
          <div className="flex flex-col items-center">
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={bonusBuyWithGems}
              className="w-14 h-14 rounded-full bg-gradient-to-b from-fuchsia-500 to-fuchsia-600 hover:from-fuchsia-400 hover:to-fuchsia-500 border border-fuchsia-300/70 shadow-[0_0_22px_rgba(217,70,239,0.6)] transition"
              title={`Buy Bonus — ${BONUS_BUY_GEMS_COST} 💎`}
            >
              <div className="text-center leading-tight">
                <div className="text-lg">🎁</div>
                <div className="text-[10px] font-semibold">BUY 💎</div>
              </div>
            </motion.button>
            <div className="text-[10px] text-slate-300 mt-1">{BONUS_BUY_GEMS_COST}💎</div>
          </div>

          <div className="flex flex-col items-center">
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={bonusBuyWithCoins}
              className="w-14 h-14 rounded-full bg-gradient-to-b from-amber-300 to-amber-400 hover:from-amber-200 hover:to-amber-300 text-slate-900 border border-amber-200/80 shadow-[0_0_22px_rgba(251,191,36,0.55)] transition"
              title={`Buy Bonus — ${BONUS_BUY_COINS_MULTIPLIER}× bet`}
            >
              <div className="text-center leading-tight">
                <div className="text-lg">🎁</div>
                <div className="text-[10px] font-semibold">BUY 🪙</div>
              </div>
            </motion.button>
            <div className="text-[10px] text-slate-300 mt-1">{BONUS_BUY_COINS_MULTIPLIER}× bet</div>
          </div>
        </div>
      </div>

      {/* Моб. бонусы */}
      <div className="sm:hidden flex justify-center gap-5 mt-4">
        <div className="flex flex-col items-center">
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={bonusBuyWithGems}
            className="w-12 h-12 rounded-full bg-gradient-to-b from-fuchsia-500 to-fuchsia-600 border border-fuchsia-300/70 transition shadow-[0_0_18px_rgba(217,70,239,0.55)]"
            title={`Buy Bonus — ${BONUS_BUY_GEMS_COST} 💎`}
          >
            🎁
          </motion.button>
          <div className="text-[10px] text-slate-300 mt-1">{BONUS_BUY_GEMS_COST}💎</div>
        </div>
        <div className="flex flex-col items-center">
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={bonusBuyWithCoins}
            className="w-12 h-12 rounded-full bg-gradient-to-b from-amber-300 to-amber-400 text-slate-900 border border-amber-200/80 transition shadow-[0_0_18px_rgba(251,191,36,0.55)]"
            title={`Buy Bonus — ${BONUS_BUY_COINS_MULTIPLIER}× bet`}
          >
            🎁
          </motion.button>
          <div className="text-[10px] text-slate-300 mt-1">{BONUS_BUY_COINS_MULTIPLIER}× bet</div>
        </div>
      </div>

      {/* Статус */}
      <div className="mt-3 text-slate-300 text-sm min-h-[1.5rem] text-center px-2">
        {message}
      </div>

      {/* ===== Нижняя панель ===== */}
      <div className="w-full max-w-4xl mt-3 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3">
        {/* Ставка */}
        <div className="order-2 sm:order-1">
          <BetTotalControl
 betPerLine={betPerLine}
  setBetPerLine={(b) => !spinning && !bonusLocked && setBetPerLine(b)}
  spinning={spinning || bonusLocked}
  linesCount={NUM_LINES}
  minTotal={minTotalBet}
/>
        </div>

        {/* FAST / AUTO / SPIN */}
        <div className="order-1 sm:order-2 flex items-end justify-center sm:justify-end">
          <div className="flex items-center gap-3">
            {/* FAST */}
            <motion.button
              onClick={() => { setFast(v => !v); sounds.click(); }}
              whileTap={{ scale: 0.98 }}
              className={
                "px-4 py-2 rounded-full font-semibold transition shadow-[0_10px_24px_rgba(34,211,238,0.25)] border " +
                (fast
                  ? "bg-gradient-to-b from-cyan-500/80 to-cyan-400/80 text-slate-900 border-cyan-300"
                  : "bg-slate-900/30 border-cyan-500/40 text-cyan-300 hover:bg-slate-900/50")
              }
              title="Fast Spins"
            >
              ⚡ FAST
            </motion.button>

            {/* AUTO */}
            <motion.button
              onClick={() => setAuto(a => !a)}
              whileTap={{ scale: 0.98 }}
              className={
                "px-4 py-2 rounded-full font-semibold transition shadow-[0_10px_24px_rgba(236,72,153,0.25)] border " +
                (auto
                  ? "bg-gradient-to-b from-fuchsia-500/80 to-pink-500/80 text-white border-pink-300"
                  : "bg-slate-900/30 border-pink-500/40 text-pink-300 hover:bg-slate-900/50")
              }
              title="Auto-Spin"
            >
              ▶️ AUTO
            </motion.button>

            {/* SPIN */}
            <motion.button
              onClick={handleSpin}
              disabled={!canSpin}
              whileTap={canSpin ? { scale: 0.98 } : {}}
              className={
                "w-20 h-20 sm:w-24 sm:h-24 rounded-full font-extrabold ring-1 ring-inset transition " +
                (canSpin
                  ? "bg-gradient-to-br from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 ring-emerald-300 text-slate-900 shadow-[0_10px_40px_rgba(16,185,129,0.45)]"
                  : "bg-slate-700 text-slate-300 ring-slate-600 cursor-not-allowed")
              }
              title={freeSpins > 0 ? "Free Spin" : `Spin (−${totalBetNow})`}
            >
              {spinning ? "…" : "SPIN"}
            </motion.button>
          </div>
        </div>
      </div>

      {/* FOLLOW US */}
      <div className="mt-8 flex flex-col items-center gap-2 text-slate-300 text-xs">
        <div>Follow us on social media:</div>
        <div className="flex gap-6">
          {/* Telegram */}
          <div className="flex flex-col items-center">
            <a
              href="https://t.me/emrilox"
              target="_blank"
              rel="noreferrer"
              className="w-10 h-10 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center shadow-[0_6px_20px_rgba(56,189,248,0.25)]"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="currentColor" className="w-6 h-6 text-sky-400">
                <path d="M120,0C53.7,0,0,53.7,0,120c0,66.3,53.7,120,120,120c66.3,0,120-53.7,120-120C240,53.7,186.3,0,120,0z M176.3,81.1
                  l-24,113.3c-1.7,7.5-6.1,9.4-12.4,5.9l-34.3-25.3l-16.5,15.9c-1.8,1.8-3.3,3.3-6.7,3.3l2.4-34.5l62.8-56.7
                  c2.7-2.4-0.6-3.7-4.2-1.3l-77.6,48.8l-33.4-10.4c-7.3-2.3-7.5-7.3,1.5-10.8l130.5-50.3C172.2,67.8,178.4,71.9,176.3,81.1z"/>
              </svg>
            </a>
            <span className="text-[10px] text-slate-400 mt-1">Telegram</span>
          </div>

          {/* Discord */}
          <div className="flex flex-col items-center">
            <a
              href="https://discord.gg/6yZ9BYksB4"
              target="_blank"
              rel="noreferrer"
              className="w-10 h-10 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center shadow-[0_6px_20px_rgba(129,140,248,0.25)]"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 245 240" fill="currentColor" className="w-6 h-6 text-indigo-400">
                <path d="M104.4 104.5c-5.7 0-10.2 5-10.2 11.1s4.6 11.1 10.2 11.1c5.7 0 10.2-5 10.2-11.1.1-6.1-4.5-11.1-10.2-11.1zm36.2 0c-5.7 0-10.2 5-10.2 11.1s4.6 11.1 10.2 11.1c5.7 0 10.2-5 10.2-11.1s-4.5-11.1-10.2-11.1z"/>
                <path d="M189.5 20h-134C44.2 20 36 28.2 36 38.5v163c0 10.2 8.2 18.5 18.5 18.5h113.1l-5.3-18.4 12.8 11.9 12.1 11.2 21.5 19V38.5c0-10.3-8.2-18.5-18.2-18.5zm-39.9 139s-3.7-4.4-6.8-8.3c13.5-3.9 18.6-12.4 18.6-12.4-4.2 2.8-8.1 4.8-11.5 6.1-5 2.1-9.8 3.5-14.6 4.3-9.6 1.8-18.4 1.3-25.9-.1-5.7-1.1-10.6-2.6-14.7-4.3-2.3-1.1-4.9-2.2-7.4-4.2-.3-.3-.6-.5-.9-.8-.2-.2-.3-.3-.5-.5-.8-.9-1.3-1.6-1.3-1.6s5 8.3 18.3 12.3c-3.1 3.9-6.9 8.5-6.9 8.5-22.8-.7-31.5-15.7-31.5-15.7 0-33.3 14.9-60.4 14.9-60.4 14.9-11.1 29-10.8 29-10.8l1 1.2c-18.6 5.4-27.1 13.5-27.1 13.5s2.3-1.3 6.2-3c11.3-5 20.2-6.3 23.9-6.7.6-.1 1.1-.2 1.7-.2 6.1-.8 13-1 20.2-.2 9.5 1.1 19.7 3.9 30.1 9.6 0 0-8.2-7.8-25.9-13.2l1.4-1.6s14.1-.3 29 10.8c0 0 14.9 27.1 14.9 60.4 0 0-8.8 15-31.8 15.7z"/>
              </svg>
            </a>
            <span className="text-[10px] text-slate-400 mt-1">Discord</span>
          </div>
        </div>
      </div>
      {/* ===== /Follow us ===== */}

    </main>

    {/* ===== FOOTER ===== */}
    <footer className="mt-0 text-center text-[10px] sm:text-[11px] text-slate-300/90 py-3 bg-black/100 backdrop-blur-sm">
      © {new Date().getFullYear()} Emrilox — Demo only, no gambling.
    </footer>

    {/* ===== MODALS ===== */}

    {/* Paytable */}
    {showPaytable && (
      <Modal onClose={() => setShowPaytable(false)} title="Paytable">
        <div className="space-y-4 text-sm">
          <section>
            <h4 className="font-semibold mb-2">Line Symbols (coins = payout × bet/line)</h4>
            <ul className="space-y-1">
              {[...(WILD ? [WILD] : []), ...((Array.isArray(SYMBOLS) ? SYMBOLS : []))].map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <span className="text-xl">{s.emoji}</span>
                  <span className="uppercase text-xs text-slate-400">{s.id}</span>
                  <span className="ml-2">
                    {s.payouts?.[5] ? `5×=${s.payouts[5]} ` : ""}
                    {s.payouts?.[4] ? `· 4×=${s.payouts[4]} ` : ""}
                    {s.payouts?.[3] ? `· 3×=${s.payouts[3]} ` : ""}
                    {s.payouts?.[2] ? `· 2×=${s.payouts[2]}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h4 className="font-semibold mb-2">Scatter / Bonus (anywhere)</h4>
            <p>🎁 3× = {(SCATTER_PAYOUTS?.[3] ?? 0)}× total bet + {(SCATTER_FREESPINS?.[3] ?? 0)} FS</p>
            <p>🎁 4× = {(SCATTER_PAYOUTS?.[4] ?? 0)}× total bet + {(SCATTER_FREESPINS?.[4] ?? 0)} FS</p>
            <p>🎁 5× = {(SCATTER_PAYOUTS?.[5] ?? 0)}× total bet + {(SCATTER_FREESPINS?.[5] ?? 0)} FS</p>
            <p className="text-xs text-slate-400 mt-1">
              In Free Spins all wins ×{FREESPIN_MULTIPLIER ?? 1}. Retriggers add FS.
            </p>
          </section>

          <section>
            <h4 className="font-semibold mb-2">Lines</h4>
            <div className="grid grid-cols-5 gap-1 text-center text-xs text-slate-400">
              {Array.from({ length: Number(NUM_LINES ?? 0) }).map((_, i) => (
                <div key={i} className="bg-slate-800/50 rounded p-1">#{i + 1}</div>
              ))}
            </div>
          </section>
        </div>
      </Modal>
    )}

    {/* Confirm Bonus Buy (coins) */}
{confirmBonus && (
  <Modal title="Confirm Purchase" onClose={() => setConfirmBonus(null)}>
    <div className="text-center py-2">
      <div className="text-4xl mb-2">🎁</div>
      <div className="text-slate-200">
        Buy Bonus for <span className="font-bold text-amber-300">{confirmBonus.cost}</span> 🪙?
      </div>
      <div className="text-slate-400 text-sm mt-1">
        Current bet: {confirmBonus.totalBetNow} (total)
      </div>
      <div className="flex items-center justify-center gap-2 mt-4">
        <button
          className="px-4 py-2 rounded-full bg-slate-700 hover:bg-slate-600 text-slate-200"
          onClick={() => setConfirmBonus(null)}
        >
          Cancel
        </button>
        <button
          className="px-4 py-2 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-900 font-semibold"
          onClick={() => { if (!spinning) confirmBonusBuyCoinsProceed(); }}
        >
          Buy
        </button>
      </div>
    </div>
  </Modal>
)}

{/* FS Award Modal */}
{fsAward && (
  <Modal title="Bonus Award" onClose={() => setFsAward(null)}>
    <div className="text-center py-2">
      <div className="text-4xl mb-2">🎉</div>
      <div className="text-slate-200">
        You hit <span className="font-bold text-fuchsia-300">{fsAward.scatters}x</span> Scatter!
      </div>
      <div className="text-emerald-300 font-semibold mt-2">
        +{fsAward.fs} Free Spins
      </div>
      <button
        className="mt-4 px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-semibold"
        onClick={() => setFsAward(null)}
      >
        OK
      </button>
    </div>
  </Modal>
)}


    {/* SHOP */}
    {showWallet && (
      <Modal onClose={() => setShowWallet(false)} title="Shop">
        <div className="relative mb-3">
          <div className="rounded-xl bg-gradient-to-b from-slate-200 to-slate-50 text-slate-900 border border-slate-300 px-4 py-3 shadow-inner">
            <div className="flex items-center gap-3">
              <div className="text-2xl">🏆</div>
              <div className="text-xl sm:text-2xl font-extrabold drop-shadow">Slot Shop</div>
            </div>
          </div>
        </div>

        {/* GRID CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* BACKGROUNDS */}
          {[
            ...[{ id: "classic",  name: "Classic Casino", src: bgDefault,          cost: 0 }],
            ...[{ id: "neon",     name: "Neon Night",     src: neonBg,     cost: 8000 }],
            ...[{ id: "palace",   name: "Lava Palace",    src: palaceBg,   cost: 12000 }],
            ...[{ id: "ocean",    name: "Ocean View",     src: oceanBg,    cost: 9000 }],
          ].map((bg) => {
            const unlocked = unlockedBgs.includes(bg.id);
            const selected = selectedBgId === bg.id;
            return (
              <div
                key={bg.id}
                className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-900/60 shadow-lg"
              >
                <div className="px-3 py-2 bg-gradient-to-r from-amber-300 to-amber-200 text-slate-900 font-bold text-sm border-b border-amber-300/70">
                  {bg.name}
                </div>
                <div
                  className="h-32 bg-center bg-cover"
                  style={{ backgroundImage: `url('${bg.src}')` }}
                  title={bg.name}
                />
                <div className="p-3 flex items-center justify-between">
                  <div className="text-xs text-slate-400">
                    {unlocked ? (selected ? "Selected" : "Unlocked") : "Locked"}
                  </div>
                  <button
                    onClick={() => buyOrSelectBackground(bg)}
                    className={
                      "px-3 py-1.5 rounded-full text-sm font-semibold transition " +
                      (unlocked
                        ? (selected
                            ? "bg-emerald-500 text-slate-900"
                            : "bg-indigo-500 hover:bg-indigo-400 text-white")
                        : "bg-slate-800 hover:bg-slate-700 text-white border border-slate-700")
                    }
                  >
                    {unlocked ? (selected ? "USING" : "USE") : `BUY ${bg.cost} 🪙`}
                  </button>
                </div>
              </div>
            );
          })}

          {/* EXCHANGE: GEMS -> COINS */}
          {SHOP_OFFERS.filter(o => o.give.coins).map((o) => (
            <div key={o.id} className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-900/60 shadow-lg">
              <div className="px-3 py-2 bg-gradient-to-r from-yellow-300 to-yellow-200 text-slate-900 font-bold text-sm border-b border-yellow-300/70">
                Exchange 💎 → 🪙
              </div>
              <div className="p-4">
                <div className="text-slate-200 mb-2">{o.label}</div>
                <button
                  onClick={() => buyOffer(o)}
                  className="w-full px-3 py-2 rounded-full bg-fuchsia-600 hover:bg-fuchsia-500 font-semibold"
                >
                  {o.gems} 💎
                </button>
                <p className="text-[11px] text-slate-400 mt-2">Spend Gems to receive Coins instantly.</p>
              </div>
            </div>
          ))}

          {/* FREE SPINS FOR GEMS */}
          {SHOP_OFFERS.filter(o => o.give.freespins).map((o) => (
            <div key={o.id} className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-900/60 shadow-lg">
              <div className="px-3 py-2 bg-gradient-to-r from-cyan-300 to-cyan-200 text-slate-900 font-bold text-sm border-b border-cyan-300/70">
                Free Spins
              </div>
              <div className="p-4">
                <div className="text-slate-200 mb-2">+{o.give.freespins} Free Spins</div>
                <button
                  onClick={() => buyOffer(o)}
                  className="w-full px-3 py-2 rounded-full bg-fuchsia-600 hover:bg-fuchsia-500 font-semibold"
                >
                  {o.gems} 💎
                </button>
                <p className="text-[11px] text-slate-400 mt-2">
                  Free Spins apply at current bet/line and pay ×{FREESPIN_MULTIPLIER}.
                </p>
              </div>
            </div>
          ))}

          {/* BONUS BUY */}
          <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-900/60 shadow-lg">
            <div className="px-3 py-2 bg-gradient-to-r from-purple-300 to-purple-200 text-slate-900 font-bold text-sm border-b border-purple-300/70">
              Bonus Buy
            </div>
            <div className="p-4 grid grid-cols-2 gap-2">
              <button
                onClick={bonusBuyWithGems}
                className="px-3 py-2 rounded-full bg-fuchsia-600 hover:bg-fuchsia-500 font-semibold"
              >
                {BONUS_BUY_GEMS_COST} 💎
              </button>
              <button
                onClick={bonusBuyWithCoins}
                className="px-3 py-2 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-900 font-semibold"
              >
                {BONUS_BUY_COINS_MULTIPLIER}× bet 🪙
              </button>
              <p className="col-span-2 text-[11px] text-slate-400">
                Grants {SCATTER_FREESPINS[3]} Free Spins at current bet.
              </p>
            </div>
          </div>

          {/* REAL MONEY GEMS (STUB) */}
          <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-900/60 shadow-lg">
            <div className="px-3 py-2 bg-gradient-to-r from-rose-300 to-rose-200 text-slate-900 font-bold text-sm border-b border-rose-300/70">
              Purchase 💎 (real money)
            </div>
            <div className="p-4 flex flex-wrap gap-2">
              {[
                { id: "gems_small",  title: "50 💎",  price: "$0.99", gems: 50 },
                { id: "gems_medium", title: "300 💎", price: "$4.99", gems: 300 },
                { id: "gems_big",    title: "700 💎", price: "$9.99", gems: 700 },
              ].map((pack) => (
                <button
                  key={pack.id}
                  onClick={() => startCheckout(pack)}
                  className="px-3 py-2 rounded-full bg-fuchsia-600 hover:bg-fuchsia-500"
                >
                  {pack.title} — {pack.price}
                </button>
              ))}
              <p className="text-[11px] text-slate-400 w-full">
                Stub only. Integrate Stripe/StoreKit/BillingClient for production.
              </p>
            </div>
          </div>
        </div>
      </Modal>
    )}

    {/* Account */}
    {showAccount && (
      <AccountModal
        session={session}
        onClose={() => setShowAccount(false)}
        onLogin={handleLogin}
        onLogout={handleLogout}
      />
    )}

    {/* Achievements */}
    {showAchievements && (
      <Modal title="Achievements" onClose={() => setShowAchievements(false)}>
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <div className="text-slate-300">
              Total: <span className="font-semibold">{ACHS.length}</span> · Claimed:{" "}
              <span className="font-semibold">{achState.claimed.length}</span>
            </div>
            {claimableIds.length > 0 && (
              <div className="text-fuchsia-300 font-semibold">
                Ready to claim: {claimableIds.length}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {ACHS.map((a) => {
              const claimed = achState.claimed.includes(a.id);

              let cur = 0, max = 1, done = false, subtitle = "", showBar = false;

              if (a.type === "level") {
                cur = level; max = a.need; showBar = true;
                subtitle = `Reach level ${a.need}`;
                done = level >= a.need;
              } else if (a.type === "bank") {
                cur = coins; max = a.need; showBar = true;
                subtitle = `Hold ${a.need.toLocaleString()} coins`;
                done = coins >= a.need;
              } else if (a.type === "bg_one") {
                cur = unlockedBgs.includes(a.need) ? 1 : 0; max = 1; showBar = false;
                subtitle = `Own background: ${a.need}`;
                done = cur >= 1;
              } else if (a.type === "bg_count") {
                const cnt = unlockedBgs.filter(id => id !== "classic").length;
                cur = cnt; max = a.need; showBar = true;
                subtitle = `Own ${a.need} background(s)`;
                done = cnt >= a.need;
              } else if (a.type === "spend") {
                cur = totalSpent; max = a.need; showBar = true;
                subtitle = `Total spend ${a.need.toLocaleString()} coins`;
                done = totalSpent >= a.need;
              }

              const pct = Math.max(0, Math.min(100, Math.floor((cur / max) * 100)));

              return (
                <div
                  key={a.id}
                  className="relative rounded-2xl border border-slate-700 bg-slate-900/60 p-3 overflow-hidden shadow-[0_10px_30px_rgba(2,6,23,0.35)]"
                >
                  <div className="absolute top-2 right-2">
                    <span
                      className={
                        "px-2 py-0.5 rounded-full text-[10px] " +
                        (claimed
                          ? "bg-emerald-500 text-slate-900"
                          : done
                          ? "bg-fuchsia-500 text-white"
                          : "bg-slate-700 text-slate-200")
                      }
                    >
                      {claimed ? "CLAIMED" : done ? "READY" : "LOCKED"}
                    </span>
                  </div>

                  <div className="flex items-start gap-2 pr-16">
                    <div className="text-xl">🏆</div>
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{a.title}</div>
                      <div className="text-[11px] text-slate-400">{subtitle}</div>

                      {showBar && (
                        <div className="mt-2">
                          <div className="h-2 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
                            <div
                              className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {Math.min(cur, max).toLocaleString()} / {max.toLocaleString()}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between">
                    <div className="text-[12px] text-slate-300">
                      Reward: <span className="font-semibold">+{a.rewardGems || 1} 💎</span>
                    </div>
                    <button
                      disabled={!done || claimed}
                      onClick={() => claimAchievement(a.id)}
                      className={
                        "px-3 py-1.5 rounded-full text-sm font-semibold transition " +
                        (claimed
                          ? "bg-slate-700 text-slate-300 cursor-not-allowed"
                          : done
                          ? "bg-emerald-500 hover:bg-emerald-400 text-slate-900"
                          : "bg-slate-800 text-slate-400 cursor-not-allowed")
                      }
                    >
                      {claimed ? "CLAIMED" : "CLAIM"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Modal>
    )}

    {/* Level-Up */}
    {levelUpInfo && (
      <Modal title="Level Up!" onClose={() => setLevelUpInfo(null)}>
        <div className="text-center py-4">
          <div className="text-5xl mb-2">⭐</div>
          <div className="text-xl font-bold mb-1">New Level: {levelUpInfo.newLevel}</div>
          <div className="text-slate-300 mb-4">Reward: +{levelUpInfo.gained} 💎</div>
          <button
            className="px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-semibold shadow-[0_10px_24px_rgba(16,185,129,0.35)]"
            onClick={() => setLevelUpInfo(null)}
          >
            OK
          </button>
        </div>
      </Modal>
    )}

    {/* Rescue */}
    {rescueShown && (
      <Modal title="Welcome Back!" onClose={() => setRescueShown(false)}>
        <div className="text-center py-2">
          <div className="text-4xl mb-2">🎁</div>
          <div className="text-slate-200">We sent you a small refill so you can keep playing.</div>
          <div className="text-emerald-300 font-semibold mt-2">+500 🪙  &  +3 💎</div>
          <button
            className="mt-4 px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-semibold shadow-[0_10px_24px_rgba(16,185,129,0.35)]"
            onClick={() => setRescueShown(false)}
          >
            OK
          </button>
        </div>
      </Modal>
    )}

    {/* Daily bonus */}
    {showDaily && (
      <Modal title="Daily Bonus" onClose={() => setShowDaily(false)}>
        <div className="text-center py-2">
          <div className="text-4xl mb-2">⏰</div>
          <div className="text-slate-200">Claim your 24h reward:</div>
          <div className="text-fuchsia-300 font-semibold mt-2">+{DAILY_BONUS_GEMS} 💎</div>
          <button
            className="mt-4 px-4 py-2 rounded-full bg-fuchsia-600 hover:bg-fuchsia-500 font-semibold shadow-[0_10px_24px_rgba(217,70,239,0.35)]"
            onClick={claimDaily}
          >
            Claim
          </button>
        </div>
      </Modal>
    )}
  </div>
);
}