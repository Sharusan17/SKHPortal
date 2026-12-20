// ACE Prestige Motors logo: the owner's own artwork, cropped, with the black made see-through.
// It is white and cyan, so it is for dark backgrounds (every place the site uses it). `onDark` is kept for callers.
export default function AceLogo({ className }: { onDark?: boolean; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={"ace-logo" + (className ? " " + className : "")}
      src="/logos/ace-logo.webp"
      alt="ACE Prestige Motors"
      width={420}
      height={174}
    />
  );
}
