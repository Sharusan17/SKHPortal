// ACE Prestige Motors wordmark (vector, so it stays sharp at any size).
// `onDark` picks the white version for dark backgrounds; otherwise the dark version.
export default function AceLogo({ onDark = false, className }: { onDark?: boolean; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={"ace-logo" + (className ? " " + className : "")}
      src={onDark ? "/logos/ace-white.svg" : "/logos/ace-dark.svg"}
      alt="ACE Prestige Motors"
      width={300}
      height={132}
    />
  );
}
