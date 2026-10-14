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

export default function LiveChart({ readings }) {
  const data = readings.map((r) => ({
    time: format(new Date(r.timestamp), "HH:mm:ss"),
    Latency: parseFloat(r.latency),
    Download: parseFloat(r.download_speed),
    Upload: parseFloat(r.upload_speed),
  }));

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-40 text-gray-500 text-sm">
        Waiting for readings...
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
        <XAxis
          dataKey="time"
          stroke="#6b7280"
          tick={{ fontSize: 11 }}
        />
        <YAxis stroke="#6b7280" tick={{ fontSize: 11 }} />
        <Tooltip
          contentStyle={{
            backgroundColor: "#111827",
            border: "1px solid #1f2937",
            borderRadius: "12px",
            color: "#fff",
          }}
        />
        <Legend />
        <Line
          type="monotone"
          dataKey="Latency"
          stroke="#f87171"
          strokeWidth={2}
          dot={false}
        />
        <Line
          type="monotone"
          dataKey="Download"
          stroke="#60a5fa"
          strokeWidth={2}
          dot={false}
        />
        <Line
          type="monotone"
          dataKey="Upload"
          stroke="#a78bfa"
          strokeWidth={2}
          dot={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}