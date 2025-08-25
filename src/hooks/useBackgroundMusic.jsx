import { useEffect, useRef, useState } from "react";
import { LS_KEYS } from "../storage/keys";

export default function useBackgroundMusic(src) {
  const audioRef = useRef(null);
  const [musicOn, setMusicOn] = useState(() => (localStorage.getItem(LS_KEYS.musicOn) ?? "1") !== "0");
  const [musicVolume, setMusicVolume] = useState(() => Number(localStorage.getItem(LS_KEYS.musicVolume) ?? 0.3));

  useEffect(() => {
    if (!src) return;
    const a = new Audio(src);
    a.loop = true;
    a.volume = musicVolume;
    a.muted = !musicOn;
    audioRef.current = a;

    const tryPlayOnce = () => { musicOn && a.play().catch(() => {}); window.removeEventListener("pointerdown", tryPlayOnce); };
    window.addEventListener("pointerdown", tryPlayOnce, { once: true });

    return () => { a.pause(); audioRef.current = null; };
  }, [src]); // eslint-disable-line

  useEffect(() => {
    localStorage.setItem(LS_KEYS.musicOn, musicOn ? "1" : "0");
    const a = audioRef.current; if (!a) return;
    a.muted = !musicOn;
    if (musicOn) a.play().catch(() => {}); else a.pause();
  }, [musicOn]);

  useEffect(() => {
    localStorage.setItem(LS_KEYS.musicVolume, String(musicVolume));
    const a = audioRef.current; if (a) a.volume = musicVolume;
  }, [musicVolume]);

  return { audioRef, musicOn, setMusicOn, musicVolume, setMusicVolume };
}
