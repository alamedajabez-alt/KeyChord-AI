export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="1" y="1" width="26" height="26" rx="6" fill="#151C17" stroke="#252F28" strokeWidth="1.5" />
        <rect x="6" y="7" width="3.5" height="14" rx="1" fill="#F4F7F2" />
        <rect x="12.25" y="7" width="3.5" height="14" rx="1" fill="#B7F34A" />
        <rect x="18.5" y="7" width="3.5" height="14" rx="1" fill="#F4F7F2" />
        <rect x="9.5" y="7" width="3" height="8.5" rx="0.75" fill="#0A0D0B" />
        <rect x="15.75" y="7" width="3" height="8.5" rx="0.75" fill="#0A0D0B" />
      </svg>
      {!compact && (
        <span className="font-[var(--font-display)] text-base font-bold tracking-tight text-[#F4F7F2]">
          KeyChord AI
        </span>
      )}
    </span>
  );
}
