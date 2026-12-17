import Link from "next/link";
import type { ReactNode } from "react";
import type { Leader, LeaderStat } from "@/lib/leaders";
import SocialCreditIcon from "./SocialCreditIcon";

interface LeaderCardsProps {
  leaders: Leader[];
  isLoading?: boolean;
}

const STAT_LABELS: Record<LeaderStat, { label: string; icon: ReactNode }> = {
  beetles: {
    label: "Most Beetles",
    icon: <i className="fa-regular fa-bug text-soft-blue" aria-hidden="true" />,
  },
  pokes: {
    label: "Most Pokes",
    icon: <i className="fa-regular fa-hand-point-up text-soft-blue" aria-hidden="true" />,
  },
  socialCredit: {
    label: "Highest Social Credit",
    icon: <SocialCreditIcon className="w-3.5 h-3.5" />,
  },
};

const CARD_ORDER: LeaderStat[] = ["beetles", "pokes", "socialCredit"];

// Shared by the loaded card and its skeleton
// Square corners, so the rails that join the cards meet their borders cleanly
const CARD =
  "relative z-[1] border border-[#2d323b] bg-[#181a1f] shadow-[inset_0_-2px_0_0_#23252a]";

// A 1px rail joining the cards across the gaps. Desktop: along the top and
// the bottom of the row. Phones, where the cards stack: down each side.
const RAIL = "pointer-events-none absolute bg-[#2d323b] h-full w-px md:h-px md:w-full";

// The five-petal blossom from the site logo, pinned to the four outer corners
// of the row. Drawn as one thin outline (the union of five petal circles) and
// filled with the page colour so the lines do not show through it.
// Purely decorative.
function Blossom({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      className={`pointer-events-none absolute z-20 size-3 fill-[#14161f] stroke-[#465064] ${className}`}
    >
      <path d="M3.86 3.05 A2.15 2.15 0 0 1 8.14 3.05 A2.15 2.15 0 0 1 9.46 7.13 A2.15 2.15 0 0 1 6.00 9.64 A2.15 2.15 0 0 1 2.54 7.13 A2.15 2.15 0 0 1 3.86 3.05Z" strokeWidth="0.75" strokeLinejoin="round" />
      <circle cx="6" cy="6" r="0.7" className="fill-[#465064] stroke-none" />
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
      <span className="text-soft-lime-green">+{lead.toLocaleString()}</span> ahead of #2
    </>
  );
}

function LeaderCard({ leader }: { leader: Leader }) {
  const { label, icon } = STAT_LABELS[leader.stat];
  const value = leader.value.toLocaleString();

  return (
    <Link
      href={`/${leader.username}`}
      aria-label={`${label}: ${leader.displayName}, ${value}`}
      className={`${CARD} group flex items-center gap-3 px-4 py-3 outline-none transition-[background-color,border-color,box-shadow] duration-150 hover:z-10 hover:border-[#465064] hover:bg-[#1c1f26] hover:shadow-[6px_6px_0_0_rgba(101,160,253,0.08)] focus-visible:z-10 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-soft-blue/50 md:px-5 md:py-4 md:active:translate-y-px md:active:scale-[.99] motion-reduce:transform-none`}
    >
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
    <div aria-hidden="true" className={`${CARD} flex items-center gap-3 px-4 py-3 md:px-5 md:py-4`}>
      <div className={`size-9 shrink-0 md:size-10 ${block}`} />
      <div className="flex-1">
        <div className={`h-3 w-24 ${block}`} />
        <div className={`mt-2 h-4 w-32 md:mt-3 ${block}`} />
      </div>
      <div className={`h-9 w-16 md:h-10 ${block}`} />
    </div>
  );
}

// Three separate cards with a gap between them, one per stat, joined by two
// rails and marked with a blossom at each outer corner.
export default function LeaderCards({ leaders, isLoading = false }: LeaderCardsProps) {
  const byStat = new Map(leaders.map((leader) => [leader.stat, leader]));
  const cards = CARD_ORDER.map((stat) => byStat.get(stat)).filter((leader): leader is Leader => !!leader);

  // Nothing to show and nothing on the way: leave the space to the table
  if (!isLoading && cards.length === 0) return null;

  return (
    <section aria-label="Leaders" className="relative mb-6 grid gap-2 md:mb-8 md:grid-cols-3 md:gap-4">
      <span aria-hidden="true" className={`${RAIL} left-0 top-0`} />
      <span aria-hidden="true" className={`${RAIL} bottom-0 right-0`} />
      <Blossom className="-left-[6px] -top-[6px]" />
      <Blossom className="-right-[6px] -top-[6px]" />
      <Blossom className="-bottom-[6px] -left-[6px]" />
      <Blossom className="-bottom-[6px] -right-[6px]" />
      {isLoading
        ? CARD_ORDER.map((stat) => <LeaderCardSkeleton key={stat} />)
        : cards.map((leader) => <LeaderCard key={leader.stat} leader={leader} />)}
    </section>
  );
}
