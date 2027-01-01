/** The ACE Autocare logo: ACE's own, with "Autocare" under it, and its C, triangle and line in Autocare's blue (#0038FF). */
export const Lockup = ({ className = "" }: { className?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img className={`brand-logo ${className}`.trim()} src="/logos/ace-autocare-blue.webp" alt="ACE Autocare" width={725} height={307} />
);
