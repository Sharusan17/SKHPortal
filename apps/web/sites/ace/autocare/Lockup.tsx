/** The ACE Autocare logo: ACE's own, line and all, with "Autocare" where "Prestige Motors" was.
 *  Dark blue letters, because Autocare's pages are light. */
export const Lockup = ({ className = "" }: { className?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img className={`brand-logo ${className}`.trim()} src="/logos/ace-autocare-light.webp" alt="ACE Autocare" width={725} height={307} />
);
