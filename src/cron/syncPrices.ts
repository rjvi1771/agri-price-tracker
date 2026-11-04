import { pool } from "../db/pool";
import { fetchMandiPrices } from "../services/mandiApiClient";

export interface PriceRecordLike {
    min_price: number;
    max_price: number;
    modal_price: number;
}

export function isPlausible(record: PriceRecordLike): boolean {
    return (
        record.min_price > 0 &&
        record.max_price > 0 &&
        record.modal_price > 0 &&
        record.min_price <= record.max_price &&
        record.modal_price >= record.min_price &&
        record.modal_price <= record.max_price &&
        record.max_price <= record.modal_price * 4
    );
}

export async function syncPricesForMarket(cropName: string, district: string, state: string) {
    console.log(`[syncPrices] Fetching ${cropName} prices for ${district}, ${state}...`);

    const cropResult = await pool.query("SELECT id FROM crops WHERE name = $1", [cropName]);
    const marketResult = await pool.query(
        "SELECT id FROM markets WHERE district = $1 AND state = $2",
        [district, state]
    );

    if (cropResult.rows.length === 0 || marketResult.rows.length === 0) {
        throw new Error(
            `Crop "${cropName}" or market "${district}, ${state}" not found. Seed them first (see 001_init.sql).`
        );
    }

    const cropId = cropResult.rows[0].id;
    const marketId = marketResult.rows[0].id;

    const records = await fetchMandiPrices({ state, district, commodity: cropName });

    if (records.length === 0) {
        console.log(`[syncPrices] No records returned for ${cropName} in ${district} today.`);
        return { inserted: 0 };
    }

    let inserted = 0;
    let skipped = 0;
    for (const record of records) {
        // Sanity filter: ignore corrupt numbers and extreme entry typos
        const recordOk = isPlausible(record);
        if (!recordOk) {
            skipped++;
            console.warn(
                `[syncPrices] Skipped outlier/invalid record for ${cropName} in ${district} (${record.arrival_date}): min=${record.min_price}, modal=${record.modal_price}, max=${record.max_price}`
            );
            continue;
        }

        const variety = record.variety || "Unknown";
        const grade = record.grade || null;

        await pool.query(
            `INSERT INTO price_records (crop_id, market_id, record_date, variety, grade, min_price, max_price, modal_price)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (crop_id, market_id, record_date, variety)
       DO UPDATE SET min_price = EXCLUDED.min_price,
                     max_price = EXCLUDED.max_price,
                     modal_price = EXCLUDED.modal_price,
                     grade = EXCLUDED.grade`,
            [cropId, marketId, record.arrival_date, variety, grade, record.min_price, record.max_price, record.modal_price]
        );
        inserted++;
    }

    console.log(
        `[syncPrices] Upserted ${inserted} record(s) for ${cropName} in ${district}${skipped > 0 ? ` (${skipped} outlier/invalid skipped)` : ""}.`
    );
    return { inserted, skipped };
}

export async function syncAllPrices() {
    console.log("[syncPrices] Syncing prices for all registered crops and markets...");
    const crops = await pool.query("SELECT name FROM crops ORDER BY name");
    const markets = await pool.query("SELECT district, state FROM markets ORDER BY district");

    let totalInserted = 0;
    let failures = 0;
    for (const crop of crops.rows) {
        for (const market of markets.rows) {
            try {
                const res = await syncPricesForMarket(crop.name, market.district, market.state);
                totalInserted += res.inserted;
            } catch (err) {
                failures++;
                console.error(`[syncPrices] Failed for ${crop.name} in ${market.district}:`, err);
            }
        }
    }

    console.log(
        `[syncPrices] Finished syncing prices. Total records upserted: ${totalInserted}, Failures: ${failures}`
    );
    return { totalInserted, failures };
}

if (require.main === module) {
    syncAllPrices()
        .then(async ({ failures }) => {
            await pool.end();
            process.exit(failures > 0 ? 1 : 0);
        })
        .catch(async (err) => {
            console.error("[syncPrices] Failed:", err);
            await pool.end();
            process.exit(1);
        });
}

