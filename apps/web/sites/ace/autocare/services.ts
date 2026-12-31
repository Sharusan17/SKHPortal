// ACE Autocare's services. Which ones show is ticked in the admin (Website page), by the ids below: keep them the
// same as AUTOCARE in apps/admin/web/src/pages/dealer/autocare.js. `img` is a photo in public/autocare-photos.

export type Service = { id: string; name: string; text: string; page?: string };
export type Group = { id: string; name: string; img: string; line: string; items: Service[] };

const s = (id: string, name: string, text: string, page?: string): Service => ({ id, name, text, page });

export const GROUPS: Group[] = [
  { id: "protect", name: "Protect the paint", img: "film", line: "Best done while the paint is still good, on a new car or right after a polish.", items: [
    s("ceramic", "Ceramic coating", "A hard, glossy layer that sheds water and makes washing easier.", "ceramic-coating"),
    s("ppf-front", "Paint protection film, front end", "Clear film on the bumper, bonnet, wings and mirrors, where stones hit.", "paint-protection-film"),
    s("ppf-full", "Paint protection film, whole car", "Clear film on every painted panel, in gloss or satin.", "paint-protection-film"),
    s("glass", "Windscreen coating", "Rain beads and clears, so you see better in bad weather."),
  ] },
  { id: "clean", name: "Clean and restore", img: "foam", line: "From a proper wash to bringing tired paint and leather back.", items: [
    s("valet", "Full valet", "Inside and out: safe wash, wheels, glass, carpets and trim.", "detailing"),
    s("interior", "Interior deep clean", "Seats, carpets, vents and headlining, with stains and smells treated.", "detailing"),
    s("polish", "Machine polish", "Takes out swirls and light scratches instead of hiding them.", "detailing"),
    s("leather", "Leather care", "Cleaned, fed and protected, with small marks touched in.", "detailing"),
    s("headlights", "Headlight restoration", "Clears yellow, cloudy lenses, which can also fail an MOT.", "detailing"),
  ] },
  { id: "service", name: "Service and repair", img: "workshop", line: "Keeping it running right, with the work explained before it starts.", items: [
    s("servicing", "Full and interim servicing", "Oil, filters, fluids and a full check over, to the maker’s schedule.", "servicing"),
    s("mot", "MOT preparation", "We go through the car first, so there are fewer surprises on the day.", "servicing"),
    s("brakes", "Brakes", "Pads, discs, fluid and calipers.", "servicing"),
    s("diagnostics", "Warning lights and diagnostics", "We find the cause of the fault before changing any parts.", "servicing"),
    s("suspension", "Suspension and steering", "Knocks, leaks, air suspension and worn arms or bushes.", "servicing"),
    s("tyres", "Tyres and alignment", "Tyres fitted, balanced and set straight.", "servicing"),
    s("aircon", "Air conditioning", "Leak check, re-gas and a clean for smelly vents.", "servicing"),
    s("inspect", "Check before you buy", "Found a car elsewhere? We look it over before you pay."),
  ] },
  { id: "body", name: "Body and paint", img: "booth", line: "From one kerbed wheel to a whole side.", items: [
    s("scratch", "Scratches and dents", "Small marks put right without painting the whole car.", "body-and-paint"),
    s("panel", "Panel painting", "Colour matched to your car and blended in.", "body-and-paint"),
    s("accident", "Accident repair", "Panels, bumpers and paint, with photos for your insurer.", "body-and-paint"),
    s("alloys", "Alloy wheel refurbishment", "Kerb marks repaired, then back to the original finish or a new one.", "body-and-paint"),
    s("calipers", "Caliper painting", "Cleaned, masked and painted in the colour you pick.", "body-and-paint"),
  ] },
  { id: "look", name: "Change the look", img: "wrap", line: "Different, and most of it can be undone when you sell.", items: [
    s("wrap", "Full colour wrap", "A new colour in gloss, satin or matte, with your own paint kept underneath.", "wraps-and-tints"),
    s("partwrap", "Roof wraps and chrome delete", "Black out the roof, badges and window trim.", "wraps-and-tints"),
    s("tint", "Window tints", "Rear glass as dark as you like. Front windows kept road legal.", "wraps-and-tints"),
    s("kit", "Body kits and carbon parts", "Splitters, diffusers, skirts and spoilers, fitted and painted.", "upgrades"),
  ] },
  { id: "upgrade", name: "Upgrades", img: "exhaust", line: "More sound, more grip, more go.", items: [
    s("remap", "Remapping", "Engine and gearbox software, set up for your car.", "upgrades"),
    s("exhaust", "Exhausts", "Sport and valved systems.", "upgrades"),
    s("bigbrakes", "Brake upgrades", "Bigger discs, better pads and braided lines.", "upgrades"),
    s("coilovers", "Lowering and coilovers", "Lower and firmer, set up to still be usable every day.", "upgrades"),
  ] },
];
export const SERVICES = GROUPS.flatMap((g) => g.items);
export const serviceName = (id: string) => SERVICES.find((x) => x.id === id)?.name ?? "";
