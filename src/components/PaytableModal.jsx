import React from "react";
import Modal from "./Modal";

export default function PaytableModal({
  onClose,
  symbols,
  wild,
  scatterPayouts,
  scatterFreespins,
  freespinMultiplier,
  numLines,
}) {
  return (
    <Modal onClose={onClose} title="Paytable">
      <div className="space-y-4 text-sm">
        <section>
          <h4 className="font-semibold mb-2">Line Symbols (coins = payout × bet/line)</h4>
          <ul className="space-y-1">
            {[wild, ...symbols].map((s) => (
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
          <p>🎁 3× = {scatterPayouts[3]}× total bet + {scatterFreespins[3]} FS</p>
          <p>🎁 4× = {scatterPayouts[4]}× total bet + {scatterFreespins[4]} FS</p>
          <p>🎁 5× = {scatterPayouts[5]}× total bet + {scatterFreespins[5]} FS</p>
          <p className="text-xs text-slate-400 mt-1">
            In Free Spins all wins ×{freespinMultiplier}. Retriggers add FS.
          </p>
        </section>

        <section>
          <h4 className="font-semibold mb-2">Lines</h4>
          <div className="grid grid-cols-5 gap-1 text-center text-xs text-slate-400">
            {Array.from({ length: numLines }).map((_, i) => (
              <div key={i} className="bg-slate-800/50 rounded p-1">#{i + 1}</div>
            ))}
          </div>
        </section>
      </div>
    </Modal>
  );
}
