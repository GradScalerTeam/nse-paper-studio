import { capSize, capTone, type CapInfo } from "../../lib/marketCap";

/** Small "Large" / "Mid" / "Small" / "ETF" pill in the cap class's colour. */
export function CapTag({ cap }: { cap: CapInfo }) {
  if (cap.cls === "Not ranked") return null;
  const title = [
    cap.cls,
    cap.rank !== null ? `rank ${cap.rank}` : null,
    cap.capCr !== null ? `${capSize(cap.capCr)} average market cap` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <span className={`cap-tag ${capTone(cap.cls)} ${cap.estimated ? "is-estimated" : ""}`} title={`${title}\n${cap.basis}`}>
      {cap.short}
      {cap.estimated && "*"}
    </span>
  );
}
