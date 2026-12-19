// "Features & comfort" on the car page. The keys match the dealer kit's tick-list
// (apps/admin/api/listings.py FEATURE_GROUPS); a key the website doesn't know is skipped.
import type { ReactNode } from "react";

const I = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);

const seat = <path d="M7 3h4a2 2 0 0 1 2 2v7h4a2 2 0 0 1 2 2v3H9a2 2 0 0 1-2-2V3ZM9 17v4M17 17v4" />;
const wheel = <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.5" /><path d="M12 14.5V21M9.6 11.2 3.3 10M14.4 11.2l6.3-1.2" /></>;
const camera = <><path d="M3 8h4l2-3h6l2 3h4v11H3Z" /><circle cx="12" cy="13" r="3.5" /></>;

export const FEATURES: Record<string, { label: string; icon: ReactNode }> = {
  heated_seats: { label: "Heated seats", icon: <I>{seat}<path d="M15 3c-1 1.2 1 2.3 0 3.5M18.5 3c-1 1.2 1 2.3 0 3.5" /></I> },
  ventilated_seats: { label: "Cooled seats", icon: <I>{seat}<path d="M16.5 2.5v5M14.3 3.8l4.4 2.4M18.7 3.8l-4.4 2.4" /></I> },
  heated_wheel: { label: "Heated steering wheel", icon: <I>{wheel}</I> },
  leather: { label: "Leather seats", icon: <I>{seat}<path d="M9 7h2M9 10h2" /></I> },
  electric_seats: { label: "Electric seats", icon: <I>{seat}<path d="m18 3-2 4h3l-2 4" /></I> },
  climate: { label: "Climate control", icon: <I><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5" /></I> },
  keyless: { label: "Keyless entry and start", icon: <I><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><path d="M12 10.5v3" /></I> },
  cruise: { label: "Cruise control", icon: <I><path d="M4 16a8 8 0 1 1 16 0" /><path d="m12 16 4-5M3 19h18" /></I> },
  adaptive_cruise: { label: "Adaptive cruise control", icon: <I><path d="M4 15a8 8 0 1 1 16 0" /><path d="m12 15 4-5M7 19h2M11 19h2M15 19h2" /></I> },
  sat_nav: { label: "Sat nav", icon: <I><path d="m3 11 18-8-8 18-2-8Z" /></I> },
  carplay: { label: "Apple CarPlay", icon: <I><rect x="3" y="4" width="18" height="13" rx="3" /><path d="m10 8.5 4 2-4 2ZM9 21h6" /></I> },
  android_auto: { label: "Android Auto", icon: <I><path d="M12 3 4 20l8-4 8 4Z" /></I> },
  bluetooth: { label: "Bluetooth", icon: <I><path d="m7 7 10 10-5 4V3l5 4L7 17" /></I> },
  premium_audio: { label: "Premium sound system", icon: <I><path d="M4 9h4l5-4v14l-5-4H4ZM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></I> },
  wireless_charging: { label: "Wireless phone charging", icon: <I><rect x="8" y="2.5" width="8" height="14" rx="2" /><path d="M6 20c3.5-2 8.5-2 12 0M8.5 22.5c2.2-1 4.8-1 7 0" /></I> },
  head_up: { label: "Head-up display", icon: <I><path d="M3 18c4-7 14-7 18 0" /><rect x="8" y="4" width="8" height="5" rx="1.5" /><path d="M12 9v3" /></I> },
  digital_dash: { label: "Digital dashboard", icon: <I><rect x="2.5" y="6" width="19" height="12" rx="3" /><path d="M7 14a2.5 2.5 0 1 1 3-3M17 14a2.5 2.5 0 1 0-3-3" /></I> },
  rear_camera: { label: "Reversing camera", icon: <I>{camera}</I> },
  camera_360: { label: "360° camera", icon: <I>{camera}<path d="M2 20.5c3 1.5 17 1.5 20 0" /></I> },
  parking_sensors: { label: "Parking sensors", icon: <I><path d="M4 18h4M10 18h4M16 18h4M6 12a9 9 0 0 1 12 0M8.5 14.5a5 5 0 0 1 7 0" /></I> },
  park_assist: { label: "Self parking", icon: <I><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M10 17V7h3a3 3 0 0 1 0 6h-3" /></I> },
  lane_assist: { label: "Lane assist", icon: <I><path d="M6 21 9 3M18 21 15 3M12 5v2M12 11v2M12 17v2" /></I> },
  blind_spot: { label: "Blind spot monitor", icon: <I><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /><path d="M4 4l16 16" /></I> },
  isofix: { label: "ISOFIX child seat points", icon: <I><circle cx="12" cy="5" r="2" /><path d="M12 8v6M8 11h8M10 21l2-7 2 7" /></I> },
  panoramic_roof: { label: "Panoramic roof", icon: <I><path d="M3 15c1.5-4 4-6 9-6s7.5 2 9 6v3H3Z" /><path d="M7.5 9.8 9 13h6l1.5-3.2" /></I> },
  sunroof: { label: "Sunroof", icon: <I><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></I> },
  led_lights: { label: "LED headlights", icon: <I><path d="M11 6C7 6 4 8.7 4 12s3 6 7 6Z" /><path d="M14 8h7M14 12h7M14 16h7" /></I> },
  alloys: { label: "Alloy wheels", icon: <I><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /><path d="M12 3v7M12 14v7M3.5 9.3l6.6 2.1M13.9 12.6l6.6 2.1M6.4 19.3l4.4-5.6M13.2 10.3l4.4-5.6" /></I> },
  power_tailgate: { label: "Electric tailgate", icon: <I><path d="M3 17V9l4-4h10l4 4v8Z" /><path d="M12 9v6M9.5 11.5 12 9l2.5 2.5" /></I> },
  tow_bar: { label: "Tow bar", icon: <I><path d="M3 10h9v4H3M12 12h5" /><circle cx="19" cy="12" r="2" /></I> },
  privacy_glass: { label: "Privacy glass", icon: <I><path d="M4 18 7 7h10l3 11Z" /><path d="m9 10 2 2M12 13l2 2M13 9.5l2.5 2.5" /></I> },
};

/** The car's features the website knows, in the order the dealer kit lists them. */
export const knownFeatures = (keys?: string[] | null) =>
  Object.keys(FEATURES).filter((k) => (keys ?? []).includes(k));
