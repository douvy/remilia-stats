// The five-petal blossom from the site logo, pinned over the top-left corner
// of each leader card and of the table. Drawn as one thin outline (the union
// of five petal circles) and filled with the page colour so the border stops
// at it. Inside a `group` it brightens with the hover. Purely decorative.
export default function Blossom() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      className="pointer-events-none absolute z-20 -left-[6px] -top-[6px] size-3 fill-[#14161f] stroke-[#465064] transition-[stroke] duration-150 group-hover:stroke-[#6b7a96]"
    >
      <path d="M3.86 3.05 A2.15 2.15 0 0 1 8.14 3.05 A2.15 2.15 0 0 1 9.46 7.13 A2.15 2.15 0 0 1 6.00 9.64 A2.15 2.15 0 0 1 2.54 7.13 A2.15 2.15 0 0 1 3.86 3.05Z" strokeWidth="0.75" strokeLinejoin="round" />
      <circle cx="6" cy="6" r="0.7" className="fill-[#465064] stroke-none transition-[fill] duration-150 group-hover:fill-[#6b7a96]" />
    </svg>
  );
}
