export default function StatusBadge({ level }) {
  const config = {
    Low: {
      color: "bg-green-100 text-green-700 border-green-200",
      dot: "bg-green-500",
      label: "Low Congestion",
    },
    Moderate: {
      color: "bg-yellow-100 text-yellow-700 border-yellow-200",
      dot: "bg-yellow-500",
      label: "Moderate Congestion",
    },
    High: {
      color: "bg-red-100 text-red-700 border-red-200",
      dot: "bg-red-500",
      label: "High Congestion",
    },
    Unknown: {
      color: "bg-gray-100 text-gray-600 border-gray-200",
      dot: "bg-gray-400",
      label: "Analyzing...",
    },
  };

  const c = config[level] || config["Unknown"];

  return (
    <span
      className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border text-sm font-medium ${c.color}`}
    >
      <span className={`w-2 h-2 rounded-full animate-pulse ${c.dot}`} />
      {c.label}
    </span>
  );
}