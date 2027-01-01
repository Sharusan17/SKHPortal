/** The ACE Autocare logo: ACE's own, line and all, with "Autocare" where "Prestige Motors" was.
 *  White letters, so it always sits on something dark; the C is Autocare's blue. */
export const Lockup = ({ className = "" }: { className?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img className={`brand-logo ${className}`.trim()} src="/logos/ace-autocare-blue.webp" alt="ACE Autocare" width={725} height={307} />
);
