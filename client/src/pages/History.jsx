import { useState, useEffect } from "react";
import axios from "axios";
import StatusBadge from "../components/StatusBadge";
import { format } from "date-fns";
import { getClientId } from "../lib/clientId";
import { getConnectionTypeLabel } from "../lib/connectionType";

const API_URL = import.meta.env.VITE_API_URL || "/api";

export default function History() {
  const clientId = getClientId();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const response = await axios.get(
          `${API_URL}/history?client_id=${encodeURIComponent(clientId)}`,
        );
        setHistory(response.data);
      } catch {
        console.error("Failed to fetch history");
      } finally {
        setLoading(false);
      }
    };

    fetchHistory();
  }, [clientId]);

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-6 py-10 space-y-6">

        <div>
          <h1 className="text-2xl font-bold text-gray-900">Session History</h1>
          <p className="text-gray-500 text-sm mt-1">
            Last 50 network readings stored in database
          </p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-40 text-gray-400">
            Loading history...
          </div>
        ) : history.length === 0 ? (
          <div className="flex items-center justify-center h-40 text-gray-400">
            No readings yet. Go to Dashboard to start probing!
          </div>
        ) : (
          <div className="space-y-3">
            {history.map((row) => (
              <div
                key={row.id}
                className="bg-white border border-gray-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm"
              >
                <div className="flex flex-col gap-1">
                  <p className="text-gray-900 text-sm font-medium">
                    {format(new Date(row.timestamp), "dd MMM yyyy — HH:mm:ss")}
                  </p>
                  <p className="flex flex-wrap gap-x-3 gap-y-1 text-gray-400 text-xs">
                    <span>📡 {row.latency}ms</span>
                    <span>⬇️ {row.download_speed} Mbps</span>
                    <span>⬆️ {row.upload_speed} Mbps</span>
                    <span>📶 {getConnectionTypeLabel(row.connection_type)}</span>
                  </p>
                  <p className="text-gray-500 text-xs mt-1">
                    🌐 {row.provider || "Provider not recorded"}
                    {row.isp && row.isp !== row.provider ? ` · ${row.isp}` : ""}
                  </p>
                  <p className="text-gray-500 text-xs">
                    📍 {row.location_name || (
                      row.latitude != null && row.longitude != null
                        ? `${Number(row.latitude).toFixed(4)}, ${Number(row.longitude).toFixed(4)}`
                        : "Location not recorded"
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-center">
                    <p className="text-gray-400 text-xs mb-1">ANN</p>
                    <StatusBadge level={row.predicted_level || "Unknown"} />
                  </div>
                  <div className="text-center">
                    <p className="text-gray-400 text-xs mb-1">Rule-based</p>
                    <StatusBadge level={row.congestion_level || "Unknown"} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
