interface LogoProps {
  className?: string;
}

/** Marca do DeckForge: bigorna com chama (mesmo desenho do favicon). */
export function Logo({ className = 'h-4 w-4' }: LogoProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="DeckForge"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="df-flame" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f97316" />
          <stop offset="0.55" stopColor="#fbbf24" />
          <stop offset="1" stopColor="#fde68a" />
        </linearGradient>
        <linearGradient id="df-steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f8fafc" />
          <stop offset="0.5" stopColor="#cbd5e1" />
          <stop offset="1" stopColor="#94a3b8" />
        </linearGradient>
      </defs>

      <rect width="64" height="64" rx="14" fill="#0a0a0a" />
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="13"
        fill="none"
        stroke="#1f2937"
        strokeWidth="1.5"
      />

      <path
        d="M32 5c-6 8-10 12-10 17 0 6 4.5 10 10 10s10-4 10-10c0-5-4-9-10-17z"
        fill="url(#df-flame)"
      />
      <path
        d="M32 15c-3 4-4.5 6-4.5 9 0 2.6 2 4.5 4.5 4.5s4.5-1.9 4.5-4.5c0-3-1.5-5-4.5-9z"
        fill="#fffbeb"
        opacity="0.9"
      />

      <path
        d="M10 35h39c4.5 0 7.5 1.6 9 4.6-1.5 3-4.5 4.4-9 4.4H10c-2 0-3-1.8-2.5-4.2.3-2.4 1.3-4.8 2.5-4.8z"
        fill="url(#df-steel)"
      />
      <path d="M26 44h12l3.5 6h-19z" fill="url(#df-steel)" />
      <path d="M12 50h40l4 10H8z" fill="url(#df-steel)" />
    </svg>
  );
}
