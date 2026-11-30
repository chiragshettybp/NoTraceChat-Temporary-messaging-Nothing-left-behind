import assert from "node:assert/strict";
import { test } from "node:test";
import { closedChatDestination } from "./visitor-navigation";

test("closed conversations return joiners to the same dashboard's Start Chat page", () => {
  assert.deepEqual(closedChatDestination("ABC234"), {
    to: "/c/$dashboardId",
    params: { dashboardId: "ABC234" },
    replace: true,
  });
});