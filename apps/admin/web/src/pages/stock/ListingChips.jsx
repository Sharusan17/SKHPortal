import { Badge } from "../../components/ui.jsx";

// Website numbers for one live car: views, enquiries, "Reserved online" and a warning once a car has
// been unsold for 60+ days. `stat` is one entry from /api/dealer/listings/stats; nothing shows without it.
export function ListingChips({ stat }) {
  if (!stat) return null;
  return (
    <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
      <Badge tone="gray">{stat.views} {stat.views === 1 ? "view" : "views"}</Badge>
      <Badge tone="gray">{stat.enquiries} {stat.enquiries === 1 ? "enquiry" : "enquiries"}</Badge>
      {stat.status === "RESERVED" && <Badge tone="blue">Reserved online</Badge>}
      {stat.stale && <Badge tone="orange">60+ days</Badge>}
    </span>
  );
}
