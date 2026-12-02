import assert from "node:assert/strict";
import { test } from "node:test";
import { VISITOR_CHIME, chimePeakVolume } from "./visitor-sound";

test("the visitor chime is pitched high enough to cut through room noise", () => {
  const highest = Math.max(...VISITOR_CHIME.partials.map((p) => p.frequency));
  assert.ok(highest >= 3000, `expected a partial above 3000 Hz, got ${highest}`);
});

test("the visitor chime is loud enough to be heard across a room", () => {
  assert.ok(chimePeakVolume() >= 0.5, `expected peak >= 0.5, got ${chimePeakVolume()}`);
});

test("both ting strikes fit inside one ring window", () => {
  assert.ok(
    VISITOR_CHIME.ringLength >= VISITOR_CHIME.strikeGap * 2,
    `ring ${VISITOR_CHIME.ringLength}s must cover two strikes at ${VISITOR_CHIME.strikeGap}s apart`,
  );
});
