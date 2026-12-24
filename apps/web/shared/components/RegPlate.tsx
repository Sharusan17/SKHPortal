// A plain UK rear number plate: yellow, thin black border, black plate lettering, nothing else.
// Drawn in SVG so it stays sharp at any size.
export default function RegPlate({ reg }: { reg: string }) {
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
          <stop offset="0" stopColor="#fff" stopOpacity=".5" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="516" height="108" rx="14" fill="url(#rp-y)" stroke="#1a1a1a" strokeWidth="4" />
      <rect x="4" y="4" width="512" height="46" rx="12" fill="url(#rp-shine)" />
      <text
        x="260" y="80" textAnchor="middle" textLength={text.length > 7 ? 420 : 400} lengthAdjust="spacingAndGlyphs"
        fill="#111" fontFamily="'UKNumberPlate', 'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', Arial, sans-serif"
        fontWeight="700" fontSize="78" letterSpacing="4"
      >
        {text}
      </text>
    </svg>
  );
}
