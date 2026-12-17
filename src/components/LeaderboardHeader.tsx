interface LeaderboardHeaderProps {
  searchQuery: string;
  searchResultCount: number;
  totalUsers: number;
  totalPokes: number;
  activeUsers: number;
  lastUpdated: string | null;
  firstResult?: {
    pfpUrl: string;
    displayName: string;
  } | null;
  onClearSearch: () => void;
}

const formatRelativeTime = (timestamp: string) => {
  const now = new Date();
  const then = new Date(timestamp);
  const diffInMs = now.getTime() - then.getTime();
  const diffInMinutes = Math.floor(diffInMs / 60000);
  const diffInHours = Math.floor(diffInMinutes / 60);
  const diffInDays = Math.floor(diffInHours / 24);

  if (diffInMinutes < 1) return "just now";
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  if (diffInHours < 24) return `${diffInHours}h ago`;
  if (diffInDays < 7) return `${diffInDays}d ago`;

  return then.toLocaleDateString();
};

// The site-wide totals as one line of text, each number brighter than its
// label, with a hairline between items.
function Totals({ items }: { items: Array<[number, string]> }) {
  return (
    <div className="flex items-center text-[13px] leading-5 text-[#6e7787]">
      {items.map(([value, label], index) => (
        <span
          key={label}
          className={index > 0 ? "ml-3 border-l border-[#2d323b] pl-3" : undefined}
        >
          <span className="font-medium tabular-nums text-[#dddfe4]">{value.toLocaleString()}</span>{" "}
          {label}
        </span>
      ))}
    </div>
  );
}

export default function LeaderboardHeader({
  searchQuery,
  searchResultCount,
  totalUsers,
  totalPokes,
  activeUsers,
  lastUpdated,
  firstResult,
  onClearSearch,
}: LeaderboardHeaderProps) {
  const totals: Array<[number, string]> = [
    [totalUsers, "users"],
    [totalPokes, "pokes"],
    [activeUsers, "active"],
  ];

  return (
    <div className="mb-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        {searchQuery ? (
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-[#1a1c21] border border-[#2d2f36] rounded-md px-3 py-1">
              {firstResult && (
                <img
                  src={firstResult.pfpUrl}
                  alt={firstResult.displayName}
                  className="w-5 h-5 rounded-sm"
                  onError={(e) => {
                    const img = e.target as HTMLImageElement;
                    img.src = "/assets/img/nopfp.png";
                  }}
                />
              )}
              <span className="text-sm text-white font-medium">
                {searchQuery}
              </span>
              <span className="text-xs text-[#6e7787] ml-1">
                ({searchResultCount})
              </span>
            </div>
            <button
              onClick={onClearSearch}
              className="px-3 py-1 text-sm rounded-md transition-none bg-[#1d1f23] text-white border border-divider border-b-[#282a2f] border-b-2"
            >
              Clear
            </button>
          </div>
        ) : (
          <>
            <Totals items={totals} />

            {lastUpdated && (
              <div className="text-xs text-[#6e7787]">
                Updated {formatRelativeTime(lastUpdated)}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
