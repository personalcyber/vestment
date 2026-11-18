/** The GhostBuilder mark: a friendly ghost in a hard hat. Decorative next to the product name, so it is hidden from screen readers. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg className="gb-logo" width={size} height={size} viewBox="0 0 128 128" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="gbl-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a5a6fb" /><stop offset="1" stopColor="#4f46e5" /></linearGradient>
        <linearGradient id="gbl-hat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fcd34d" /><stop offset="1" stopColor="#f59e0b" /></linearGradient>
      </defs>
      <ellipse cx="64" cy="121" rx="34" ry="4.5" fill="#1e1b4b" opacity=".16" />
      <path d="M22 108V58C22 30 40 12 64 12s42 18 42 46v50q-7 8-14 0t-14 0-14 0-14 0-14 0-14 0z" fill="url(#gbl-body)" />
      <path d="M30 64c0-18 10-32 24-38-14 4-24 18-24 38z" fill="#fff" opacity=".28" />
      <ellipse cx="50" cy="66" rx="6" ry="8.5" fill="#1e1b4b" /><ellipse cx="78" cy="66" rx="6" ry="8.5" fill="#1e1b4b" />
      <circle cx="52" cy="62.5" r="2.2" fill="#fff" /><circle cx="80" cy="62.5" r="2.2" fill="#fff" />
      <ellipse cx="64" cy="84" rx="5" ry="6" fill="#1e1b4b" />
      <circle cx="39" cy="79" r="5" fill="#f9a8d4" opacity=".6" /><circle cx="89" cy="79" r="5" fill="#f9a8d4" opacity=".6" />
      <path d="M21 46C21 20 40 6 64 6s43 14 43 40z" fill="url(#gbl-hat)" />
      <path d="M30 42C31 26 43 15 58 12 44 17 35 28 34 42z" fill="#fff" opacity=".35" />
      <rect x="56" y="1" width="16" height="42" rx="6" fill="#fbbf24" stroke="#d97706" strokeWidth="2" />
      <rect x="9" y="41" width="110" height="12" rx="6" fill="#f59e0b" /><rect x="9" y="41" width="110" height="4.5" rx="2.25" fill="#fff" opacity=".35" />
    </svg>
  );
}
