import Link from "next/link";
import { formatShare } from "@/lib/achievements";
import Blossom from "./Blossom";

type SortField = "rank" | "beetles" | "pokes" | "socialCredit" | "pageViews" | "achievements" | "rarest" | "user";
type SortDirection = "asc" | "desc";
type NumberField = "beetles" | "pokes" | "socialCredit" | "pageViews" | "achievements";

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

interface Column {
  field: SortField;
  label: string;
  // Width in px when the table is at its narrowest (1002px in all). On a
  // wider screen a fixed-layout table shares the spare width between the
  // columns in these same proportions, so no breakpoint widths are needed.
  width: number;
  // Number columns are right-aligned so thousands sit under thousands
  numeric?: boolean;
  skeleton: string;
}

const COLUMNS: Column[] = [
  { field: "rank", label: "Rank", width: 48, skeleton: "w-6" },
  { field: "user", label: "User", width: 164, skeleton: "w-28" },
  { field: "beetles", label: "Beetles", width: 84, numeric: true, skeleton: "w-12" },
  { field: "pokes", label: "Pokes", width: 84, numeric: true, skeleton: "w-12" },
  { field: "socialCredit", label: "Social Credit", width: 144, numeric: true, skeleton: "w-10" },
  { field: "pageViews", label: "Views", width: 88, numeric: true, skeleton: "w-12" },
  { field: "achievements", label: "Achievements", width: 140, numeric: true, skeleton: "w-8" },
  { field: "rarest", label: "Rarest", width: 250, skeleton: "w-40" },
];

const NUMBER_FIELDS: NumberField[] = ["beetles", "pokes", "socialCredit", "pageViews", "achievements"];

const CELL = "h-11 px-3 md:px-4";
// Below lg the table is wider than the screen and scrolls sideways, with the
// rank and user columns pinned so every number stays next to its name.
const PIN_RANK = "max-lg:sticky max-lg:left-0 max-lg:z-10";
const PIN_USER = "max-lg:sticky max-lg:left-[48px] max-lg:z-10 max-lg:shadow-[inset_-1px_0_0_#23262d]";
const pin = (field: SortField) => (field === "rank" ? PIN_RANK : field === "user" ? PIN_USER : "");

const MISSING = <span className="text-[#565d6b]">–</span>;

// The rarer the achievement, the stronger its colour: green when fewer than
// 1 in 1,000 users own it, white under 1%, muted otherwise. The title badge
// is built the way zed.dev builds its small badges: 20px tall, 2px radius,
// 11px text, with the border and fill as faint tints of the text colour.
function rarityTone(share: number) {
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
  // The default order ("rank") is by beetles, so that column is the lit one
  const litField: SortField = sortField === "rank" ? "beetles" : sortField;

  // Pre-compute rank counts for tie detection
  const rankCounts = users.reduce((acc, u) => {
    acc[u.rank] = (acc[u.rank] || 0) + 1;
    return acc;
  }, {} as Record<number, number>);

  const formatRank = (rank: number) => {
    return rankCounts[rank] > 1 ? `T${rank}` : rank.toString();
  };

  // The frame matches the leader cards: 2px corners, one hairline colour, the
  // same darker bottom edge and the same blossom on the corner. The blossom
  // sits outside the scroll box, which would clip it.
  return (
    <div className="relative">
      <Blossom />
      <div className="overflow-x-auto rounded-sm border border-[#2d323b] shadow-[inset_0_-2px_0_0_#23252a]">
      <table className="w-[1002px] min-w-full table-fixed">
        <colgroup>
          {COLUMNS.map((column) => (
            <col key={column.field} style={{ width: column.width }} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-[#2d323b]">
            {COLUMNS.map((column) => {
              const sorted = column.field === sortField;
              return (
                <th
                  key={column.field}
                  aria-sort={sorted ? (sortDirection === "desc" ? "descending" : "ascending") : undefined}
                  className={`table-head h-9 px-3 md:px-4 font-medium ${pin(column.field)}`}
                >
                  {/* The arrow sits on the inner side of a right-aligned
                      label, so the label's edge lines up with its numbers.
                      Its slot is always there, so sorting never shifts the
                      label; an unsorted column shows it faintly on hover. */}
                  <button
                    onClick={() => onSort(column.field)}
                    className={`group/sort flex w-full items-center gap-1 whitespace-nowrap rounded-sm text-[11px] uppercase tracking-[0.08em] outline-none transition-colors hover:text-white focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-soft-blue/50 ${
                      column.numeric ? "flex-row-reverse" : ""
                    } ${sorted ? "text-white" : "text-[#6e7787]"}`}
                  >
                    {column.label}
                    <i
                      aria-hidden="true"
                      className={`fa-regular w-3 text-center text-[11px] ${
                        sorted
                          ? sortDirection === "desc"
                            ? "fa-angle-down"
                            : "fa-angle-up"
                          : "fa-angle-down opacity-0 group-hover/sort:opacity-40"
                      }`}
                    />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-dashed divide-[#272b33]">
          {isLoading && users.length === 0 ? (
            [...Array(12)].map((_, i) => (
              <tr key={i} className="bg-background">
                {COLUMNS.map((column) => (
                  <td key={column.field} className={`${CELL} bg-inherit ${pin(column.field)}`}>
                    <div className={`flex items-center gap-3 ${column.numeric ? "justify-end" : ""}`}>
                      {column.field === "user" && (
                        <div className="h-7 w-7 shrink-0 animate-pulse rounded-sm bg-[#20222a]" />
                      )}
                      <div className={`h-3.5 ${column.skeleton} animate-pulse rounded-sm bg-[#20222a]`} />
                    </div>
                  </td>
                ))}
              </tr>
            ))
          ) : users.length === 0 ? (
            <tr>
              <td colSpan={COLUMNS.length} className="py-12 text-center text-sm text-[#6e7787]">
                {searchQuery
                  ? `No users found matching "${searchQuery}"`
                  : "No users found"}
              </td>
            </tr>
          ) : (
            users.map((user) => (
              <tr
                key={user.username}
                onClick={() => onUserClick(user.username)}
                className="group cursor-pointer bg-background transition-colors duration-100 hover:bg-[#171a22]"
              >
                {/* The top three ranks are set in the display face, the way
                    the leader cards set a name; that face sits high on its
                    line, so it gets 4px of top padding. The blue edge marks
                    the row under the pointer. */}
                <td
                  className={`${CELL} bg-inherit tabular-nums transition-shadow duration-100 group-hover:shadow-[inset_2px_0_0_0_rgba(101,160,253,0.7)] ${
                    user.rank <= 3 ? "font-windsor-bold pt-1 text-[15px] text-white" : "text-sm text-[#8b93a1]"
                  } ${PIN_RANK}`}
                >
                  {formatRank(user.rank)}
                </td>
                <td className={`${CELL} bg-inherit text-sm font-medium ${PIN_USER}`}>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <img
                      src={user.pfpUrl}
                      alt=""
                      className="h-7 w-7 shrink-0 rounded-sm ring-1 ring-white/10"
                      loading="lazy"
                      onError={(e) => {
                        const img = e.target as HTMLImageElement;
                        img.src = "/assets/img/nopfp.png";
                        img.classList.add("bg-main-dark", "p-1");
                      }}
                    />
                    {/* A real link, so a profile opens in a new tab like any
                        other. The row's own click would navigate a second
                        time, so the link's click stops there. */}
                    <Link
                      href={`/${user.username}`}
                      onClick={(e) => e.stopPropagation()}
                      className="min-w-0 truncate rounded-sm text-white outline-none transition-colors duration-100 group-hover:text-soft-blue focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-soft-blue/50"
                    >
                      {user.username}
                    </Link>
                  </div>
                </td>
                {/* Only the column the table is sorted by is white, so it is
                    plain what the order is based on. */}
                {NUMBER_FIELDS.map((field) => {
                  const value = user[field];
                  return (
                    <td
                      key={field}
                      className={`${CELL} text-right text-sm tabular-nums ${
                        field === litField ? "text-white" : "text-[#a3aab6]"
                      }`}
                    >
                      {typeof value === "number" ? value.toLocaleString() : MISSING}
                    </td>
                  );
                })}
                {/* The share comes first, in a fixed-width slot, so the
                    percentages line up down the column like the other numbers.
                    Remilia writes some titles in capitals and some not, so
                    all are set in capitals. The title wraps instead of being
                    cut off: a two-line badge is 34px, which fits inside the
                    44px row, so a long title never makes its row taller. */}
                <td className="h-11 px-3 py-1 text-sm md:px-4">
                  {user.rarest ? (
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-11 shrink-0 text-right tabular-nums ${rarityTone(user.rarest.share).share}`}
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
                    MISSING
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      </div>
    </div>
  );
}
