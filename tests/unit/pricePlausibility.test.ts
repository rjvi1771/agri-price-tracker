import { describe, it, expect, vi } from "vitest";

// Ensure DB pool is mocked so importing syncPrices does not attempt connection
vi.mock("../../src/db/pool", () => ({
  pool: {
    query: vi.fn(),
    on: vi.fn(),
    end: vi.fn(),
  },
}));

import { isPlausible } from "../../src/cron/syncPrices";

describe("Price Plausibility Validation (isPlausible)", () => {
  const validBase = {
    min_price: 1000,
    modal_price: 1500,
    max_price: 2000,
  };

  it("passes for a standard plausible record", () => {
    expect(isPlausible(validBase)).toBe(true);
  });

  it("passes when min, modal, and max prices are all equal", () => {
    expect(isPlausible({ min_price: 1500, modal_price: 1500, max_price: 1500 })).toBe(true);
  });

  describe("Rule: min_price > 0", () => {
    it("fails when min_price is 0 (boundary just outside limit)", () => {
      expect(isPlausible({ ...validBase, min_price: 0 })).toBe(false);
    });

    it("fails when min_price is negative", () => {
      expect(isPlausible({ ...validBase, min_price: -100 })).toBe(false);
    });

    it("passes when min_price is positive (boundary just inside limit)", () => {
      expect(isPlausible({ ...validBase, min_price: 1 })).toBe(true);
    });
  });

  describe("Rule: max_price > 0", () => {
    it("fails when max_price is 0", () => {
      expect(isPlausible({ min_price: -10, modal_price: 0, max_price: 0 })).toBe(false);
    });

    it("fails when max_price is negative", () => {
      expect(isPlausible({ min_price: -100, modal_price: -50, max_price: -10 })).toBe(false);
    });
  });

  describe("Rule: modal_price > 0", () => {
    it("fails when modal_price is 0", () => {
      expect(isPlausible({ min_price: 0, modal_price: 0, max_price: 1000 })).toBe(false);
    });

    it("fails when modal_price is negative", () => {
      expect(isPlausible({ min_price: -500, modal_price: -100, max_price: 1000 })).toBe(false);
    });
  });

  describe("Rule: min_price <= max_price", () => {
    it("fails when min_price > max_price (boundary just outside: min = max + 1)", () => {
      expect(isPlausible({ min_price: 2001, modal_price: 2000, max_price: 2000 })).toBe(false);
    });

    it("passes when min_price == max_price (boundary just inside)", () => {
      expect(isPlausible({ min_price: 2000, modal_price: 2000, max_price: 2000 })).toBe(true);
    });
  });

  describe("Rule: modal_price >= min_price", () => {
    it("fails when modal_price < min_price (boundary just outside: modal = min - 1)", () => {
      expect(isPlausible({ min_price: 1000, modal_price: 999, max_price: 2000 })).toBe(false);
    });

    it("passes when modal_price == min_price (boundary just inside)", () => {
      expect(isPlausible({ min_price: 1000, modal_price: 1000, max_price: 2000 })).toBe(true);
    });
  });

  describe("Rule: modal_price <= max_price", () => {
    it("fails when modal_price > max_price (boundary just outside: modal = max + 1)", () => {
      expect(isPlausible({ min_price: 1000, modal_price: 2001, max_price: 2000 })).toBe(false);
    });

    it("passes when modal_price == max_price (boundary just inside)", () => {
      expect(isPlausible({ min_price: 1000, modal_price: 2000, max_price: 2000 })).toBe(true);
    });
  });

  describe("Rule: max_price <= modal_price * 4", () => {
    it("passes when max_price == modal_price * 4 (boundary just inside: 4x)", () => {
      // modal = 1000, max = 4000
      expect(isPlausible({ min_price: 500, modal_price: 1000, max_price: 4000 })).toBe(true);
    });

    it("fails when max_price > modal_price * 4 (boundary just outside: 4x + 1)", () => {
      // modal = 1000, max = 4001
      expect(isPlausible({ min_price: 500, modal_price: 1000, max_price: 4001 })).toBe(false);
    });

    it("fails for extreme outliers where max_price is massively higher than modal", () => {
      expect(isPlausible({ min_price: 1000, modal_price: 1500, max_price: 50000 })).toBe(false);
    });
  });
});

