import assert from "node:assert/strict";
import test from "node:test";
import { formatRevenueCompact, slugify } from "./types.ts";

test("formatRevenueCompact matches Figma currency formatting", () => {
  assert.equal(formatRevenueCompact(382400000), "$3.82M");
  assert.equal(formatRevenueCompact(172000000), "$1.72M");
  assert.equal(formatRevenueCompact(124000000), "$1.24M");
  assert.equal(formatRevenueCompact(86400000), "$864K");
  assert.equal(formatRevenueCompact(50000), "$500");
});

test("slugify normalizes organization names", () => {
  assert.equal(slugify("Food Manufacturing"), "food-manufacturing");
  assert.equal(slugify("  Hardware & Services! "), "hardware-services");
});
