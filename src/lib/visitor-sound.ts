/** The visitor-arrival chime: a loud, high double "ting ting". */
export const VISITOR_CHIME = {
  /** Seconds between the two ting strikes. */
  strikeGap: 0.3,
  /** Seconds reserved per arrival so rapid visitors never stack into noise. */
  ringLength: 0.8,
  /** Partials per strike: a high fundamental with brighter shimmer above it. */
  partials: [
    { frequency: 2093, volume: 0.6 }, // C7
    { frequency: 3136, volume: 0.3 }, // G7
    { frequency: 4186, volume: 0.16 }, // C8
  ],
  /** Envelope: near-instant attack, longer decay so the chime carries. */
  attack: 0.008,
  decay: 0.34,
} as const;

/** Peak level of a single strike, used to keep the limiter from clipping. */
export function chimePeakVolume(): number {
  return VISITOR_CHIME.partials.reduce((total, partial) => total + partial.volume, 0);
}
