import { Router, Request, Response, NextFunction } from "express";
import { pool } from "../db/pool";

export const pricesRouter = Router();

// Wrapper to forward async errors to Express's error handler
type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<any>;

const asyncHandler = (fn: AsyncHandler) => {
    return (req: Request, res: Response, next: NextFunction) => {
        fn(req, res, next).catch(next);
    };
};

export const AGGREGATED_PRICES_QUERY = `WITH per_day AS (
                 SELECT record_date,
                        ROUND(AVG(min_price), 2) AS min_price,
                        ROUND(AVG(max_price), 2) AS max_price,
                        ROUND(AVG(modal_price), 2) AS modal_price,
                        COUNT(*) AS varieties_reported
                 FROM price_records
                 WHERE crop_id = $1 AND market_id = $2
                 GROUP BY record_date
             )
             SELECT record_date,
                    min_price,
                    max_price,
                    modal_price,
                    varieties_reported
             FROM per_day
             WHERE varieties_reported >= (SELECT MAX(varieties_reported) / 2.0 FROM per_day)
             ORDER BY record_date DESC
             LIMIT $3`;

// Helper: strictly parses positive integers (avoids NaN, floats, negative numbers, non-strings)
function parsePositiveInt(val: unknown): number | null {
    if (typeof val !== "string") return null;
    const num = Number(val);
    if (!Number.isInteger(num) || num <= 0) return null;
    return num;
}


// GET /api/crops?with_data=true — list available crops, optionally filtered to those with data
pricesRouter.get("/availability", asyncHandler(async (req, res) => {
    const result = await pool.query(
        `SELECT 
            crop_id, 
            market_id, 
            COUNT(DISTINCT record_date)::int AS days, 
            MAX(record_date)::text AS latest_date
         FROM price_records
         WHERE variety != 'Legacy average'
         GROUP BY crop_id, market_id
         ORDER BY crop_id, market_id`
    );

    const rows = result.rows.map(r => ({
        crop_id: Number(r.crop_id),
        market_id: Number(r.market_id),
        days: Number(r.days),
        latest_date: r.latest_date,
    }));

    res.json(rows);
}));


pricesRouter.get("/crops", asyncHandler(async (req, res) => {
    const { with_data } = req.query;
    const withData = with_data === "true";

    const query = withData
        ? `SELECT id, name, unit FROM crops
           WHERE EXISTS (SELECT 1 FROM price_records pr WHERE pr.crop_id = crops.id)
           ORDER BY name`
        : `SELECT id, name, unit FROM crops ORDER BY name`;

    const result = await pool.query(query);
    res.json(result.rows);
}));


// GET /api/markets?district=Bengaluru&with_data=true — list markets, optionally filtered
pricesRouter.get("/markets", asyncHandler(async (req, res) => {
    const { district, with_data } = req.query;
    const withData = with_data === "true";
    const districtFilter = typeof district === "string" && district.trim().length > 0 ? district.trim() : null;

    const conditions: string[] = [];
    const params: any[] = [];

    if (withData) {
        conditions.push("EXISTS (SELECT 1 FROM price_records pr WHERE pr.market_id = markets.id)");
    }

    if (districtFilter) {
        params.push(districtFilter);
        conditions.push(`district = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const query = `SELECT id, name, district, state FROM markets ${whereClause} ORDER BY district`;

    const result = await pool.query(query, params);
    res.json(result.rows);
}));


// GET /api/varieties?crop_id=1&market_id=2 — list distinct varieties & grades for a crop and market
pricesRouter.get("/varieties", asyncHandler(async (req, res) => {
    const cropId = parsePositiveInt(req.query.crop_id);
    const marketId = parsePositiveInt(req.query.market_id);

    if (!cropId || !marketId) {
        return res.status(400).json({ error: "crop_id and market_id must be valid positive integers" });
    }

    const result = await pool.query(
        `SELECT DISTINCT variety, grade
         FROM price_records
         WHERE crop_id = $1 AND market_id = $2 AND variety != 'Legacy average'
         ORDER BY variety`,
        [cropId, marketId]
    );

    res.json(result.rows);
}));


// GET /api/prices?crop_id=1&market_id=2&days=30&variety=Local
pricesRouter.get("/prices", asyncHandler(async (req, res) => {
    const cropId = parsePositiveInt(req.query.crop_id);
    const marketId = parsePositiveInt(req.query.market_id);

    if (!cropId || !marketId) {
        return res.status(400).json({ error: "crop_id and market_id must be valid positive integers" });
    }

    let dayLimit = 30;
    if (req.query.days !== undefined) {
        const parsedDays = parsePositiveInt(req.query.days);
        if (!parsedDays || parsedDays > 365) {
            return res.status(400).json({ error: "days must be a positive integer between 1 and 365" });
        }
        dayLimit = parsedDays;
    }

    const variety = typeof req.query.variety === "string" && req.query.variety.trim().length > 0
        ? req.query.variety.trim()
        : null;

    let result;
    if (variety) {
        result = await pool.query(
            `SELECT record_date, min_price, max_price, modal_price, variety, grade
             FROM price_records
             WHERE crop_id = $1 AND market_id = $2 AND variety = $3
             ORDER BY record_date DESC
             LIMIT $4`,
            [cropId, marketId, variety, dayLimit]
        );
    } else {
        result = await pool.query(AGGREGATED_PRICES_QUERY, [cropId, marketId, dayLimit]);
    }

    res.json(result.rows);
}));


// Helper: validates YYYY-MM-DD date format and real calendar date
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
function isValidDate(dateStr: string): boolean {
    if (!DATE_REGEX.test(dateStr)) return false;
    const [y, m, d] = dateStr.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return (
        date.getUTCFullYear() === y &&
        date.getUTCMonth() === m - 1 &&
        date.getUTCDate() === d
    );
}

// GET /api/prices/latest-varieties?crop_id=1&market_id=2&date=2026-10-13
pricesRouter.get("/prices/latest-varieties", asyncHandler(async (req, res) => {
    const cropId = parsePositiveInt(req.query.crop_id);
    const marketId = parsePositiveInt(req.query.market_id);

    if (!cropId || !marketId) {
        return res.status(400).json({ error: "crop_id and market_id must be valid positive integers" });
    }

    let dateParam: string | null = null;
    if (req.query.date !== undefined) {
        if (typeof req.query.date !== "string" || !isValidDate(req.query.date.trim())) {
            return res.status(400).json({ error: "date must be a valid date in YYYY-MM-DD format" });
        }
        dateParam = req.query.date.trim();
    }

    let result;
    if (dateParam) {
        result = await pool.query(
            `SELECT variety, grade, min_price, max_price, modal_price, record_date
             FROM price_records
             WHERE crop_id = $1
               AND market_id = $2
               AND record_date = $3
             ORDER BY modal_price DESC`,
            [cropId, marketId, dateParam]
        );
    } else {
        result = await pool.query(
            `SELECT variety, grade, min_price, max_price, modal_price, record_date
             FROM price_records
             WHERE crop_id = $1
               AND market_id = $2
               AND record_date = (
                   SELECT MAX(record_date)
                   FROM price_records
                   WHERE crop_id = $1 AND market_id = $2
               )
             ORDER BY modal_price DESC`,
            [cropId, marketId]
        );
    }

    res.json(result.rows);
}));


// GET /api/prices/seasonal?crop_id=1&market_id=2
pricesRouter.get("/prices/seasonal", asyncHandler(async (req, res) => {
    const cropId = parsePositiveInt(req.query.crop_id);
    const marketId = parsePositiveInt(req.query.market_id);

    if (!cropId || !marketId) {
        return res.status(400).json({ error: "crop_id and market_id must be valid positive integers" });
    }

    const result = await pool.query(
        `WITH per_day AS (
             SELECT record_date,
                    ROUND(AVG(modal_price), 2) AS modal_price,
                    COUNT(*) AS varieties_reported
             FROM price_records
             WHERE crop_id = $1 AND market_id = $2
             GROUP BY record_date
         )
         SELECT EXTRACT(MONTH FROM record_date) AS month,
                ROUND(AVG(modal_price), 2) AS avg_modal_price,
                COUNT(*) AS data_points
         FROM per_day
         WHERE varieties_reported >= (SELECT MAX(varieties_reported) / 2.0 FROM per_day)
         GROUP BY EXTRACT(MONTH FROM record_date)
         ORDER BY month`,
        [cropId, marketId]
    );

    res.json(result.rows);
}));


// GET /api/weather?market_id=2
pricesRouter.get("/weather", asyncHandler(async (req, res) => {
    const marketId = parsePositiveInt(req.query.market_id);

    if (!marketId) {
        return res.status(400).json({ error: "market_id must be a valid positive integer" });
    }

    // (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date ensures the query matches
    // Indian calendar date, even when Supabase server time is UTC.
    const query = req.query.all === "true"
        ? `SELECT record_date, rain_probability, rain_mm, condition, temp_min, temp_max, fetched_at
           FROM weather_records
           WHERE market_id = $1
           ORDER BY record_date ASC`
        : `SELECT record_date, rain_probability, rain_mm, condition, temp_min, temp_max, fetched_at
           FROM weather_records
           WHERE market_id = $1 AND record_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
           ORDER BY record_date ASC`;

    const result = await pool.query(query, [marketId]);
    res.json(result.rows);
}));

