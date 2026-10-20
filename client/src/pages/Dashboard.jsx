import { useState, useRef, useEffect } from "react";
import useNetworkProbe from "../hooks/useNetworkProbe";
import CongestionCard from "../components/CongestionCard";
import AdviceCard from "../components/AdviceCard";
import StatusBadge from "../components/StatusBadge";
import LiveChart from "../components/LiveChart";
import StatsCard from "../components/StatsCard";
import { SkeletonCard, SkeletonChart, SkeletonAdvice, SkeletonPrediction } from "../components/Skeleton";

export default function Dashboard() {
  const { currentReading, isProbing, error, probe, wsConnected } = useNetworkProbe();
  const readingsRef = useRef([]);
  const [chartData, setChartData] = useState([]);
  const prevReadingRef = useRef(null);

  const prevLevelRef = useRef(null);

useEffect(() => {
    if (!currentReading) return;
    if (prevReadingRef.current?.timestamp === currentReading.timestamp) return;
    prevReadingRef.current = currentReading;

    const updated = [...readingsRef.current, currentReading].slice(-20);
    readingsRef.current = updated;

    setTimeout(() => setChartData([...updated]), 0);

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
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Network Dashboard</h1>
            <p className="text-gray-500 text-sm mt-1 flex items-center gap-2">
               Live diagnostics updating every 10 seconds
             <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${wsConnected ? "bg-green-100 text-green-600" : "bg-gray-100 text-gray-400"}`}>
             <span className={`w-1.5 h-1.5 rounded-full ${wsConnected ? "bg-green-500 animate-pulse" : "bg-gray-400"}`} />
              {wsConnected ? "Live" : "Connecting..."}
             </span>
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
        value={currentReading?.connection_type ?? "—"}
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
