import express from "express";
import request from "supertest";
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock pg pool so no actual DB queries or connections occur
vi.mock("../../src/db/pool", () => ({
  pool: {
    query: vi.fn(),
    on: vi.fn(),
    end: vi.fn(),
  },
}));

import { pool } from "../../src/db/pool";
import { pricesRouter } from "../../src/routes/prices";

const app = express();
app.use(express.json());
app.use("/api", pricesRouter);

describe("API Parameter Validation (src/routes/prices.ts)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("GET /api/varieties", () => {
    it("returns 400 when crop_id is missing", async () => {
      const res = await request(app).get("/api/varieties?market_id=2");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "crop_id and market_id must be valid positive integers" });
    });

    it("returns 400 when market_id is missing", async () => {
      const res = await request(app).get("/api/varieties?crop_id=1");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "crop_id and market_id must be valid positive integers" });
    });

    it("returns 400 when crop_id is non-numeric string", async () => {
      const res = await request(app).get("/api/varieties?crop_id=abc&market_id=2");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "crop_id and market_id must be valid positive integers" });
    });

    it("returns 400 when crop_id is 0", async () => {
      const res = await request(app).get("/api/varieties?crop_id=0&market_id=2");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "crop_id and market_id must be valid positive integers" });
    });

    it("returns 400 when crop_id is negative", async () => {
      const res = await request(app).get("/api/varieties?crop_id=-1&market_id=2");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "crop_id and market_id must be valid positive integers" });
    });

    it("returns 400 when crop_id is a floating point number", async () => {
      const res = await request(app).get("/api/varieties?crop_id=1.5&market_id=2");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "crop_id and market_id must be valid positive integers" });
    });

    it("returns 200 with variety records when parameters are valid", async () => {
      const mockRows = [{ variety: "Local", grade: "FAQ" }];
      (pool.query as any).mockResolvedValueOnce({ rows: mockRows });

      const res = await request(app).get("/api/varieties?crop_id=1&market_id=2");
      expect(res.status).toBe(200);
      expect(res.body).toEqual(mockRows);
    });
  });

  describe("GET /api/prices", () => {
    it("returns 400 when crop_id or market_id is missing", async () => {
      const res = await request(app).get("/api/prices?crop_id=1");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "crop_id and market_id must be valid positive integers" });
    });

    it("returns 400 when days is 0", async () => {
      const res = await request(app).get("/api/prices?crop_id=1&market_id=2&days=0");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "days must be a positive integer between 1 and 365" });
    });

    it("returns 400 when days is negative", async () => {
      const res = await request(app).get("/api/prices?crop_id=1&market_id=2&days=-10");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "days must be a positive integer between 1 and 365" });
    });

    it("returns 400 when days exceeds 365 (e.g. 366)", async () => {
      const res = await request(app).get("/api/prices?crop_id=1&market_id=2&days=366");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "days must be a positive integer between 1 and 365" });
    });

    it("returns 400 when days is non-numeric", async () => {
      const res = await request(app).get("/api/prices?crop_id=1&market_id=2&days=xyz");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "days must be a positive integer between 1 and 365" });
    });

    it("returns 200 when days is exactly 365 (valid boundary)", async () => {
      (pool.query as any).mockResolvedValueOnce({ rows: [] });
      const res = await request(app).get("/api/prices?crop_id=1&market_id=2&days=365");
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    it("returns 200 with aggregated rows for valid request", async () => {
      const mockRows = [
        {
          record_date: "2026-10-13",
          min_price: "1500.00",
          max_price: "2000.00",
          modal_price: "1800.00",
          varieties_reported: 4,
        },
      ];
      (pool.query as any).mockResolvedValueOnce({ rows: mockRows });

      const res = await request(app).get("/api/prices?crop_id=1&market_id=2");
      expect(res.status).toBe(200);
      expect(res.body).toEqual(mockRows);
    });
  });

  describe("GET /api/prices/latest-varieties", () => {
    it("returns 400 when crop_id or market_id is missing", async () => {
      const res = await request(app).get("/api/prices/latest-varieties?crop_id=1");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "crop_id and market_id must be valid positive integers" });
    });

    it("returns 400 when date is not YYYY-MM-DD format (e.g. slashes)", async () => {
      const res = await request(app).get("/api/prices/latest-varieties?crop_id=1&market_id=2&date=2026/10/13");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "date must be a valid date in YYYY-MM-DD format" });
    });

    it("returns 400 when date is an invalid calendar date (e.g. Feb 30)", async () => {
      const res = await request(app).get("/api/prices/latest-varieties?crop_id=1&market_id=2&date=2026-02-30");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "date must be a valid date in YYYY-MM-DD format" });
    });

    it("returns 200 when valid date is provided", async () => {
      const mockRows = [
        {
          variety: "Local",
          grade: "FAQ",
          min_price: "1500.00",
          max_price: "2000.00",
          modal_price: "1800.00",
          record_date: "2026-10-13",
        },
      ];
      (pool.query as any).mockResolvedValueOnce({ rows: mockRows });

      const res = await request(app).get("/api/prices/latest-varieties?crop_id=1&market_id=2&date=2026-10-13");
      expect(res.status).toBe(200);
      expect(res.body).toEqual(mockRows);
    });
  });

  describe("GET /api/prices/seasonal", () => {
    it("returns 400 when crop_id is missing", async () => {
      const res = await request(app).get("/api/prices/seasonal?market_id=2");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "crop_id and market_id must be valid positive integers" });
    });

    it("returns 400 when market_id is negative", async () => {
      const res = await request(app).get("/api/prices/seasonal?crop_id=1&market_id=-2");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "crop_id and market_id must be valid positive integers" });
    });

    it("returns 200 with seasonal aggregation for valid query", async () => {
      const mockRows = [{ month: 10, avg_modal_price: "1800.00", data_points: "12" }];
      (pool.query as any).mockResolvedValueOnce({ rows: mockRows });

      const res = await request(app).get("/api/prices/seasonal?crop_id=1&market_id=2");
      expect(res.status).toBe(200);
      expect(res.body).toEqual(mockRows);
    });
  });

  describe("GET /api/weather", () => {
    it("returns 400 when market_id is missing", async () => {
      const res = await request(app).get("/api/weather");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "market_id must be a valid positive integer" });
    });

    it("returns 400 when market_id is 0", async () => {
      const res = await request(app).get("/api/weather?market_id=0");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "market_id must be a valid positive integer" });
    });

    it("returns 400 when market_id is non-numeric string", async () => {
      const res = await request(app).get("/api/weather?market_id=bengaluru");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "market_id must be a valid positive integer" });
    });

    it("returns 200 with weather rows for valid market_id", async () => {
      const mockRows = [
        {
          record_date: "2026-10-14",
          rain_probability: 20,
          rain_mm: 1.5,
          condition: "Clouds",
          temp_min: 19.5,
          temp_max: 28.3,
          fetched_at: "2026-10-14T06:00:00Z",
        },
      ];
      (pool.query as any).mockResolvedValueOnce({ rows: mockRows });

      const res = await request(app).get("/api/weather?market_id=2");
      expect(res.status).toBe(200);
      expect(res.body).toEqual(mockRows);
    });
  });
});

