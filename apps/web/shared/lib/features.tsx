// "Features & comfort" on the car page, in the dealer kit's groups. The keys match the dealer kit's
// tick-list (apps/admin/api/listings.py FEATURE_GROUPS); a key the website doesn't know is skipped.
import type { Vehicle } from "@/shared/lib/cars";
import type { ReactNode } from "react";
import {
  AirVent, Armchair, ArrowUpFromLine, Baby, BatteryCharging, Bluetooth, Camera, CircleGauge, Disc3, Eye, EyeOff,
  Flame, Gauge, Heater, KeyRound, LayoutDashboard, Lightbulb, Link, MonitorSmartphone, Navigation, PanelTop, Radar,
  Rotate3d, Route, ScanEye, Smartphone, Snowflake, Speaker, SquareParking, Sun, Zap, type LucideIcon,
} from "lucide-react";

// Lucide icons (lucide.dev), one per feature.
const ICONS: Record<string, LucideIcon> = {
  heated_seats: Flame, ventilated_seats: Snowflake, heated_wheel: Heater, leather: Armchair, electric_seats: Zap,
  climate: AirVent, keyless: KeyRound, cruise: Gauge, adaptive_cruise: CircleGauge,
  sat_nav: Navigation, carplay: Smartphone, android_auto: MonitorSmartphone, bluetooth: Bluetooth,
  premium_audio: Speaker, wireless_charging: BatteryCharging, head_up: ScanEye, digital_dash: LayoutDashboard,
  rear_camera: Camera, camera_360: Rotate3d, parking_sensors: Radar, park_assist: SquareParking,
  lane_assist: Route, blind_spot: Eye, isofix: Baby,
  panoramic_roof: PanelTop, sunroof: Sun, led_lights: Lightbulb, alloys: Disc3, power_tailgate: ArrowUpFromLine,
  tow_bar: Link, privacy_glass: EyeOff,
};

export const FEATURE_GROUPS: { group: string; tone: string; items: [string, string][] }[] = [
  { group: "Comfort", tone: "comfort", items: [["heated_seats", "Heated seats"], ["ventilated_seats", "Cooled seats"], ["heated_wheel", "Heated steering wheel"], ["leather", "Leather seats"], ["electric_seats", "Electric seats"], ["climate", "Climate control"], ["keyless", "Keyless entry and start"], ["cruise", "Cruise control"], ["adaptive_cruise", "Adaptive cruise control"]] },
  { group: "Tech", tone: "tech", items: [["sat_nav", "Sat nav"], ["carplay", "Apple CarPlay"], ["android_auto", "Android Auto"], ["bluetooth", "Bluetooth"], ["premium_audio", "Premium sound system"], ["wireless_charging", "Wireless phone charging"], ["head_up", "Head-up display"], ["digital_dash", "Digital dashboard"]] },
  { group: "Safety and parking", tone: "safety", items: [["rear_camera", "Reversing camera"], ["camera_360", "360° camera"], ["parking_sensors", "Parking sensors"], ["park_assist", "Self parking"], ["lane_assist", "Lane assist"], ["blind_spot", "Blind spot monitor"], ["isofix", "ISOFIX child seat points"]] },
  { group: "Exterior", tone: "exterior", items: [["panoramic_roof", "Panoramic roof"], ["sunroof", "Sunroof"], ["led_lights", "LED headlights"], ["alloys", "Alloy wheels"], ["power_tailgate", "Electric tailgate"], ["tow_bar", "Tow bar"], ["privacy_glass", "Privacy glass"]] },
];

export type FeatureGroup = { group: string; tone: string; items: { key: string; label: string; icon: ReactNode }[] };

/** The car's features in their groups (empty groups left out), in the dealer kit's order. */
export function featureGroups(keys?: string[] | null): FeatureGroup[] {
  const has = new Set(keys ?? []);
  return FEATURE_GROUPS.map(({ group, tone, items }) => ({
    group,
    tone,
    items: items.filter(([k]) => has.has(k)).map(([key, label]) => {
      const Icon = ICONS[key];
      return { key, label, icon: <Icon size={17} strokeWidth={2} aria-hidden="true" /> };
    }),
  })).filter((g) => g.items.length > 0);
}

// What a maker adds to a pack's name for the bigger version of the same pack.
const STEP_UP = new Set(["pro", "professional", "plus", "premium", "ultimate"]);
type Pack = NonNullable<Vehicle["packs"]>[number];
const packWords = (name: string) => name.toLowerCase().replace(/\+/g, " plus ").split(/[^a-z0-9]+/).filter((w) => w && !/^pack(age)?s?$/.test(w));
const packScore = (p: Pack) => p.includes.length * 2 + (/\bpack(age)?\b/i.test(p.name) ? 1 : 0);

/** The packs worth naming: "M Sport" goes when there's an "M Sport Pro pack", and one listed twice shows once. */
export function shownPacks(car: Pick<Vehicle, "packs">): Pack[] {
  const packs = (car.packs ?? []).map((p) => ({ p, words: packWords(p.name) }));
  return packs.filter((a, i) => !packs.some((b, j) => {
    if (i === j || !a.words.length || !a.words.every((w, n) => b.words[n] === w)) return false;
    const extra = b.words.slice(a.words.length);
    if (extra.length) return extra.every((w) => STEP_UP.has(w));
    return packScore(b.p) > packScore(a.p) || (packScore(b.p) === packScore(a.p) && j < i);
  })).map((x) => x.p);
}

/** The line under a car's photo: its packs, then ticked features to make three. With neither, its body, fuel and gearbox. */
export function highlights(car: Pick<Vehicle, "packs" | "features" | "body" | "fuel" | "gearbox">): string {
  const packs = shownPacks(car).map((p) => p.name);
  const features = featureGroups(car.features).flatMap((g) => g.items.map((i) => i.label));
  const line = [...packs, ...features.slice(0, Math.max(0, 3 - packs.length))].join(" | ");
  return line || [car.body, car.fuel, car.gearbox].filter(Boolean).join(" · ");
}

/** The one pack shown on a car's photo: the one with the most in it. On a tie a named pack beats the trim, then the first listed. */
export function bestPack(car: Pick<Vehicle, "packs">): string | undefined {
  return shownPacks(car).sort((a, b) => packScore(b) - packScore(a))[0]?.name;
}
