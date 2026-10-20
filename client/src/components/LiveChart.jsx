import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { format } from "date-fns";
import { useEffect, useMemo, useRef, useState } from "react";

export default function LiveChart({ readings }) {
  const [activeMetric, setActiveMetric] = useState("Latency");
  const scrollRef = useRef(null);
  const followLatestRef = useRef(true);
  const data = useMemo(() => {
    const minuteBuckets = new Map();
    readings.forEach((reading) => {
      const timestamp = new Date(reading.timestamp);
      if (Number.isNaN(timestamp.getTime())) return;
      timestamp.setSeconds(0, 0);
      const key = timestamp.getTime();
      const bucket = minuteBuckets.get(key) || {
        timestamp,
        Latency: [],
        Download: [],
        Upload: [],
      };
      [
        ["Latency", reading.latency],
        ["Download", reading.download_speed],
        ["Upload", reading.upload_speed],
      ].forEach(([metric, value]) => {
        const number = Number(value);
        if (Number.isFinite(number)) bucket[metric].push(number);
      });
      minuteBuckets.set(key, bucket);
    });

    return [...minuteBuckets.values()]
      .sort((a, b) => a.timestamp - b.timestamp)
      .map((bucket) => ({
        time: format(bucket.timestamp, "HH:mm"),
        Latency: average(bucket.Latency),
        Download: average(bucket.Download),
        Upload: average(bucket.Upload),
      }));
  }, [readings]);
  const mobileChartWidth = Math.max(560, data.length * 18);

  useEffect(() => {
    const container = scrollRef.current;
    if (container && followLatestRef.current) {
      container.scrollLeft = container.scrollWidth;
    }
  }, [data.length]);

  function handleChartScroll() {
    const container = scrollRef.current;
    if (!container) return;
    followLatestRef.current =
      container.scrollLeft + container.clientWidth >= container.scrollWidth - 24;
  }

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-40 text-gray-500 text-sm">
        Waiting for readings...
      </div>
    );
  }

  const metrics = [
    { name: "Latency", unit: "ms", color: "#f87171" },
    { name: "Download", unit: "Mbps", color: "#60a5fa" },
    { name: "Upload", unit: "Mbps", color: "#a78bfa" },
  ];
  const selectedMetric = metrics.find((metric) => metric.name === activeMetric) || metrics[0];

  return (
    <div>
      <div className="mb-3 flex gap-2 sm:hidden" role="tablist" aria-label="Chart metric">
        {metrics.map((metric) => (
          <button
            key={metric.name}
            type="button"
            role="tab"
            aria-selected={activeMetric === metric.name}
            onClick={() => setActiveMetric(metric.name)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              activeMetric === metric.name
                ? "bg-gray-900 text-white"
                : "bg-gray-100 text-gray-600"
            }`}
          >
            {metric.name}
          </button>
        ))}
      </div>
      <p className="mb-1 text-xs text-gray-500 sm:hidden">
        Swipe horizontally to browse up to 6 hours · newest at right
      </p>
      <div
        ref={scrollRef}
        onScroll={handleChartScroll}
        className="w-full overflow-x-auto overscroll-x-contain touch-pan-x sm:hidden"
      >
        <div className="h-56" style={{ width: `${mobileChartWidth}px` }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis
                dataKey="time"
                stroke="#9ca3af"
                tick={{ fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                minTickGap={28}
                interval="preserveStartEnd"
              />
              <YAxis
                stroke="#9ca3af"
                tick={{ fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                width={42}
                tickCount={4}
                domain={[0, "auto"]}
              />
              <Tooltip
                formatter={(value, name) => [
                  `${value} ${metrics.find((metric) => metric.name === name)?.unit || ""}`.trim(),
                  name,
                ]}
                contentStyle={{
                  backgroundColor: "#111827",
                  border: "none",
                  borderRadius: "10px",
                  color: "#fff",
                  fontSize: "12px",
                }}
              />
              <Line
                type="monotone"
                dataKey={activeMetric}
                stroke={selectedMetric.color}
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="hidden h-[300px] w-full sm:block">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis
              dataKey="time"
              stroke="#9ca3af"
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              minTickGap={28}
              interval="preserveStartEnd"
            />
            <YAxis
              stroke="#9ca3af"
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={42}
              tickCount={4}
              domain={[0, "auto"]}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#111827",
                border: "none",
                borderRadius: "10px",
                color: "#fff",
                fontSize: "12px",
              }}
            />
            <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
            {metrics.map((metric) => (
              <Line
                key={metric.name}
                type="monotone"
                dataKey={metric.name}
                stroke={metric.color}
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function average(values) {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
