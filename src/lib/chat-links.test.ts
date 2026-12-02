import assert from "node:assert/strict";
import { test } from "node:test";
import { chatLinks } from "./chat-links";

test("chat URLs are clickable with their original destinations", () => {
  assert.deepEqual(chatLinks("See https://example.com/order?id=42 and www.example.org.").map((link) => link.href), [
    "https://example.com/order?id=42", "http://www.example.org",
  ]);
});

test("unsafe protocols are not chat links", () => {
  assert.equal(chatLinks("javascript:alert(1) data:text/html,hello ftp://example.com").length, 0);
});