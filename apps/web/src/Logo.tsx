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
      <path d="M32 42C32 24 46 14 64 14s32 10 32 28z" fill="url(#gbl-hat)" />
      <rect x="58" y="9" width="12" height="30" rx="4" fill="#fbbf24" stroke="#d97706" strokeWidth="1.5" />
      <rect x="23" y="39" width="82" height="9" rx="4.5" fill="#f59e0b" /><rect x="23" y="39" width="82" height="3.5" rx="1.75" fill="#fff" opacity=".35" />
    </svg>
  );
}
