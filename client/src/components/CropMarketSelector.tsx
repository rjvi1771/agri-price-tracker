import { useEffect, useState } from "react";
import { fetchAvailability, fetchCrops, fetchMarkets, fetchVarieties } from "../api";
import type { AvailabilityRecord, Crop, Market, VarietyRecord } from "../api";

interface Props {
    onSelect: (cropId: number, marketId: number, variety: string | null) => void;
}

export function CropMarketSelector({ onSelect }: Props) {
    const [crops, setCrops] = useState<Crop[]>([]);
    const [markets, setMarkets] = useState<Market[]>([]);
    const [availability, setAvailability] = useState<AvailabilityRecord[]>([]);
    const [varieties, setVarieties] = useState<VarietyRecord[]>([]);
    const [selectedCrop, setSelectedCrop] = useState<number | null>(null);
    const [selectedMarket, setSelectedMarket] = useState<number | null>(null);
    const [selectedVariety, setSelectedVariety] = useState<string>("");
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        Promise.all([fetchCrops(), fetchMarkets(), fetchAvailability()])
            .then(([cropData, marketData, availData]) => {
                setCrops(cropData);
                setMarkets(marketData);
                setAvailability(availData);

                if (availData.length > 0) {
                    const sorted = [...availData].sort((a, b) => {
                        if (b.days !== a.days) return b.days - a.days;
                        return b.latest_date.localeCompare(a.latest_date);
                    });
                    const best = sorted[0];
                    setSelectedCrop(best.crop_id);
                    setSelectedMarket(best.market_id);
                    setSelectedVariety("");
                    onSelect(best.crop_id, best.market_id, null);
                }
            })
            .catch(() => setError("Failed to load crops and markets"));
    }, []);

    useEffect(() => {
        if (selectedCrop && selectedMarket) {
            fetchVarieties(selectedCrop, selectedMarket)
                .then(data => setVarieties(data))
                .catch(() => setVarieties([]));
        } else {
            setVarieties([]);
        }
    }, [selectedCrop, selectedMarket]);

    function handleCropChange(e: React.ChangeEvent<HTMLSelectElement>) {
        const newCropId = Number(e.target.value);
        setSelectedCrop(newCropId);
        setSelectedVariety("");

        const cropAvail = availability.filter(a => a.crop_id === newCropId);
        const hasCurrentMarket = selectedMarket !== null && cropAvail.some(a => a.market_id === selectedMarket);

        let targetMarketId = selectedMarket;
        if (!hasCurrentMarket) {
            const sorted = [...cropAvail].sort((a, b) => {
                if (b.days !== a.days) return b.days - a.days;
                return b.latest_date.localeCompare(a.latest_date);
            });
            targetMarketId = sorted.length > 0 ? sorted[0].market_id : null;
        }

        setSelectedMarket(targetMarketId);
        if (targetMarketId !== null) {
            onSelect(newCropId, targetMarketId, null);
        }
    }

    function handleMarketChange(e: React.ChangeEvent<HTMLSelectElement>) {
        const newMarketId = Number(e.target.value);
        setSelectedMarket(newMarketId);
        setSelectedVariety("");
        if (selectedCrop !== null) {
            onSelect(selectedCrop, newMarketId, null);
        }
    }

    function handleVarietyChange(e: React.ChangeEvent<HTMLSelectElement>) {
        const val = e.target.value;
        setSelectedVariety(val);
        if (selectedCrop !== null && selectedMarket !== null) {
            onSelect(selectedCrop, selectedMarket, val ? val : null);
        }
    }

    if (error) return <div className="card error-card"><p>{error}</p></div>;

    const availableCropIds = new Set(availability.map(a => a.crop_id));
    const filteredCrops = crops.filter(c => availableCropIds.has(c.id));

    const availableMarketIds = new Set(
        selectedCrop !== null
            ? availability.filter(a => a.crop_id === selectedCrop).map(a => a.market_id)
            : []
    );
    const filteredMarkets = markets.filter(m => availableMarketIds.has(m.id));

    return (
        <div className="card selector-card">
            <div className="form-group">
                <label htmlFor="crop-select">Crop</label>
                <select id="crop-select" value={selectedCrop ?? ""} onChange={handleCropChange}>
                    <option value="" disabled>Select crop</option>
                    {filteredCrops.map(c => (
                        <option key={c.id} value={c.id}>{c.name} ({c.unit})</option>
                    ))}
                </select>
            </div>

            <div className="form-group">
                <label htmlFor="market-select">Market</label>
                <select
                    id="market-select"
                    value={selectedMarket ?? ""}
                    onChange={handleMarketChange}
                    disabled={!selectedCrop}
                >
                    <option value="" disabled>Select market</option>
                    {filteredMarkets.map(m => (
                        <option key={m.id} value={m.id}>{m.name}, {m.district}</option>
                    ))}
                </select>
            </div>

            <div className="form-group">
                <label htmlFor="variety-select">Variety</label>
                <select
                    id="variety-select"
                    value={selectedVariety}
                    onChange={handleVarietyChange}
                    disabled={!selectedCrop || !selectedMarket}
                >
                    <option value="">All varieties (average)</option>
                    {varieties.map(v => (
                        <option key={v.variety} value={v.variety}>
                            {v.variety}{v.grade ? ` (${v.grade})` : ""}
                        </option>
                    ))}
                </select>
            </div>
        </div>
    );
}
