import { describe, it, expect, afterAll } from "vitest";
import { Pool } from "pg";
import { AGGREGATED_PRICES_QUERY } from "../../src/routes/prices";

const testDbUrl = process.env.TEST_DATABASE_URL?.trim();
const prodDbUrl = process.env.DATABASE_URL?.trim();

function extractProjectRef(url: string | undefined): string | null {
  if (!url) return null;
  const userMatch = url.match(/postgres\.([a-zA-Z0-9_-]+):/);
  if (userMatch) return userMatch[1];
  const hostMatch = url.match(/@db\.([a-zA-Z0-9_-]+)\.supabase\./);
  if (hostMatch) return hostMatch[1];
  const poolerMatch = url.match(/@([a-zA-Z0-9_-]+)\.pooler\.supabase\./);
  if (poolerMatch) return poolerMatch[1];
  return null;
}

const shouldRun = Boolean(testDbUrl && testDbUrl.length > 0);

describe("Partial-day Filter SQL Logic (Integration)", () => {
  let pool: Pool | null = null;

  it.skipIf(!shouldRun)(
    "verifies partial-day filtering on temporary schema with 4/4, 2/4 and 1/4 varieties",
    async () => {
      // HARD GUARDS: Refuse to run against production database under any circumstances
      if (!testDbUrl) {
        throw new Error("TEST_DATABASE_URL is not defined");
      }

      if (prodDbUrl && testDbUrl === prodDbUrl) {
        throw new Error(
          "FATAL SAFETY VIOLATION: TEST_DATABASE_URL is identical to DATABASE_URL! Refusing to run tests against production database."
        );
      }

      const testRef = extractProjectRef(testDbUrl);
      const prodRef = extractProjectRef(prodDbUrl);
      if (testRef && prodRef && testRef === prodRef) {
        throw new Error(
          `FATAL SAFETY VIOLATION: TEST_DATABASE_URL project ref (${testRef}) matches production project ref (${prodRef})! Refusing to run.`
        );
      }

      pool = new Pool({
        connectionString: testDbUrl,
        ssl: testDbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
      });

      const client = await pool.connect();
      const schemaName = `test_partial_filter_${Date.now()}_${Math.floor(Math.random() * 10000)}`;

      try {
        await client.query(`CREATE SCHEMA ${schemaName};`);
        await client.query(`SET search_path TO ${schemaName}, public;`);

        await client.query(`
          CREATE TABLE price_records (
            id SERIAL PRIMARY KEY,
            crop_id INT NOT NULL,
            market_id INT NOT NULL,
            record_date DATE NOT NULL,
            variety VARCHAR(100) NOT NULL,
            grade VARCHAR(50),
            min_price DECIMAL(10,2),
            max_price DECIMAL(10,2),
            modal_price DECIMAL(10,2)
          );
        `);

        // Seed 3 days of data for crop 1, market 1:
        // Day 1 (2026-10-01): 4 varieties (100% of max -> 4 varieties)
        // Day 2 (2026-10-02): 2 varieties (50% of max -> exactly on boundary 2/4 = 0.5)
        // Day 3 (2026-10-03): 1 variety (25% of max -> below boundary 1/4 < 0.5)
        await client.query(`
          INSERT INTO price_records (crop_id, market_id, record_date, variety, min_price, max_price, modal_price)
          VALUES
            -- 2026-10-01: 4 varieties
            (1, 1, '2026-10-01', 'Variety A', 1000, 2000, 1500),
            (1, 1, '2026-10-01', 'Variety B', 1100, 2100, 1600),
            (1, 1, '2026-10-01', 'Variety C', 1200, 2200, 1700),
            (1, 1, '2026-10-01', 'Variety D', 1300, 2300, 1800),

            -- 2026-10-02: 2 varieties (boundary test)
            (1, 1, '2026-10-02', 'Variety A', 1050, 2050, 1550),
            (1, 1, '2026-10-02', 'Variety B', 1150, 2150, 1650),

            -- 2026-10-03: 1 variety (partial day, should be excluded)
            (1, 1, '2026-10-03', 'Variety A', 1020, 2020, 1520);
        `);

        // Execute the real API query exported from src/routes/prices.ts
        const result = await client.query(AGGREGATED_PRICES_QUERY, [1, 1, 30]);

        // Assertions
        const datesReturned = result.rows.map((r: any) =>
          r.record_date instanceof Date ? r.record_date.toISOString().split("T")[0] : String(r.record_date)
        );

        // Verify that Day 1 (4/4 varieties) is included
        expect(datesReturned).toContain("2026-10-01");

        // Verify boundary case: Day 2 (2/4 = 50% varieties) IS included because varieties_reported >= MAX/2.0
        expect(datesReturned).toContain("2026-10-02");

        // Verify that Day 3 (1/4 = 25% varieties) is excluded
        expect(datesReturned).not.toContain("2026-10-03");

        // Total surviving days must be exactly 2
        expect(datesReturned.length).toBe(2);
      } finally {
        try {
          await client.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE;`);
        } catch (err) {
          console.error("Failed to drop temporary schema:", err);
        }
        client.release();
      }
    }
  );

  afterAll(async () => {
    if (pool) {
      await pool.end();
    }
  });
});
