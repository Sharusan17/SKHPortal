// "Features & comfort" on the car page, in the dealer kit's groups. The keys match the dealer kit's
// tick-list (apps/admin/api/listings.py FEATURE_GROUPS); a key the website doesn't know is skipped.
import type { ReactNode } from "react";

const I = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);

const SEAT = <path d="M6 3.5a1.5 1.5 0 0 1 1.5-1.5h1.6A1.5 1.5 0 0 1 10.6 3.3L11.5 12H17a2 2 0 0 1 2 2v3H8.6a2 2 0 0 1-2-1.8ZM9 17v4M16.5 17v4" />;

// Line icons in one style (24 grid, round joins).
const ICONS: Record<string, ReactNode> = {
  heated_seats: <I>{SEAT}<path d="M15 2.5c-.9 1 .9 2 0 3s.9 2 0 3M18.5 2.5c-.9 1 .9 2 0 3s.9 2 0 3" /></I>,
  ventilated_seats: <I><path d="M12 2v20M4.5 6.5l15 11M19.5 6.5l-15 11" /><path d="m9.5 3.5 2.5 2 2.5-2M9.5 20.5l2.5-2 2.5 2" /></I>,
  heated_wheel: <I><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M12 14v7M10 11.5 3.3 9.5M14 11.5l6.7-2" /></I>,
  leather: <I>{SEAT}<path d="M7.6 6.5h2.5M8 9.5h2.4" /></I>,
  electric_seats: <I>{SEAT}<path d="m18.5 2.5-2 3.5h3l-2 3.5" /></I>,
  climate: <I><path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0Z" /><path d="M12 16v-5" /></I>,
  keyless: <I><circle cx="8" cy="15" r="4" /><path d="m10.8 12.2 8.7-8.7M17 6l2.5 2.5M14.5 8.5 16 10" /></I>,
  cruise: <I><path d="M3.5 16a8.5 8.5 0 1 1 17 0" /><path d="m12 16 4.5-5" /><circle cx="12" cy="16" r="1" /></I>,
  adaptive_cruise: <I><path d="M3.5 15a8.5 8.5 0 1 1 17 0" /><path d="m12 15 4.5-5M6 20h3M10.5 20h3M15 20h3" /></I>,
  sat_nav: <I><path d="M3 11 21 3l-8 18-2-8Z" /></I>,
  carplay: <I><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></I>,
  android_auto: <I><rect x="2.5" y="5" width="19" height="12" rx="2.5" /><path d="M8 21h8M12 17v4" /></I>,
  bluetooth: <I><path d="m7 7 10 10-5 4.5V2.5L17 7 7 17" /></I>,
  premium_audio: <I><rect x="5" y="2.5" width="14" height="19" rx="2.5" /><circle cx="12" cy="14" r="3.5" /><circle cx="12" cy="6.5" r="1" /></I>,
  wireless_charging: <I><path d="M13 2 4 14h7l-1 8 9-12h-7Z" /></I>,
  head_up: <I><path d="M3 8a14 14 0 0 1 18 0" /><rect x="8" y="10" width="8" height="5" rx="1.5" /><path d="M12 15v4M8 21h8" /></I>,
  digital_dash: <I><rect x="2.5" y="4.5" width="19" height="15" rx="2.5" /><path d="M6.5 15a3.5 3.5 0 0 1 5-4.5M17.5 15a3.5 3.5 0 0 0-5-4.5M12 15v-2" /></I>,
  rear_camera: <I><path d="M14.5 4h-5L7.5 6.5H4.5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h15a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-3Z" /><circle cx="12" cy="12.5" r="3.5" /></I>,
  camera_360: <I><path d="M21 12a9 4 0 1 1-6-3.8" /><path d="m13 6.5 2 1.7-1.7 2" /><circle cx="12" cy="12" r="2" /></I>,
  parking_sensors: <I><path d="M4.5 9.5a11 11 0 0 1 15 0M7.5 12.5a6.5 6.5 0 0 1 9 0M10.5 15.5a2.3 2.3 0 0 1 3 0" /><path d="M12 19.5h.01" /></I>,
  park_assist: <I><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="M9.5 17V7h3.5a3 3 0 0 1 0 6H9.5" /></I>,
  lane_assist: <I><path d="M5 21 9 3M19 21 15 3M12 4v2.5M12 10.5V13M12 17v2.5" /></I>,
  blind_spot: <I><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></I>,
  isofix: <I><circle cx="12" cy="4.5" r="2" /><path d="M9 21v-6l-2-4h10l-2 4v6M9 15h6" /></I>,
  panoramic_roof: <I><path d="M3 9.5c3-3.5 15-3.5 18 0v1c-3-2.5-15-2.5-18 0Z" /><path d="M5 12.5 3 19h18l-2-6.5" /></I>,
  sunroof: <I><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></I>,
  led_lights: <I><path d="M10 5.5C6 5.5 3 8.4 3 12s3 6.5 7 6.5Z" /><path d="M14 8h7M14 12h7M14 16h7" /></I>,
  alloys: <I><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.2" /><path d="M12 3.5v6.3M12 14.2v6.3M3.9 9.3l6 1.9M14.1 12.8l6 1.9M6.7 19l3.7-5.1M13.6 10.1l3.7-5.1" /></I>,
  power_tailgate: <I><path d="M3 18V9.5L7 5h10l4 4.5V18Z" /><path d="M12 15V9M9.5 11.5 12 9l2.5 2.5" /></I>,
  tow_bar: <I><path d="M2.5 9h9v5h-9M11.5 11.5h5" /><circle cx="19" cy="11.5" r="2.5" /></I>,
  privacy_glass: <I><path d="M4 19 7 6h10l3 13Z" /><path d="m9.5 9.5 2 2M12.5 12.5l2 2M8.5 13l1.5 1.5" /></I>,
};

export const FEATURE_GROUPS: { group: string; items: [string, string][] }[] = [
  { group: "Comfort", items: [["heated_seats", "Heated seats"], ["ventilated_seats", "Cooled seats"], ["heated_wheel", "Heated steering wheel"], ["leather", "Leather seats"], ["electric_seats", "Electric seats"], ["climate", "Climate control"], ["keyless", "Keyless entry and start"], ["cruise", "Cruise control"], ["adaptive_cruise", "Adaptive cruise control"]] },
  { group: "Tech", items: [["sat_nav", "Sat nav"], ["carplay", "Apple CarPlay"], ["android_auto", "Android Auto"], ["bluetooth", "Bluetooth"], ["premium_audio", "Premium sound system"], ["wireless_charging", "Wireless phone charging"], ["head_up", "Head-up display"], ["digital_dash", "Digital dashboard"]] },
  { group: "Safety and parking", items: [["rear_camera", "Reversing camera"], ["camera_360", "360° camera"], ["parking_sensors", "Parking sensors"], ["park_assist", "Self parking"], ["lane_assist", "Lane assist"], ["blind_spot", "Blind spot monitor"], ["isofix", "ISOFIX child seat points"]] },
  { group: "Exterior", items: [["panoramic_roof", "Panoramic roof"], ["sunroof", "Sunroof"], ["led_lights", "LED headlights"], ["alloys", "Alloy wheels"], ["power_tailgate", "Electric tailgate"], ["tow_bar", "Tow bar"], ["privacy_glass", "Privacy glass"]] },
];

export type FeatureGroup = { group: string; items: { key: string; label: string; icon: ReactNode }[] };

/** The car's features in their groups (empty groups left out), in the dealer kit's order. */
export function featureGroups(keys?: string[] | null): FeatureGroup[] {
  const has = new Set(keys ?? []);
  return FEATURE_GROUPS.map(({ group, items }) => ({
    group,
    items: items.filter(([k]) => has.has(k)).map(([key, label]) => ({ key, label, icon: ICONS[key] })),
  })).filter((g) => g.items.length > 0);
}
