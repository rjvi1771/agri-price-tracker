import dotenv from "dotenv";
dotenv.config();

function required(key: string): string {
    const value = process.env[key];
    if (!value) {
        throw new Error(`Missing required environment variable: ${key}`);
    }
    return value;
}

function parseOrigins(raw: string | undefined): string[] {
    if (!raw) return [];
    return raw
        .split(",")
        .map(url => url.trim().replace(/\/+$/, ""))
        .filter(url => url.length > 0);
}

export const env = {
    port: Number(process.env.PORT) || 5000,
    databaseUrl: required("DATABASE_URL"),
    openWeatherApiKey: required("OPENWEATHER_API_KEY"),
    enableScheduler: process.env.ENABLE_SCHEDULER ?? "false",
    frontendUrls: parseOrigins(process.env.FRONTEND_URL),
    // no mandi API key needed — it's keyless
};
