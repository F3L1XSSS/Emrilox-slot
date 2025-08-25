import React from "react";

export default function CoinBurst({ triggerKey }) {
  const coins = Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2;
    const radius = 60 + Math.random() * 80;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius * 0.6 - 20;
    const delay = Math.random() * 80;
    const scale = 0.8 + Math.random() * 0.8;
    return { x, y, delay, scale, id: i };
  });

  return (
    <>
      <style>{`
        @keyframes coin-pop {
          0%   { transform: translate(0,0) scale(0.6); opacity: 0; }
          10%  { opacity: 1; }
          100% { transform: translate(var(--dx), var(--dy)) scale(1); opacity: 0; }
        }
      `}</style>
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        {coins.map((c) => (
          <div
            key={triggerKey + "-" + c.id}
            style={{
              "--dx": `${c.x}px`,
              "--dy": `${c.y}px`,
              animation: `coin-pop ${700 + Math.random() * 350}ms cubic-bezier(.15,.8,.35,1) ${c.delay}ms forwards`,
              fontSize: `${18 * c.scale}px`,
              filter: "drop-shadow(0 0 6px rgba(16,185,129,0.65))",
            }}
            className="absolute"
          >
            🪙
          </div>
        ))}
      </div>
    </>
  );
}
