import assert from "node:assert/strict";
import { test } from "node:test";
import { VisitorArrivals } from "./visitor-arrivals";

test("existing visitors do not ring when the dashboard loads", () => {
  const tracker = new VisitorArrivals();
  assert.equal(tracker.snapshot(["existing-visitor"]), 0);
  assert.equal(tracker.arrival("existing-visitor"), false);
});

test("each new visitor rings once across broadcast, database, and polling", () => {
  const tracker = new VisitorArrivals();
  tracker.snapshot([]);
  assert.equal(tracker.arrival("new-visitor"), true);
  assert.equal(tracker.arrival("new-visitor"), false);
  assert.equal(tracker.snapshot(["new-visitor"]), 0);
});

test("polling detects visitors when realtime misses arrivals", () => {
  const tracker = new VisitorArrivals();
  tracker.snapshot(["existing"]);
  assert.equal(tracker.snapshot(["existing", "visitor-one", "visitor-two"]), 2);
  assert.equal(tracker.snapshot(["visitor-one", "visitor-two"]), 0);
});

test("removed or reordered conversations do not ring again", () => {
  const tracker = new VisitorArrivals();
  tracker.snapshot(["one", "two"]);
  tracker.snapshot([]);
  assert.equal(tracker.snapshot(["two", "one"]), 0);
});

test("arrival before the first snapshot is not repeated", () => {
  const tracker = new VisitorArrivals();
  assert.equal(tracker.arrival("early-visitor"), true);
  assert.equal(tracker.snapshot(["old-visitor", "early-visitor"]), 0);
});