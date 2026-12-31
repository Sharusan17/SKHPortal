// The features on the car page, in the dealer kit's groups. The keys match the dealer kit's
// tick-list (apps/admin/api/listings.py FEATURE_GROUPS); a key the website doesn't know is skipped.
import type { Vehicle } from "@/shared/lib/cars";
import type { FeatureKey } from "@/shared/components/FeatureIcon";

export const FEATURE_GROUPS: { group: string; items: [FeatureKey, string][] }[] = [
  { group: "Comfort", items: [["heated_seats", "Heated seats"], ["ventilated_seats", "Cooled seats"], ["heated_wheel", "Heated steering wheel"], ["leather", "Leather seats"], ["electric_seats", "Electric seats"], ["climate", "Climate control"], ["keyless", "Keyless entry and start"], ["cruise", "Cruise control"], ["adaptive_cruise", "Adaptive cruise control"], ["memory_seats", "Memory seats"], ["sports_seats", "Sports seats"], ["heated_screen", "Heated windscreen"], ["ambient_lights", "Ambient lighting"], ["paddle_shift", "Paddle shift"]] },
  { group: "Tech", items: [["sat_nav", "Sat nav"], ["carplay", "Apple CarPlay"], ["android_auto", "Android Auto"], ["bluetooth", "Bluetooth"], ["premium_audio", "Premium sound system"], ["wireless_charging", "Wireless phone charging"], ["head_up", "Head-up display"], ["digital_dash", "Digital dashboard"], ["dab", "Digital radio"]] },
  { group: "Safety and parking", items: [["rear_camera", "Reversing camera"], ["camera_360", "360° camera"], ["parking_sensors", "Parking sensors"], ["park_assist", "Self parking"], ["lane_assist", "Lane assist"], ["blind_spot", "Blind spot monitor"], ["isofix", "ISOFIX child seat points"]] },
  { group: "Exterior", items: [["panoramic_roof", "Panoramic roof"], ["sunroof", "Sunroof"], ["led_lights", "LED headlights"], ["alloys", "Alloy wheels"], ["power_tailgate", "Electric tailgate"], ["tow_bar", "Tow bar"], ["privacy_glass", "Privacy glass"], ["sports_exhaust", "Sports exhaust"]] },
];

// The order used to pick what shows first when the dealer hasn't: what buyers look for most.
const BEST: FeatureKey[] = [
  "panoramic_roof", "heated_seats", "leather", "carplay", "camera_360", "adaptive_cruise", "premium_audio", "head_up", "sunroof",
  "rear_camera", "ventilated_seats", "digital_dash", "ambient_lights", "sports_exhaust", "sports_seats", "memory_seats", "sat_nav",
  "keyless", "android_auto", "electric_seats", "wireless_charging", "alloys", "led_lights", "heated_wheel", "power_tailgate",
  "heated_screen", "paddle_shift", "blind_spot", "park_assist", "parking_sensors", "cruise", "climate", "lane_assist",
  "privacy_glass", "dab", "bluetooth", "tow_bar", "isofix",
];
export const SHOWN_FIRST = 10;

export type Feature = { key: FeatureKey; label: string };
export type FeatureGroup = { group: string; items: Feature[] };
type Featured = Pick<Vehicle, "features" | "featureInfo">;

/** The car's features in their groups (empty groups left out), in the dealer kit's order, naming its sound system and wheel size. */
export function featureGroups({ features, featureInfo }: Featured): FeatureGroup[] {
  const has = new Set(features ?? []);
  const audio = featureInfo?.audio;
  const named: Partial<Record<FeatureKey, string>> = {
    ...(audio ? { premium_audio: /sound|audio|system/i.test(audio) ? audio : `${audio} sound` } : {}),
    ...(featureInfo?.wheels ? { alloys: `${featureInfo.wheels}-inch alloy wheels` } : {}),
  };
  return FEATURE_GROUPS.map(({ group, items }) => ({
    group,
    items: items.filter(([key]) => has.has(key)).map(([key, label]) => ({ key, label: named[key] ?? label })),
  })).filter((g) => g.items.length > 0);
}

/** The features to show first: the dealer's own picks, then the best of the rest. */
export function shownFirst(car: Featured): Feature[] {
  const all = new Map(featureGroups(car).flatMap((g) => g.items.map((f) => [f.key as string, f] as const)));
  const order = new Set<string>([...(car.featureInfo?.top ?? []), ...BEST]);
  return [...order].flatMap((k) => all.get(k) ?? []).slice(0, SHOWN_FIRST);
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

/** The line under a car's photo: its packs, then its best features to make three. With neither, its body, fuel and gearbox. */
export function highlights(car: Pick<Vehicle, "packs" | "features" | "featureInfo" | "body" | "fuel" | "gearbox">): string {
  const packs = shownPacks(car).map((p) => p.name);
  const features = shownFirst(car).map((f) => f.label);
  const line = [...packs, ...features.slice(0, Math.max(0, 3 - packs.length))].join(" | ");
  return line || [car.body, car.fuel, car.gearbox].filter(Boolean).join(" · ");
}

/** The strip on a stock card: its two best features, then any pack its photo tag doesn't name. With nothing more to say, its body style. */
export function cardStrip(car: Pick<Vehicle, "packs" | "features" | "featureInfo" | "body">): string {
  const best = bestPack(car);
  const more = [...shownFirst(car).map((f) => f.label), ...shownPacks(car).map((p) => p.name).filter((n) => n !== best)];
  return more.slice(0, 2).join(" | ") || car.body;
}

/** The one pack shown on a car's photo: the one with the most in it. On a tie a named pack beats the trim, then the first listed. */
export function bestPack(car: Pick<Vehicle, "packs">): string | undefined {
  return shownPacks(car).sort((a, b) => packScore(b) - packScore(a))[0]?.name;
}
