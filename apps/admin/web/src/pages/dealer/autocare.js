// The services on ACE Autocare's pages, to tick on the Website page. The same ids and names as GROUPS in
// apps/web/sites/ace/autocare/services.ts (test_site_settings.py checks they match).
export const AUTOCARE = [
  { name: "Protect the paint", services: [
    ["ceramic", "Ceramic coating"],
    ["ppf-front", "Paint protection film, front end"],
    ["ppf-full", "Paint protection film, whole car"],
    ["glass", "Windscreen coating"],
  ] },
  { name: "Clean and restore", services: [
    ["valet", "Full valet"],
    ["interior", "Interior deep clean"],
    ["polish", "Machine polish"],
    ["leather", "Leather care"],
    ["headlights", "Headlight restoration"],
  ] },
  { name: "Service and repair", services: [
    ["servicing", "Full and interim servicing"],
    ["mot", "MOT preparation"],
    ["brakes", "Brakes"],
    ["diagnostics", "Warning lights and diagnostics"],
    ["suspension", "Suspension and steering"],
    ["tyres", "Tyres and alignment"],
    ["aircon", "Air conditioning"],
    ["inspect", "Check before you buy"],
  ] },
  { name: "Body and paint", services: [
    ["scratch", "Scratches and dents"],
    ["panel", "Panel painting"],
    ["accident", "Accident repair"],
    ["alloys", "Alloy wheel refurbishment"],
    ["calipers", "Caliper painting"],
  ] },
  { name: "Change the look", services: [
    ["wrap", "Full colour wrap"],
    ["partwrap", "Roof wraps and chrome delete"],
    ["tint", "Window tints"],
    ["kit", "Body kits and carbon parts"],
  ] },
  { name: "Upgrades", services: [
    ["remap", "Remapping"],
    ["exhaust", "Exhausts"],
    ["bigbrakes", "Brake upgrades"],
    ["coilovers", "Lowering and coilovers"],
  ] },
];
