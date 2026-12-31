// The car's packs, as its page shows them.
import type { FeatureKey } from "@/shared/components/FeatureIcon";
import type { Pack } from "@/shared/lib/cars";

// The trims the dealer kit fills in (apps/admin/api/packs.py _TRIMS). A trim isn't a pack, so it's shown apart.
const TRIM = /^(M Sport( Pro| Plus| Shadow Edition)?|xLine|AMG Line( Night Edition)?( Premium)?( Plus| Executive)?|S line( Black Edition| Competition)?|Black Edition|Vorsprung|R-Line|R-Dynamic( HSE| SE| S)?|Autobiography|HSE( Dynamic)?|Vogue( SE)?|ST-Line( Vignale| X)?|Titanium( X)?|GT-Line( S)?|N Line|Monte Carlo|R-Design)$/i;

/** The car's trim (the first of its packs that is one), and its other packs. */
export function splitPacks(all: Pack[] = []): { trim?: Pack; packs: Pack[] } {
  const trim = all.find((p) => TRIM.test(p.name));
  return { trim, packs: all.filter((p) => p !== trim) };
}

// Words in a pack's contents -> the icon beside them. The first that fits wins, so the closer match comes first.
const ICONS: [RegExp, FeatureKey][] = [
  [/heated (front )?(windscreen|windshield)|quickclear/i, "heated_screen"], [/heated steering/i, "heated_wheel"],
  [/ventilated|cooled seat|seat ventilation/i, "ventilated_seats"], [/heated .*seats?|seat heating/i, "heated_seats"],
  [/memory/i, "memory_seats"], [/electric.*seats?|power.*seats?/i, "electric_seats"], [/sports? .*seats?|bucket seat|recaro/i, "sports_seats"],
  [/adaptive cruise|active cruise|distance control(?!.*park)|distronic/i, "adaptive_cruise"], [/cruise/i, "cruise"],
  [/paddle/i, "paddle_shift"], [/keyless|comfort access|smart key|push.?button start/i, "keyless"], [/climate|air con/i, "climate"],
  [/head.?up/i, "head_up"], [/virtual cockpit|live cockpit|digital (instrument|dash|cockpit|driver)/i, "digital_dash"],
  [/wireless.*charg|inductive charg/i, "wireless_charging"], [/carplay/i, "carplay"], [/android auto/i, "android_auto"], [/bluetooth/i, "bluetooth"],
  [/harman|olufsen|\bb&o\b|\bbose\b|burmester|meridian|bowers|\bnaim\b|\bjbl\b|mark levinson|sound system|speakers?\b/i, "premium_audio"],
  [/\bdab\b|digital (audio )?radio/i, "dab"], [/navigation|sat ?nav/i, "sat_nav"],
  [/360|surround view|area view|top view/i, "camera_360"], [/(rear(.?view)?|reversing|parking) camera/i, "rear_camera"],
  [/park(ing)? assist|self.?park|automatic parking/i, "park_assist"], [/parking (distance|sensor|aid)|park sensor|\bpdc\b/i, "parking_sensors"],
  [/lane (keep|assist|departure|change)/i, "lane_assist"], [/blind.?spot|side assist/i, "blind_spot"], [/isofix/i, "isofix"],
  [/panoram/i, "panoramic_roof"], [/sunroof|sliding roof|moonroof/i, "sunroof"], [/matrix|laser light|led .*(light|lamp)|headl(ight|amp)/i, "led_lights"],
  [/(electric|power(ed)?|automatic|hands.?free).*(tailgate|boot)/i, "power_tailgate"], [/tow ?bar|tow hitch|towing/i, "tow_bar"],
  [/privacy glass|tinted|sun protection glass/i, "privacy_glass"], [/exhaust/i, "sports_exhaust"], [/ambient|mood light/i, "ambient_lights"],
  [/alloy|\bwheels\b/i, "alloys"], [/leather|nappa/i, "leather"],
];
export const iconFor = (item: string): FeatureKey | undefined => ICONS.find(([rx]) => rx.test(item))?.[1];

export const pounds = (n: number) => `£${n.toLocaleString("en-GB")}`;
