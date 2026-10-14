export function SkeletonCard() {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm animate-pulse">
      <div className="flex items-center justify-between mb-3">
        <div className="h-3 bg-gray-200 rounded w-20" />
        <div className="h-6 w-6 bg-gray-200 rounded" />
      </div>
      <div className="h-8 bg-gray-200 rounded w-24" />
    </div>
  );
}

export function SkeletonChart() {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm animate-pulse">
      <div className="h-4 bg-gray-200 rounded w-40 mb-6" />
      <div className="space-y-3">
        <div className="h-4 bg-gray-200 rounded w-full" />
        <div className="h-4 bg-gray-200 rounded w-5/6" />
        <div className="h-4 bg-gray-200 rounded w-4/6" />
        <div className="h-4 bg-gray-200 rounded w-5/6" />
        <div className="h-4 bg-gray-200 rounded w-3/6" />
        <div className="h-4 bg-gray-200 rounded w-4/6" />
        <div className="h-4 bg-gray-200 rounded w-full" />
      </div>
    </div>
  );
}

export function SkeletonAdvice() {
  return (
    <div className="bg-gray-50 border border-gray-200 rounded-2xl p-5 animate-pulse">
      <div className="flex items-start gap-3">
        <div className="h-8 w-8 bg-gray-200 rounded-full" />
        <div className="flex-1 space-y-2">
          <div className="h-3 bg-gray-200 rounded w-32" />
          <div className="h-3 bg-gray-200 rounded w-full" />
          <div className="h-3 bg-gray-200 rounded w-4/5" />
        </div>
      </div>
    </div>
  );
}

export function SkeletonPrediction() {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm animate-pulse">
      <div className="h-3 bg-gray-200 rounded w-32 mb-4" />
      <div className="h-7 bg-gray-200 rounded-full w-40" />
      <div className="h-3 bg-gray-200 rounded w-48 mt-3" />
    </div>
  );
}