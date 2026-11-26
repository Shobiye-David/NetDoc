import { useState, useEffect } from "react";
import axios from "axios";
import { getClientId } from "../lib/clientId";

const API_URL = import.meta.env.VITE_API_URL || "/api";

export default function StatsCard() {
  const clientId = getClientId();
  const [stats, setStats] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const response = await axios.get(
          `${API_URL}/accuracy?client_id=${encodeURIComponent(clientId)}`,
        );
        setStats(response.data);
      } catch {
        console.error("Failed to fetch stats");
      }
    };

    fetchStats();
    const interval = setInterval(fetchStats, 15000);
    return () => clearInterval(interval);
  }, [clientId]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const response = await axios.get(`${API_URL}/export?client_id=${encodeURIComponent(clientId)}`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "netdoc_history.csv");
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      console.error("Export failed");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <p className="text-gray-900 font-semibold">📊 Session Statistics</p>
        <button
          onClick={handleExport}
          disabled={exporting}
          className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50"
        >
          {exporting ? "Exporting..." : "⬇️ Export CSV"}
        </button>
      </div>

      {!stats ? (
        <p className="text-gray-400 text-sm">Loading stats...</p>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="text-center">
            <p className="text-3xl font-bold text-blue-600">
              {stats.total_readings}
            </p>
            <p className="text-gray-500 text-xs mt-1">Total Readings</p>
          </div>
          <div className="text-center">
            <p className="text-3xl font-bold text-green-600">
              {stats.distribution?.Low || 0}
            </p>
            <p className="text-gray-500 text-xs mt-1">Low Congestion</p>
          </div>
          <div className="text-center">
            <p className="text-3xl font-bold text-yellow-600">
              {stats.distribution?.Moderate || 0}
            </p>
            <p className="text-gray-500 text-xs mt-1">Moderate Congestion</p>
          </div>
          <div className="text-center">
            <p className="text-3xl font-bold text-red-600">
              {stats.distribution?.High || 0}
            </p>
            <p className="text-gray-500 text-xs mt-1">High Congestion</p>
          </div>
        </div>
      )}

      {stats && (
        <div className="mt-4 pt-4 border-t border-gray-100 flex items-center justify-between">
          <p className="text-gray-500 text-sm">
            ANN vs Rule-Based Agreement Rate
          </p>
          <span className={`text-sm font-bold ${
            stats.model_agreement_rate >= 80
              ? "text-green-600"
              : stats.model_agreement_rate >= 60
              ? "text-yellow-600"
              : "text-red-600"
          }`}>
            {stats.model_agreement_rate}%
          </span>
        </div>
      )}
    </div>
  );
}
