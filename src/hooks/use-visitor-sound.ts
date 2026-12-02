import { useCallback, useEffect, useRef, useState } from "react";
import { VISITOR_CHIME } from "@/lib/visitor-sound";

type Rig = {
  context: AudioContext;
  master: GainNode;
};

/** Builds the audio graph once: chime -> master gain -> limiter -> speakers. */
function createRig(): Rig {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 1;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 6;
  limiter.ratio.value = 14;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  master.connect(limiter);
  limiter.connect(context.destination);
  return { context, master };
}

/** Audio is unlocked only by an explicit click, never during render/SSR. */
export function useVisitorSound() {
  const rig = useRef<Rig | null>(null);
  const allowed = useRef(false);
  const nextStart = useRef(0);
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const play = useCallback(() => {
    const current = rig.current;
    if (!allowed.current || !current) return;
    const { context, master } = current;
    if (context.state !== "running") {
      allowed.current = false;
      setEnabled(false);
      setError("Your browser paused sound. Select Enable Sound again.");
      return;
    }
    try {
      const start = Math.max(context.currentTime, nextStart.current);
      nextStart.current = start + VISITOR_CHIME.ringLength;
      const strikes = [0, VISITOR_CHIME.strikeGap];
      for (const offset of strikes) {
        for (const partial of VISITOR_CHIME.partials) {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.type = "sine";
          oscillator.frequency.value = partial.frequency;
          const from = start + offset;
          gain.gain.setValueAtTime(0, from);
          gain.gain.linearRampToValueAtTime(partial.volume, from + VISITOR_CHIME.attack);
          gain.gain.exponentialRampToValueAtTime(0.0001, from + VISITOR_CHIME.decay);
          oscillator.connect(gain);
          gain.connect(master);
          oscillator.start(from);
          oscillator.stop(from + VISITOR_CHIME.decay + 0.02);
          oscillator.onended = () => {
            oscillator.disconnect();
            gain.disconnect();
          };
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
      if (!rig.current || rig.current.context.state === "closed") {
        rig.current = createRig();
      }
      await rig.current.context.resume();
      if (rig.current.context.state !== "running") throw new Error("Sound blocked");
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
    void rig.current?.context.suspend().catch(() => {});
  }, []);

  useEffect(() => () => {
    allowed.current = false;
    void rig.current?.context.close().catch(() => {});
    rig.current = null;
  }, []);

  return { enabled, error, enable, mute, play };
}
