import { useState, useCallback } from "react";
import { CropMarketSelector } from "./components/CropMarketSelector";
import { PriceCard } from "./components/PriceCard";
import { VarietyTable } from "./components/VarietyTable";
import { PriceTrendChart } from "./components/PriceTrendChart";
import { SeasonalChart } from "./components/SeasonalChart";
import { WeatherStrip } from "./components/WeatherStrip";

interface Selection {
  cropId: number;
  marketId: number;
  variety: string | null;
}

function computeDaysAgo(dateStr: string): number {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3) return 0;
  const recordDate = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffTime = today.getTime() - recordDate.getTime();
  return Math.max(0, Math.floor(diffTime / (1000 * 60 * 60 * 24)));
}

function App() {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [latestDate, setLatestDate] = useState<string | null>(null);

  const handleLatestDate = useCallback((date: string | null) => {
    setLatestDate(date);
  }, []);

  function handleSelect(cropId: number, marketId: number, variety: string | null) {
    setSelection({ cropId, marketId, variety });
    setLatestDate(null);
  }

  const daysAgo = latestDate ? computeDaysAgo(latestDate) : 0;
  const isStale = Boolean(latestDate && daysAgo > 3);

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-badge">Agri Tracker</div>
        <h1>Agri Price Tracker</h1>
        <p className="header-subtitle">Real-time market mandi prices and weather intelligence</p>
      </header>

      <main className="app-main">
        <CropMarketSelector onSelect={handleSelect} />

        {selection && (
          <div className="tracker-content">
            {isStale && latestDate && (
              <div className="stale-banner" role="status">
                Latest price for this crop and market is from {latestDate} ({daysAgo} days ago). The source does not publish every day.
              </div>
            )}
            <PriceCard
              cropId={selection.cropId}
              marketId={selection.marketId}
              variety={selection.variety}
              onLatestDate={handleLatestDate}
            />
            {latestDate && (
              <VarietyTable
                cropId={selection.cropId}
                marketId={selection.marketId}
                date={latestDate}
              />
            )}
            <PriceTrendChart
              cropId={selection.cropId}
              marketId={selection.marketId}
              variety={selection.variety}
            />
            <SeasonalChart
              cropId={selection.cropId}
              marketId={selection.marketId}
            />
            <WeatherStrip
              marketId={selection.marketId}
            />
          </div>
        )}
      </main>

      <footer className="app-footer">
        <p>Source: Agmarknet / data.gov.in, via a community mirror (mandi-api). Prices in INR per quintal. This is a portfolio project, not financial advice.</p>
      </footer>
    </div>
  );
}

export default App;