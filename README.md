# Agri Price Tracker

Mandi (wholesale market) prices and weather forecasts for Karnataka, in one place. Pick a crop and a market to see the latest price, a per-variety breakdown, a 30-day trend, seasonal patterns, and the local weather forecast.

**Live demo:** https://agri-price-tracker-three.vercel.app
**API:** https://agri-price-tracker-ohum.onrender.com/health

> The API runs on Render's free tier and sleeps when idle. The first request after a quiet period can take 30–60 seconds.

![Screenshot](docs/screenshot.png)


## What it does

- Latest modal / min / max price per crop and market, in INR per quintal
- Per-variety price table (for example, the four banana varieties traded in Bengaluru)
- 30-day price trend and a monthly seasonal chart
- 5-day weather forecast per market, including rain probability and expected rainfall in mm
- An explicit stale-data banner when the newest price is more than 3 days old (see [Data caveats](#data-caveats))

**Coverage:** Onion, Banana, Cauliflower, Carrot, Tomato and Potato. Bengaluru has the fullest data. Mandya is included but sparse.

## Architecture

```mermaid
flowchart LR
    subgraph Sources
        M["mandi-api (community mirror of Agmarknet / data.gov.in)"]
        W["OpenWeatherMap 5-day forecast"]
    end
    subgraph Scheduler["GitHub Actions (cron)"]
        SP["sync:prices (daily)"]
        SW["sync:weather (every 6 h)"]
    end
    DB[("PostgreSQL on Supabase")]
    API["Express + TypeScript API (Render)"]
    UI["React + Vite + Recharts (Vercel)"]

    M --> SP --> DB
    W --> SW --> DB
    DB --> API --> UI
```

The app never calls the upstream APIs while serving a request. Scheduled jobs pull data into my own database, and the API only reads from it.

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React, Vite, TypeScript, Recharts |
| Backend | Node.js, Express 4, TypeScript (CommonJS build to `dist/`) |
| Database | PostgreSQL on Supabase, raw `pg` queries (no ORM) |
| Scheduling | GitHub Actions cron workflows |
| Hosting | Vercel (frontend), Render (API), Supabase (DB) |

## Design Decisions and What I Learned

1. **Sync data into my own database instead of calling the external API directly.**  
   The mandi API can be slow, temporarily unavailable, and rate-limited. I use scheduled jobs to fetch data and store it in PostgreSQL. This makes the application faster, allows me to maintain historical records, and keeps the website available even when the external API is down.

2. **Store prices separately for each variety and calculate averages when needed.**  
   Initially, I stored the average price of all varieties under a single crop, market, and date combination. This caused records to overwrite each other and produced incorrect price trends. I changed the database structure to store each variety separately and calculate averages when retrieving the data.

3. **Exclude incomplete days from price trends.**  
   Sometimes, only a few varieties have price records for a particular day. Including these incomplete days can make the average misleading. I exclude days where fewer than half of the usual varieties have reported prices.

4. **Use database upserts to prevent duplicate records.**  
   I use PostgreSQL's `INSERT ... ON CONFLICT DO UPDATE` operation during syncing. This allows the same job to run multiple times without creating duplicate records and updates existing prices when new data arrives.

5. **Use GitHub Actions for scheduled jobs instead of depending on the server.**  
   Render's free instance can go to sleep when inactive, so an in-process scheduler may not run reliably. I use GitHub Actions to execute price and weather sync jobs on a schedule. The in-process scheduler remains available but is disabled by default.

6. **Handle time zones carefully.**  
   Weather forecast data comes in UTC, but the application displays information based on Indian Standard Time (IST). I convert forecast dates to IST when grouping them by day. I also use `TIMESTAMPTZ` for timestamps and configure PostgreSQL's date parser to prevent date-only values from shifting because of timezone conversion.

7. **Validate incoming data before storing it.**  
   External APIs can sometimes return incorrect or unusual price values. I added validation checks to skip unrealistic records. The API client also retries requests once when network errors or server-side errors occur, but does not retry client-side errors.

8. **Show users when data is outdated.**  
   Instead of displaying old prices as if they were current, the application shows a warning when the latest available data is more than three days old. This helps users understand the freshness of the information.

## Tests

Run the suite with `npm test` (Vitest). It has 53 unit tests and 1 integration test:

| Area | What is checked |
|---|---|
| Price plausibility | Every rule in `isPlausible` has a passing and a failing case, including the exact 4x limit between maximum and modal price |
| IST day grouping | UTC timestamps map to the right Indian date, including the 18:29 / 18:30 UTC midnight boundary, month ends, a leap year and year end |
| API validation | Missing, non-numeric, zero, negative and out-of-range parameters return `400` with the documented error body, and valid requests return `200` |
| Partial-day filter | The real SQL query runs against a temporary schema and keeps a day with 2 of 4 varieties (the boundary) but drops a day with 1 of 4 |

The unit tests need no database and make no network calls: the `pg` pool is mocked.

The integration test runs only when `TEST_DATABASE_URL` points to a separate, throwaway Postgres database. It creates a temporary schema, drops it afterwards, and refuses to run if the URL matches the production `DATABASE_URL`. Without that variable it is skipped, not failed.

**Not covered yet:** the seasonal endpoint has its own copy of the partial-day filter, which has no test.

## Working with AI tools

I used AI coding assistants for parts of this project, and treated their output as unreviewed code. Two things I verified on the way:

- A "TypeScript check passed" report turned out to mean nothing: the root `tsconfig.json` was a Vite leftover that compiled no backend files. The fix was a real backend `tsconfig.json` and a check that `dist/server.js` actually exists after a clean build.
- While adding tests, an assistant also modified a file I had not asked it to touch and silently removed the retry logic from the upstream fetch. I caught it in `git diff` before committing and reverted it.

Since then, I read the diff of every change, confirm that new helpers are actually called by production code, and rerun the build and tests before pushing.

## Data caveats

- **Source:** prices are from Agmarknet / data.gov.in (Government of India), accessed through a community-run mirror, [mandi-api](https://mandi-api.onrender.com). I use the mirror because `api.data.gov.in` was unreachable from both my machine and GitHub's runners.
- **Freshness:** as of November 2026, the mirror's feed has stalled, and the newest prices in the database are from mid-October. It also had an outage between 24 Sep and 13 Oct, so there is a gap in the history. The stale-data banner exists for exactly this reason.
- **History is short.** Collection started in August 2026, so the seasonal chart covers only a few months and is labelled as limited.
- **The mirror returns at most the 200 newest records per request,** so syncs must run often enough not to miss days.
- **Aggregates are indicative.** "Average of N varieties" is a simple, unweighted average of modal prices, because arrival volumes aren't available.
- This is a portfolio project, not financial or trading advice.

## API

## API

| Endpoint | Purpose |
|---|---|
| `GET /health` | Liveness check |
| `GET /api/crops?with_data=true` | Crops, optionally filtered to those with available data |
| `GET /api/markets?district=Bengaluru&with_data=true` | Markets, optionally filtered by district and data availability |
| `GET /api/availability` | Available crop and market pairs, number of days, and latest date |
| `GET /api/varieties?crop_id=1&market_id=2` | Varieties for a crop and market |
| `GET /api/prices?crop_id=1&market_id=2&days=30&variety=Local` | Daily price series, optionally filtered by variety and number of days |
| `GET /api/prices/latest-varieties?crop_id=1&market_id=2&date=2026-10-13` | Per-variety prices for a specific date, or the latest available date |
| `GET /api/prices/seasonal?crop_id=1&market_id=2` | Monthly average prices |
| `GET /api/weather?market_id=2&all=true` | Weather forecast for a market; `all=true` includes all stored weather records instead of only upcoming records |

## Run it locally

You need Node.js, a PostgreSQL database (a free Supabase project works), and an [OpenWeatherMap](https://openweathermap.org/api) API key.

```bash
# backend (repo root)
npm install
cp .env.example .env        # then fill in DATABASE_URL and OPENWEATHER_API_KEY
# run the SQL files in src/db/migrations/ in order against your database
npm run dev                 # http://localhost:5000

# load data
npm run sync:prices
npm run sync:weather

# frontend
cd client
npm install
echo VITE_API_URL=http://localhost:5000 > .env
npm run dev                 # http://localhost:5173
```

Environment variables (backend): `DATABASE_URL`, `OPENWEATHER_API_KEY`, optional `FRONTEND_URL` (comma-separated allowed CORS origins), optional `ENABLE_SCHEDULER` (default `false`).

## Deployment

- **Frontend:** Vercel, root directory `client`, env var `VITE_API_URL` pointing at the API.
- **API:** Render web service. Build: `npm ci --include=dev && npm run build`. Start: `npm start`. Health check: `/health`.
- **Database:** Supabase (use the session pooler connection string, which works over IPv4).
- **Sync jobs:** `.github/workflows/sync-prices.yml` (daily, 01:30 UTC) and `sync-weather.yml` (every 6 hours), with `DATABASE_URL` and `OPENWEATHER_API_KEY` stored as repository secrets.
- **CORS** is restricted to the deployed frontend through `FRONTEND_URL`.

## Roadmap

Tracked in [GitHub Issues](../../issues):

- A fresher price source (the biggest limitation today)
- More markets (Hubballi, Davangere and others), matched by market name rather than district
- Crop and market comparison, and top movers
- Hourly weather detail and a 12-month seasonal view
- Retry on HTTP 429 and per-crop fetching to reduce upstream calls

## Credits

- Price data: Agmarknet / data.gov.in, Government of India, via the community mirror mandi-api
- Weather data: [OpenWeatherMap](https://openweathermap.org)

## License

MIT