import { useState, useRef, useEffect } from "react";
import useNetworkProbe from "../hooks/useNetworkProbe";
import CongestionCard from "../components/CongestionCard";
import AdviceCard from "../components/AdviceCard";
import StatusBadge from "../components/StatusBadge";
import LiveChart from "../components/LiveChart";
import StatsCard from "../components/StatsCard";
import { SkeletonCard, SkeletonChart, SkeletonAdvice, SkeletonPrediction } from "../components/Skeleton";
import { getConnectionTypeLabel } from "../lib/connectionType";

const API_URL = import.meta.env.VITE_API_URL || "/api";
const MAX_CHART_READINGS = 2160;
const CHART_HISTORY_MS = 6 * 60 * 60 * 1000;

function keepRecentReadings(readings) {
  const cutoff = Date.now() - CHART_HISTORY_MS;
  return readings
    .filter((reading) => Date.parse(reading.timestamp) >= cutoff)
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
    .slice(-MAX_CHART_READINGS);
}

export default function Dashboard() {
  const {
    currentReading,
    clientId,
    isProbing,
    error,
    probe,
    connectionTypeOverride,
    setConnectionType,
    locationStatus,
    requestLocation,
  } = useNetworkProbe();
  const readingsRef = useRef([]);
  const [chartData, setChartData] = useState([]);
  const prevReadingRef = useRef(null);

  const prevLevelRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/history?client_id=${encodeURIComponent(clientId)}&limit=${MAX_CHART_READINGS}`)
      .then((response) => {
        if (!response.ok) throw new Error("Unable to load recent readings");
        return response.json();
      })
      .then((history) => {
        if (cancelled) return;
        const merged = keepRecentReadings([...history, ...readingsRef.current]);
        readingsRef.current = merged;
        setChartData(merged);
      })
      .catch(() => {
        // Keep the live chart available if history cannot be loaded.
      });

    return () => {
      cancelled = true;
    };
  }, [clientId]);

useEffect(() => {
    if (!currentReading) return;
    if (prevReadingRef.current?.timestamp === currentReading.timestamp) return;
    prevReadingRef.current = currentReading;

    const updated = keepRecentReadings([...readingsRef.current, currentReading]);
    readingsRef.current = updated;

    setChartData(updated);

    // Only notify when congestion CHANGES to High
    const newLevel = currentReading.predicted_level_ann;
    if (newLevel === "High" && prevLevelRef.current !== "High") {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("🚨 NetDoc Alert", {
          body: currentReading.advice,
          icon: "/favicon.ico",
        });
      }
    }
    prevLevelRef.current = newLevel;

  }, [currentReading]);
  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
  }, []);

  const level = currentReading?.predicted_level_ann || "Unknown";

  const levelBg = {
    Low: "from-green-50 to-white",
    Moderate: "from-yellow-50 to-white",
    High: "from-red-50 to-white",
    Unknown: "from-gray-50 to-white",
  };

  return (
    <div className={`min-h-screen bg-gradient-to-b ${levelBg[level]}`}>
      <div className="max-w-5xl mx-auto px-6 py-10 space-y-8">

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Network Dashboard</h1>
            <p className="text-gray-500 text-sm mt-1">
              Live diagnostics updating every 10 seconds
            </p>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge level={level} />
            <button
              onClick={probe}
              disabled={isProbing}
              className="px-4 py-2 rounded-xl bg-green-600 text-white text-sm font-medium hover:bg-green-700 transition-colors disabled:opacity-50"
            >
              {isProbing ? "Probing..." : "Run Test"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label htmlFor="connection-type" className="text-sm text-gray-600">
            Network type
          </label>
          <select
            id="connection-type"
            value={connectionTypeOverride}
            onChange={(event) => setConnectionType(event.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
          >
            <option value="auto">Auto-detect (best effort)</option>
            <option value="mobile">Mobile data</option>
            <option value="wifi">Wi-Fi</option>
            <option value="broadband">Broadband</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white/70 px-3 py-2">
          <p className="text-xs text-gray-600">
            📍 {locationStatus === "requesting"
              ? "Requesting device location…"
              : locationStatus === "available"
              ? currentReading?.location || (currentReading?.latitude || currentReading?.longitude
                ? "GPS captured; nearby landmark unavailable"
                : "Location allowed; waiting for the next reading…")
              : locationStatus === "denied"
              ? "Location is blocked. In your browser’s site settings, set Location to Allow, then retry. On iPhone, check Settings → Privacy & Security → Location Services."
              : locationStatus === "unsupported"
              ? "This browser does not provide GPS location."
              : "Could not get a location fix. Check device location services and retry."}
          </p>
          {(locationStatus === "denied" || locationStatus === "unavailable") && (
            <button
              type="button"
              onClick={requestLocation}
              className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              Retry location
            </button>
          )}
        </div>

        {connectionTypeOverride === "auto" && currentReading?.connection_type === "unknown" && (
          <p className="text-xs text-amber-700">
            Your browser does not report the active network type. Choose Mobile data, Wi-Fi, or Broadband above; Auto-detect will use the browser's network details when available.
          </p>
        )}

        {/* Error */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-red-600 text-sm">
            ⚠️ {error}
          </div>
        )}

        {/* Metrics Cards */}
<div className="grid grid-cols-2 md:grid-cols-5 gap-4">
  {!currentReading ? (
    <>
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
    </>
  ) : (
    <>
      <CongestionCard
        title="Latency"
        value={currentReading?.latency ?? "—"}
        unit="ms"
        icon="📡"
        color={
          currentReading?.latency > 150
            ? "red"
            : currentReading?.latency > 80
            ? "yellow"
            : "green"
        }
      />
      <CongestionCard
        title="Download"
        value={currentReading?.download_speed ?? "—"}
        unit="Mbps"
        icon="⬇️"
        color={
          currentReading?.download_speed < 1
            ? "red"
            : currentReading?.download_speed < 5
            ? "yellow"
            : "blue"
        }
      />
      <CongestionCard
        title="Upload"
        value={currentReading?.upload_speed ?? "—"}
        unit="Mbps"
        icon="⬆️"
        color="purple"
      />
      <CongestionCard
        title="Provider"
        value={currentReading?.provider ?? "—"}
        unit=""
        icon="🌐"
        color="blue"
      />
      <CongestionCard
        title="Connection"
        value={getConnectionTypeLabel(currentReading?.connection_type)}
        unit=""
        icon="📶"
        color="blue"
      />
    </>
  )}
</div>

        {/* ANN vs RF Prediction */}
<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
  {!currentReading ? (
    <>
      <SkeletonPrediction />
      <SkeletonPrediction />
    </>
  ) : (
    <>
      <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm">
        <p className="text-gray-500 text-sm mb-2">🧠 ANN Prediction</p>
        <StatusBadge level={currentReading?.predicted_level_ann || "Unknown"} />
        <p className="text-xs text-gray-400 mt-3">
          Primary model — Artificial Neural Network
        </p>
      </div>
      <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm">
        <p className="text-gray-500 text-sm mb-2">🌲 Random Forest Prediction</p>
        <StatusBadge level={currentReading?.predicted_level_rf || "Unknown"} />
        <p className="text-xs text-gray-400 mt-3">
          Baseline model — Random Forest Classifier
        </p>
      </div>
    </>
  )}
</div>

        {/* Advice Card */}
{!currentReading ? (
  <SkeletonAdvice />
) : (
  <AdviceCard advice={currentReading?.advice} level={level} />
)}

        {/* Stats */}
         <StatsCard />

        {/* Live Chart */}
{chartData.length === 0 ? (
  <SkeletonChart />
) : (
  <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm">
    <p className="text-gray-900 font-semibold mb-4">📈 Live Network Metrics</p>
    <LiveChart readings={chartData} />
  </div>
)}

        {/* Last updated */}
        <p className="text-center text-gray-400 text-xs">
          {currentReading
            ? `Last updated: ${new Date(currentReading.timestamp).toLocaleTimeString()}`
            : "Waiting for first reading..."}
        </p>

      </div>
    </div>
  );
}
