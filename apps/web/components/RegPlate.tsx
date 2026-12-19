// A UK rear number plate: yellow, black plate lettering, fixing screws and the dealer's line
// along the bottom, as on plates supplied by a dealer. Drawn in SVG so it stays sharp at any size.
export default function RegPlate({ reg, dealer = "ACE PRESTIGE MOTORS" }: { reg: string; dealer?: string }) {
  const text = reg.toUpperCase();
  return (
    <svg className="cv-plate" viewBox="0 0 520 112" role="img" aria-label={`Registration ${text}`}>
      <defs>
        <linearGradient id="rp-y" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE46A" />
          <stop offset=".55" stopColor="#FFD21A" />
          <stop offset="1" stopColor="#F2C200" />
        </linearGradient>
        <linearGradient id="rp-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="rp-screw" cx=".35" cy=".35" r=".75">
          <stop offset="0" stopColor="#f4f4f4" />
          <stop offset="1" stopColor="#8d8d8d" />
        </radialGradient>
      </defs>
      {/* plate, border and shine */}
      <rect x="2" y="2" width="516" height="108" rx="14" fill="url(#rp-y)" stroke="#1a1a1a" strokeWidth="4" />
      <rect x="10" y="10" width="500" height="92" rx="9" fill="none" stroke="#1a1a1a" strokeOpacity=".18" strokeWidth="1.5" />
      <rect x="4" y="4" width="512" height="46" rx="12" fill="url(#rp-shine)" />
      {/* fixing screws */}
      {[34, 486].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="46" r="7.5" fill="url(#rp-screw)" stroke="#6b6b6b" strokeWidth="1" />
          <path d={`M${cx - 4} 46h8M${cx} 42v8`} stroke="#5a5a5a" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      ))}
      {/* registration */}
      <text
        x="260" y="70" textAnchor="middle" textLength={text.length > 7 ? 390 : 370} lengthAdjust="spacingAndGlyphs"
        fill="#111" fontFamily="'UKNumberPlate', 'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', Arial, sans-serif"
        fontWeight="700" fontSize="70" letterSpacing="4"
      >
        {text}
      </text>
      {/* dealer line */}
      <text x="260" y="96" textAnchor="middle" fill="#111" fillOpacity=".72" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="11" letterSpacing="3.5">
        {dealer}
      </text>
    </svg>
  );
}
