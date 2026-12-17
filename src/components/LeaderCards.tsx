import Link from "next/link";
import type { ReactNode } from "react";
import type { Leader, LeaderStat } from "@/lib/leaders";
import SocialCreditIcon from "./SocialCreditIcon";

interface LeaderCardsProps {
  leaders: Leader[];
  isLoading?: boolean;
}

type CardStat = Exclude<LeaderStat, "achievements">;

const STAT_LABELS: Record<CardStat, { label: string; icon: ReactNode }> = {
  beetles: {
    label: "Most Beetles",
    icon: <i className="fa-regular fa-bug text-soft-blue" aria-hidden="true" />,
  },
  pokes: {
    label: "Most Pokes",
    icon: <i className="fa-regular fa-hand-point-up text-soft-blue" aria-hidden="true" />,
  },
  socialCredit: {
    label: "Most Credit",
    icon: <SocialCreditIcon className="w-3.5 h-3.5" />,
  },
  pageViews: {
    label: "Most Views",
    icon: <i className="fa-regular fa-eye text-soft-blue" aria-hidden="true" />,
  },
};

// Achievements has a leader too, but four cards is what fits one row.
// Pokes goes last: it can be gamed, so it is the least meaningful of the four.
const CARD_ORDER: CardStat[] = ["beetles", "socialCredit", "pageViews", "pokes"];

// Shared by the loaded card and its skeleton
const CARD =
  "rounded-sm border border-[#2d323b] bg-[#181a1f] shadow-[inset_0_-2px_0_0_#23252a]";

// Four across needs ~300px a card, so that waits for wide screens; between
// phone and wide the cards sit two by two. Three cards (no views leader yet)
// fit in one row from tablet up.
const GRID: Record<number, string> = {
  3: "md:grid-cols-3",
  4: "md:grid-cols-2 xl:grid-cols-4",
};

// The five-petal blossom from the site logo, pinned over each card's top-left
// corner. Drawn as one thin outline (the union of five petal circles) and
// filled with the page colour so the card border stops at it.
// Purely decorative.
function Blossom() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      className="pointer-events-none absolute -left-[6px] -top-[6px] size-3 fill-[#14161f] stroke-[#465064] transition-[stroke] duration-150 group-hover:stroke-[#6b7a96]"
    >
      <path d="M3.86 3.05 A2.15 2.15 0 0 1 8.14 3.05 A2.15 2.15 0 0 1 9.46 7.13 A2.15 2.15 0 0 1 6.00 9.64 A2.15 2.15 0 0 1 2.54 7.13 A2.15 2.15 0 0 1 3.86 3.05Z" strokeWidth="0.75" strokeLinejoin="round" />
      <circle cx="6" cy="6" r="0.7" className="fill-[#465064] stroke-none transition-[fill] duration-150 group-hover:fill-[#6b7a96]" />
    </svg>
  );
}

function Avatar({ leader, className }: { leader: Leader; className: string }) {
  return (
    <img
      src={leader.pfpUrl}
      alt=""
      className={`shrink-0 rounded-sm border border-[#2d323b] bg-[#14161f] object-cover ${className}`}
      onError={(e) => {
        const img = e.target as HTMLImageElement;
        img.src = "/assets/img/nopfp.png";
        img.classList.add("p-1");
      }}
    />
  );
}

function Gap({ lead }: { lead: number }) {
  if (lead <= 0) return <>tied for #1</>;
  return (
    <>
      <span className="text-soft-lime-green">+{lead.toLocaleString()}</span> vs #2
    </>
  );
}

function LeaderCard({ leader, stat }: { leader: Leader; stat: CardStat }) {
  const { label, icon } = STAT_LABELS[stat];
  const value = leader.value.toLocaleString();

  return (
    <Link
      href={`/${leader.username}`}
      aria-label={`${label}: ${leader.displayName}, ${value}`}
      className={`${CARD} group relative flex items-center gap-3 px-4 py-3 outline-none transition-[background-color,border-color,box-shadow] duration-150 hover:border-[#465064] hover:bg-[#1c1f26] hover:shadow-[6px_6px_0_0_rgba(101,160,253,0.08)] focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-soft-blue/50 md:px-5 md:py-4 md:active:translate-y-px md:active:scale-[.99] motion-reduce:transform-none`}
    >
      <Blossom />
      <Avatar leader={leader} className="size-9 md:size-10" />
      {/* Both text columns are exactly as tall as the avatar (36px on phones,
          40px on desktop), so their top and bottom edges line up with it */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[10px] uppercase leading-4 tracking-[0.08em] text-[#6e7787] md:text-[11px]">
          {icon}
          <span className="truncate">{label}</span>
        </div>
        <div className="truncate font-windsor-bold text-[15px] leading-5 text-white md:text-base md:leading-6">
          {leader.displayName}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className="text-base font-bold leading-5 tabular-nums tracking-tight text-white md:text-xl md:leading-6">
          {value}
        </div>
        <div className="text-[11px] leading-4 tabular-nums text-[#6e7787]">
          <Gap lead={leader.lead} />
        </div>
      </div>
    </Link>
  );
}

// Same box sizes as a loaded card, so nothing moves when the data arrives
function LeaderCardSkeleton() {
  const block = "rounded-sm bg-[#20222a] animate-pulse";
  return (
    <div aria-hidden="true" className={`${CARD} relative flex items-center gap-3 px-4 py-3 md:px-5 md:py-4`}>
      <Blossom />
      <div className={`size-9 shrink-0 md:size-10 ${block}`} />
      <div className="flex-1">
        <div className={`h-3 w-24 ${block}`} />
        <div className={`mt-2 h-4 w-32 md:mt-3 ${block}`} />
      </div>
      <div className={`h-9 w-16 md:h-10 ${block}`} />
    </div>
  );
}

// Separate cards, one per stat.
export default function LeaderCards({ leaders, isLoading = false }: LeaderCardsProps) {
  const byStat = new Map(leaders.map((leader) => [leader.stat, leader]));
  const cards = CARD_ORDER.flatMap((stat) => {
    const leader = byStat.get(stat);
    return leader ? [{ stat, leader }] : [];
  });

  // Nothing to show and nothing on the way: leave the space to the table
  if (!isLoading && cards.length === 0) return null;

  const count = isLoading ? CARD_ORDER.length : cards.length;

  return (
    <section aria-label="Leaders" className={`mb-6 grid gap-2 md:mb-8 md:gap-4 ${GRID[count] ?? ""}`}>
      {isLoading
        ? CARD_ORDER.map((stat) => <LeaderCardSkeleton key={stat} />)
        : cards.map(({ stat, leader }) => <LeaderCard key={stat} stat={stat} leader={leader} />)}
    </section>
  );
}
