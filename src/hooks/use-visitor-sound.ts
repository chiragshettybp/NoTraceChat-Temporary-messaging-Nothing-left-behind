import { useCallback, useEffect, useRef, useState } from "react";

/** Audio is unlocked only by an explicit click, never during render/SSR. */
export function useVisitorSound() {
  const audio = useRef<AudioContext | null>(null);
  const allowed = useRef(false);
  const nextStart = useRef(0);
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const play = useCallback(() => {
    const context = audio.current;
    if (!allowed.current || !context) return;
    if (context.state !== "running") {
      allowed.current = false;
      setEnabled(false);
      setError("Your browser paused sound. Select Enable Sound again.");
      return;
    }
    try {
      const start = Math.max(context.currentTime, nextStart.current);
      nextStart.current = start + 0.8;
      for (const offset of [0, 0.32]) {
        for (const [frequency, volume] of [[1046.5, 0.16], [2093, 0.035]]) {
          if (frequency === undefined || volume === undefined) continue;
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.type = "sine";
          oscillator.frequency.value = frequency;
          gain.gain.setValueAtTime(0, start + offset);
          gain.gain.linearRampToValueAtTime(volume, start + offset + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.28);
          oscillator.connect(gain);
          gain.connect(context.destination);
          oscillator.start(start + offset);
          oscillator.stop(start + offset + 0.3);
          oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
        }
      }
    } catch {
      allowed.current = false;
      setEnabled(false);
      setError("Sound could not play. Select Enable Sound to retry.");
    }
  }, []);

  const enable = useCallback(async () => {
    setError(null);
    try {
      if (!audio.current || audio.current.state === "closed") {
        audio.current = new AudioContext();
      }
      await audio.current.resume();
      if (audio.current.state !== "running") throw new Error("Sound blocked");
      allowed.current = true;
      setEnabled(true);
      play();
    } catch {
      allowed.current = false;
      setEnabled(false);
      setError("Your browser blocked sound. Check site sound settings and try again.");
    }
  }, [play]);

  const mute = useCallback(() => {
    allowed.current = false;
    setEnabled(false);
    nextStart.current = 0;
    void audio.current?.suspend().catch(() => {});
  }, []);

  useEffect(() => () => {
    allowed.current = false;
    void audio.current?.close().catch(() => {});
    audio.current = null;
  }, []);

  return { enabled, error, enable, mute, play };
}