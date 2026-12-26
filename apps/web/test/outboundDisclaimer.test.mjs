import assert from "node:assert/strict";
import test from "node:test";
import {
  OUTBOUND_SKIP_STORAGE_KEY,
  isOutboundDisclaimerSkipped,
  localCalendarDay,
  parseOutboundUrl,
  skipOutboundDisclaimerToday,
} from "../src/lib/outboundDisclaimer.ts";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
  };
}

test("skip-today flag matches only the same local calendar day", () => {
  const storage = memoryStorage();
  const today = new Date(2026, 11, 27, 9, 30, 0);
  const laterToday = new Date(2026, 11, 27, 23, 59, 0);
  const tomorrow = new Date(2026, 11, 28, 0, 5, 0);

  assert.equal(localCalendarDay(today), "2026-12-27");
  assert.equal(isOutboundDisclaimerSkipped(storage, today), false);

  skipOutboundDisclaimerToday(storage, today);
  assert.equal(storage.getItem(OUTBOUND_SKIP_STORAGE_KEY), "2026-12-27");
  assert.equal(isOutboundDisclaimerSkipped(storage, laterToday), true);
  assert.equal(isOutboundDisclaimerSkipped(storage, tomorrow), false);
});

test("storage errors fail open without throwing", () => {
  const broken = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("quota");
    },
  };
  assert.equal(isOutboundDisclaimerSkipped(broken), false);
  assert.doesNotThrow(() => skipOutboundDisclaimerToday(broken));
});

test("parseOutboundUrl accepts http/https URLs and rejects unsafe schemes", () => {
  assert.deepEqual(parseOutboundUrl("https://www.hetzner.com/sb/?id=1"), {
    href: "https://www.hetzner.com/sb/?id=1",
    host: "www.hetzner.com",
  });
  assert.deepEqual(parseOutboundUrl("javascript:alert(1)"), { href: "", host: "" });
  assert.deepEqual(parseOutboundUrl("not-a-url"), { href: "", host: "" });
});
