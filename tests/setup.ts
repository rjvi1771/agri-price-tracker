import dotenv from "dotenv";

// Load environment variables from .env if present (e.g. TEST_DATABASE_URL)
dotenv.config();

// Ensure dummy values only if missing so src/config/env.ts required() does not throw
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = "postgresql://mock_user:mock_pass@localhost:5432/mock_db";
}

if (!process.env.OPENWEATHER_API_KEY) {
  process.env.OPENWEATHER_API_KEY = "mock_openweather_key";
}

