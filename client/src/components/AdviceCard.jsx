export default function AdviceCard({ advice, level }) {
  const icons = {
    Low: "✅",
    Moderate: "⚠️",
    High: "🚨",
    Unknown: "🔍",
  };

  const borders = {
    Low: "border-green-200 bg-green-50",
    Moderate: "border-yellow-200 bg-yellow-50",
    High: "border-red-200 bg-red-50",
    Unknown: "border-gray-200 bg-gray-50",
  };

  const textColors = {
    Low: "text-green-800",
    Moderate: "text-yellow-800",
    High: "text-red-800",
    Unknown: "text-gray-800",
  };

  return (
    <div className={`rounded-2xl border p-5 ${borders[level] || borders["Unknown"]}`}>
      <div className="flex items-start gap-3">
        <span className="text-2xl">{icons[level] || "🔍"}</span>
        <div>
          <p className={`text-sm font-semibold mb-1 ${textColors[level]}`}>
            NetDoc Diagnosis
          </p>
          <p className={`text-sm leading-relaxed ${textColors[level]}`}>
            {advice || "Analyzing your network conditions..."}
          </p>
        </div>
      </div>
    </div>
  );
}