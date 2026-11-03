import { useEffect, useState } from "react";
import { fetchPrices } from "../api";
import type { PriceRecord } from "../api";

interface Props {
    cropId: number;
    marketId: number;
    variety?: string | null;
    onLatestDate?: (date: string | null) => void;
}

export function PriceCard({ cropId, marketId, variety, onLatestDate }: Props) {
    const [latest, setLatest] = useState<PriceRecord | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        setLoading(true);
        setError(null);
        fetchPrices(cropId, marketId, 1, variety ?? undefined)
            .then(rows => {
                const rec = rows[0] ?? null;
                setLatest(rec);
                onLatestDate?.(rec?.record_date ?? null);
                setLoading(false);
            })
            .catch(() => {
                setError("Failed to load price data");
                onLatestDate?.(null);
                setLoading(false);
            });
    }, [cropId, marketId, variety, onLatestDate]);

    if (loading) return <div className="card loading-card"><p>Loading prices...</p></div>;
    if (error) return <div className="card error-card"><p>{error}</p></div>;
    if (!latest) return <div className="card"><p>No price data available for this crop and market.</p></div>;

    const badgeText = variety
        ? `Variety: ${variety}`
        : latest.varieties_reported !== undefined
            ? `Average of ${latest.varieties_reported} varieties`
            : "Average of all varieties";

    return (
        <div className="card price-card">
            <div className="card-header">
                <h2>Latest Price</h2>
                <span className="last-updated">Data as of {latest.record_date}</span>
            </div>
            <span className="variety-badge">{badgeText}</span>
            <div className="price-highlight">
                <span className="price-main">₹{Math.round(latest.modal_price).toLocaleString("en-IN")}</span>
                <span className="price-unit">/ quintal</span>
            </div>
            <div className="price-range">
                <span>Min: ₹{Math.round(latest.min_price).toLocaleString("en-IN")}</span>
                <span className="separator">•</span>
                <span>Max: ₹{Math.round(latest.max_price).toLocaleString("en-IN")}</span>
            </div>
        </div>
    );
}