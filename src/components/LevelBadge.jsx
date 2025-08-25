import React from "react";

export default function LevelBadge({ level, xp, cost }) {
  const pct = Math.max(0, Math.min(100, (xp / cost) * 100));
  return (
    <div className="flex items-center gap-2 bg-slate-900/70 border border-slate-800 rounded-2xl px-3 py-2">
      <div className="flex flex-col items-center mr-1">
        <div className="relative w-10 h-10 rounded-full grid place-items-center
                        bg-gradient-to-br from-yellow-300 to-amber-400 text-slate-900 font-extrabold shadow-[0_0_18px_rgba(251,191,36,0.45)]">
          <span className="text-lg leading-none">★</span>
        </div>
        <div className="text-[10px] leading-none font-black tracking-tight mt-1">{level}</div>
      </div>
      <div className="w-36 sm:w-48">
        <div className="text-[10px] uppercase text-slate-400">Level</div>
        <div className="h-2 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
          <div className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400" style={{ width: `${pct}%` }} />
        </div>
        <div className="text-[10px] text-slate-400 mt-0.5">{Math.floor(xp)}/{cost}</div>
      </div>
    </div>
  );
}
