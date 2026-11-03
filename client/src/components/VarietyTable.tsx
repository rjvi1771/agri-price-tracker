import { useEffect, useState } from "react";
import { fetchLatestVarieties } from "../api";
import type { LatestVarietyRecord } from "../api";

interface Props {
    cropId: number;
    marketId: number;
    date?: string | null;
}

export function VarietyTable({ cropId, marketId, date }: Props) {
    const [varieties, setVarieties] = useState<LatestVarietyRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!date) {
            setLoading(true);
            setError(null);
            setVarieties([]);
            return;
        }

        setLoading(true);
        setError(null);
        fetchLatestVarieties(cropId, marketId, date)
            .then(rows => {
                setVarieties(rows);
                setLoading(false);
            })
            .catch(() => {
                setError("Failed to load variety prices");
                setLoading(false);
            });
    }, [cropId, marketId, date]);

    if (loading || !date) return <div className="card loading-card"><p>Loading variety prices...</p></div>;
    if (error) return <div className="card error-card"><p>{error}</p></div>;
    if (varieties.length === 0) return <div className="card"><p className="empty-text">No variety data available for this selection.</p></div>;

    const recordDate = date || (varieties[0] ? varieties[0].record_date : "");

    return (
        <div className="card">
            <div className="card-header">
                <h2>Price by Variety ({recordDate})</h2>
                <span className="last-updated">₹ / quintal</span>
            </div>
            <div className="table-responsive">
                <table className="variety-table">
                    <thead>
                        <tr>
                            <th>Variety</th>
                            <th>Grade</th>
                            <th className="num-col">Modal</th>
                            <th className="num-col">Min</th>
                            <th className="num-col">Max</th>
                        </tr>
                    </thead>
                    <tbody>
                        {varieties.map((item, idx) => (
                            <tr key={`${item.variety}-${item.grade ?? ""}-${idx}`}>
                                <td className="variety-name">{item.variety}</td>
                                <td>{item.grade || "—"}</td>
                                <td className="num-col modal-col">₹{item.modal_price.toLocaleString("en-IN")}</td>
                                <td className="num-col">₹{item.min_price.toLocaleString("en-IN")}</td>
                                <td className="num-col">₹{item.max_price.toLocaleString("en-IN")}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

