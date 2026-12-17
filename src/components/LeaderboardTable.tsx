import { formatShare } from "@/lib/achievements";

type SortField = "rank" | "beetles" | "pokes" | "socialCredit" | "pageViews" | "achievements" | "rarest" | "user";
type SortDirection = "asc" | "desc";

interface User {
  rank: number;
  username: string;
  displayName: string;
  pfpUrl: string;
  beetles: number;
  pokes: number;
  socialCredit: number;
  // Missing until the user's profile has been refetched since views were added
  pageViews?: number;
  achievements?: number;
  // The achievement the fewest users own, with that share (0.0007 = 0.07%)
  rarest?: { title: string; share: number };
}

interface LeaderboardTableProps {
  users: User[];
  isLoading: boolean;
  searchQuery: string;
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  onUserClick: (username: string) => void;
}

export default function LeaderboardTable({
  users,
  isLoading,
  searchQuery,
  sortField,
  sortDirection,
  onSort,
  onUserClick,
}: LeaderboardTableProps) {
  // The rarer the achievement, the stronger its colour: green when fewer than
  // 1 in 1,000 users own it, white under 1%, muted otherwise. The title badge
  // is built the way zed.dev builds its small badges: 20px tall, 2px radius,
  // 11px text, with the border and fill as faint tints of the text colour.
  const rarityTone = (share: number) => {
    if (share < 0.001)
      return {
        share: "text-soft-lime-green",
        badge: "border-soft-lime-green/25 bg-soft-lime-green/10 text-soft-lime-green",
      };
    if (share < 0.01)
      return {
        share: "text-white",
        badge: "border-white/15 bg-white/[0.06] text-[#e6e8ec]",
      };
    return { share: "text-[#6e7787]", badge: "border-[#2d323b] text-[#8b93a1]" };
  };

  const getSortIcon = (field: SortField) => {
    if (field !== sortField) return "";
    return sortDirection === "desc"
      ? "fa-regular fa-angle-down text-white"
      : "fa-regular fa-angle-up text-white";
  };

  // Pre-compute rank counts for tie detection
  const rankCounts = users.reduce((acc, u) => {
    acc[u.rank] = (acc[u.rank] || 0) + 1;
    return acc;
  }, {} as Record<number, number>);

  const formatRank = (rank: number) => {
    return rankCounts[rank] > 1 ? `T${rank}` : rank.toString();
  };

  // Phones: the table keeps its full width and scrolls sideways, with the
  // rank and user columns pinned so every number stays next to its name.
  return (
    <div className="overflow-x-auto border border-[#243147] rounded-lg">
      <table className="w-[960px] table-fixed md:w-full">
        <thead>
          <tr className="border-b border-[#20242b] bg-gradient-to-b from-[#22252c] to-[#16171b]">
            <th className="py-3 px-3 md:px-6 text-left text-xs font-medium text-[#6e7787] uppercase tracking-wider w-[48px] md:w-[6%] max-md:sticky max-md:left-0 max-md:z-10 max-md:bg-gradient-to-b max-md:from-[#22252c] max-md:to-[#16171b]">
              <button
                onClick={() => onSort("rank")}
                className="flex items-center gap-1 md:gap-2 text-[#6e7787] hover:text-white transition-colors"
              >
                RANK
                <i className={`${getSortIcon("rank")} text-xs align-middle`} />
              </button>
            </th>
            <th className="py-3 px-3 md:px-6 text-left text-xs font-medium text-[#6e7787] uppercase tracking-wider w-[164px] md:w-[16%] max-md:sticky max-md:left-[48px] max-md:z-10 max-md:shadow-[inset_-1px_0_0_#20242b] max-md:bg-gradient-to-b max-md:from-[#22252c] max-md:to-[#16171b]">
              <button
                onClick={() => onSort("user")}
                className="flex items-center gap-1 md:gap-2 text-[#6e7787] hover:text-white transition-colors"
              >
                USER
                <i className={`${getSortIcon("user")} text-xs align-middle`} />
              </button>
            </th>
            <th className="py-3 px-3 md:px-6 text-left text-xs font-medium text-[#6e7787] uppercase tracking-wider w-[94px] md:w-[10%]">
              <button
                onClick={() => onSort("beetles")}
                className="flex items-center gap-1 md:gap-2 text-[#6e7787] hover:text-white transition-colors"
              >
                BEETLES
                <i
                  className={`${getSortIcon("beetles")} text-xs align-middle`}
                />
              </button>
            </th>
            <th className="py-3 px-3 md:px-6 text-left text-xs font-medium text-[#6e7787] uppercase tracking-wider w-[84px] md:w-[9%]">
              <button
                onClick={() => onSort("pokes")}
                className="flex items-center gap-1 md:gap-2 text-[#6e7787] hover:text-white transition-colors"
              >
                POKES
                <i className={`${getSortIcon("pokes")} text-xs align-middle`} />
              </button>
            </th>
            <th className="py-3 px-3 md:px-6 text-left text-xs font-medium text-[#6e7787] uppercase tracking-wider w-[116px] md:w-[13%]">
              <button
                onClick={() => onSort("socialCredit")}
                className="flex items-center gap-2 whitespace-nowrap text-[#6e7787] hover:text-white transition-colors"
              >
                SOCIAL CREDIT
                <i
                  className={`${getSortIcon("socialCredit")} text-xs align-middle`}
                />
              </button>
            </th>
            <th className="py-3 px-3 md:px-6 text-left text-xs font-medium text-[#6e7787] uppercase tracking-wider w-[84px] md:w-[9%]">
              <button
                onClick={() => onSort("pageViews")}
                className="flex items-center gap-1 md:gap-2 text-[#6e7787] hover:text-white transition-colors"
              >
                VIEWS
                <i
                  className={`${getSortIcon("pageViews")} text-xs align-middle`}
                />
              </button>
            </th>
            <th className="py-3 px-3 md:px-6 text-left text-xs font-medium text-[#6e7787] uppercase tracking-wider w-[124px] md:w-[13%]">
              <button
                onClick={() => onSort("achievements")}
                className="flex items-center gap-1 md:gap-2 text-[#6e7787] hover:text-white transition-colors"
              >
                ACHIEVEMENTS
                <i
                  className={`${getSortIcon("achievements")} text-xs align-middle`}
                />
              </button>
            </th>
            <th className="py-3 px-3 md:px-6 text-left text-xs font-medium text-[#6e7787] uppercase tracking-wider w-[250px] md:w-[24%]">
              <button
                onClick={() => onSort("rarest")}
                className="flex items-center gap-1 md:gap-2 text-[#6e7787] hover:text-white transition-colors"
              >
                RAREST
                <i className={`${getSortIcon("rarest")} text-xs align-middle`} />
              </button>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#20242b]">
          {isLoading && users.length === 0 ? (
            <>
              {[...Array(10)].map((_, i) => (
                <tr key={i} className="bg-[#171924]">
                  <td className="py-3 px-3 md:px-6 max-md:sticky max-md:left-0 max-md:z-10 max-md:bg-inherit">
                    <div className="h-5 w-8 bg-[#20222a] rounded animate-pulse"></div>
                  </td>
                  <td className="py-3 px-3 md:px-6 max-md:sticky max-md:left-[48px] max-md:z-10 max-md:shadow-[inset_-1px_0_0_#20242b] max-md:bg-inherit">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-[#20222a] rounded-md animate-pulse"></div>
                      <div className="h-5 w-24 bg-[#20222a] rounded animate-pulse"></div>
                    </div>
                  </td>
                  <td className="py-3 px-3 md:px-6">
                    <div className="h-5 w-12 bg-[#20222a] rounded animate-pulse"></div>
                  </td>
                  <td className="py-3 px-3 md:px-6">
                    <div className="h-5 w-14 bg-[#20222a] rounded animate-pulse"></div>
                  </td>
                  <td className="py-3 px-3 md:px-6">
                    <div className="h-5 w-16 bg-[#20222a] rounded animate-pulse"></div>
                  </td>
                  <td className="py-3 px-3 md:px-6">
                    <div className="h-5 w-14 bg-[#20222a] rounded animate-pulse"></div>
                  </td>
                  <td className="py-3 px-3 md:px-6">
                    <div className="h-5 w-10 bg-[#20222a] rounded animate-pulse"></div>
                  </td>
                  <td className="py-3 px-3 md:px-6">
                    <div className="h-5 w-40 bg-[#20222a] rounded animate-pulse"></div>
                  </td>
                </tr>
              ))}
            </>
          ) : users.length === 0 ? (
            <tr>
              <td colSpan={8} className="py-12 text-center text-[#6e7787]">
                {searchQuery
                  ? `No users found matching "${searchQuery}"`
                  : "No users found"}
              </td>
            </tr>
          ) : (
            users.map((user, index) => (
              <tr
                key={user.username}
                onClick={() => onUserClick(user.username)}
                className="bg-background hover:bg-[#171a22] transition-colors duration-100 cursor-pointer"
              >
                <td className="py-3 px-3 md:px-6 max-md:sticky max-md:left-0 max-md:z-10 max-md:bg-inherit text-sm font-medium text-white">
                  {formatRank(user.rank)}
                </td>
                <td className="py-3 px-3 md:px-6 max-md:sticky max-md:left-[48px] max-md:z-10 max-md:shadow-[inset_-1px_0_0_#20242b] max-md:bg-inherit text-sm font-medium text-white">
                  <div className="flex min-w-0 items-center gap-2 md:gap-3">
                    <img
                      src={user.pfpUrl}
                      alt={user.displayName}
                      className="w-7 h-7 md:w-8 md:h-8 shrink-0 rounded-md"
                      loading="lazy"
                      onError={(e) => {
                        const img = e.target as HTMLImageElement;
                        img.src = "/assets/img/nopfp.png";
                        img.classList.add("bg-main-dark", "p-1");
                      }}
                    />
                    <span className="truncate">{user.username}</span>
                  </div>
                </td>
                <td className="py-3 px-3 md:px-6 text-sm text-white">
                  {user.beetles.toLocaleString()}
                </td>
                <td className="py-3 px-3 md:px-6 text-sm text-white">
                  {typeof user.pokes === "number"
                    ? user.pokes.toLocaleString()
                    : user.pokes}
                </td>
                <td className="py-3 px-3 md:px-6 text-sm text-white">
                  {typeof user.socialCredit === "number"
                    ? user.socialCredit.toLocaleString()
                    : user.socialCredit}
                </td>
                <td className="py-3 px-3 md:px-6 text-sm text-white">
                  {user.pageViews === undefined ? (
                    <span className="text-[#6e7787]">–</span>
                  ) : (
                    user.pageViews.toLocaleString()
                  )}
                </td>
                <td className="py-3 px-3 md:px-6 text-sm text-white">
                  {user.achievements === undefined ? (
                    <span className="text-[#6e7787]">–</span>
                  ) : (
                    user.achievements.toLocaleString()
                  )}
                </td>
                {/* The share comes first, in a fixed-width slot, so the
                    percentages line up down the column like the other numbers.
                    Remilia writes some titles in capitals and some not, so
                    all are set in capitals. The title wraps instead of being
                    cut off: a two-line badge is 34px, which fits inside the
                    row height the avatar column already sets, so a long
                    title never makes its row taller. */}
                <td className="py-2 px-3 md:px-6 text-sm">
                  {user.rarest ? (
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-11 shrink-0 tabular-nums ${rarityTone(user.rarest.share).share}`}
                      >
                        {formatShare(user.rarest.share)}
                      </span>
                      <span
                        className={`inline-flex min-h-5 min-w-0 items-center rounded-sm border px-1.5 py-[3px] text-[11px] font-medium uppercase leading-[13px] tracking-[0.04em] [overflow-wrap:anywhere] [text-wrap:balance] ${rarityTone(user.rarest.share).badge}`}
                      >
                        {user.rarest.title}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[#6e7787]">–</span>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
