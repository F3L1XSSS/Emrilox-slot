import { useRef } from "react";
import { LS_KEYS } from "../storage/keys";

export default function useSoundEngine() {
  const ctxRef = useRef(null);
  const volumeRef = useRef(Number(localStorage.getItem(LS_KEYS.volume) ?? 0.4));

  function setVolume(v) {
    volumeRef.current = Math.max(0, Math.min(1, v));
    localStorage.setItem(LS_KEYS.volume, String(volumeRef.current));
  }

  function ensureCtx() {
    if (!ctxRef.current) {
      ctxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    }
    return ctxRef.current;
  }

  function beep({ freq = 440, dur = 0.08, type = "sine", gain = volumeRef.current }) {
    const ctx = ensureCtx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.value = gain;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur);
  }

  const sounds = {
    click: () => beep({ freq: 600, dur: 0.05, type: "triangle" }),
    spin:  () => beep({ freq: 220, dur: 0.08, type: "sawtooth" }),
    stop:  () => beep({ freq: 180, dur: 0.08, type: "square" }),
    win:   () => { beep({ freq: 660, dur: 0.06, type: "sine" }); setTimeout(() => beep({ freq: 880, dur: 0.06, type: "sine" }), 70); },
    bonus: () => { beep({ freq: 500, dur: 0.08, type: "triangle" }); setTimeout(() => beep({ freq: 700, dur: 0.08, type: "triangle" }), 90); setTimeout(() => beep({ freq: 900, dur: 0.08, type: "triangle" }), 180); },
  };

  return { sounds, setVolume, get volume() { return volumeRef.current; } };
}
