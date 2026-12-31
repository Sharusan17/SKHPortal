// The words on ACE Autocare's pages. The services themselves are in services.ts.
// Pictures are stock photos from Unsplash, in public/autocare-photos (not public/autocare, where the page addresses
// would hide them): swap a file there for ACE's own of the same name.
import { GROUPS, SERVICES } from "./services";

// Places on the car in the main page's picture: x and y are percentages of the photo (public/autocare-photos/hero.webp).
export const SPOTS: { id: string; x: number; y: number; left?: boolean; label: string; text: string; go: string[] }[] = [
  { id: "front", x: 30, y: 37, label: "Front end", text: "Stone chips land here first. Clear film takes the hit so the paint doesn’t.", go: ["ppf-front", "headlights"] },
  { id: "glass", x: 51, y: 36, label: "Glass", text: "Tints for heat and privacy, and a coating that clears the rain.", go: ["tint", "glass"] },
  { id: "cabin", x: 65.5, y: 45, label: "Cabin", text: "Leather, carpets and trim cleaned properly, right down to the vents.", go: ["interior", "leather"] },
  { id: "paint", x: 55, y: 58, label: "Paint", text: "Polish out the swirls first, then lock the shine in.", go: ["ceramic", "polish", "wrap"] },
  { id: "wheels", x: 37.2, y: 60.5, left: true, label: "Wheels and brakes", text: "Kerbed alloys, worn pads or a new colour for the calipers.", go: ["alloys", "brakes", "calipers"] },
  { id: "engine", x: 83, y: 53, label: "Engine and exhaust", text: "A service, a warning light or a bit more noise.", go: ["servicing", "diagnostics", "exhaust"] },
];

/** `id`: only asked while ACE offers that service */
export type Faq = [question: string, answer: string, id?: string][];
export type Column = { name: string; sub: string; items: string[]; on?: boolean; id?: string; book?: string };
export type Section =
  | { kind: "compare"; title: string; lead: string; heads: string[]; cols: { name: string; cells: string[]; on?: boolean }[] }
  | { kind: "columns"; title: string; lead: string; stairs?: boolean; cols: Column[] }
  | { kind: "steps"; title: string; lead: string; items: [img: string, title: string, text: string][] }
  | { kind: "pick"; title: string; id: string; items: { label: string; hint: string; name: string; list: string[]; note: string }[] }
  | { kind: "keep"; title: string; img: string; alt: string; list: string[]; id: string; book: string }
  | { kind: "jobs"; title: string; items: [img: string, id: string, title: string, text: string][] };

export type Page = {
  slug: string; name: string; h1: string; intro: string; img: string; alt: string; right?: boolean;
  /** the services this page is about: it goes when ACE offers none of them */
  ids: string[]; book: string;
  meta: string;
  sections: Section[];
  faqTitle: string; faq: Faq;
};

/** Interim or full: on the servicing page and every make's page. */
export const DUE: Section = { kind: "columns", title: "Which service is due?", lead: "Your service book or the car’s own screen will tell you. If you’re not sure, send us the reg and mileage.", cols: [
  { name: "Interim service", sub: "For between full services, or if you do a lot of miles.", items: ["Engine oil and filter", "Fluid levels topped up", "Brakes and tyres checked", "Lights, wipers and battery checked"], id: "servicing", book: "Book an interim service" },
  { name: "Full service", sub: "Everything in the interim, and the jobs that keep it healthy.", items: ["Air and cabin filters", "Fuel filter or spark plugs, if they’re due", "Brake fluid, if it’s due", "Steering and suspension check", "Scan for stored faults"], on: true, id: "servicing", book: "Book a full service" },
] };

export const PAGES: Page[] = [
  {
    slug: "ceramic-coating", name: "Ceramic coating", h1: "Ceramic coating", img: "polish", alt: "Polishing the bonnet of a dark car", right: true,
    intro: "A hard, clear layer that bonds to your paint. Water runs off, dirt lets go, and the shine stays for years instead of weeks.",
    ids: ["ceramic"], book: "Book it in",
    meta: "Ceramic coating in Ilford from ACE Autocare: machine polished first, then coated by hand. See how it compares with wax and paint protection film.",
    sections: [
      { kind: "compare", title: "Wax, coating or film?", lead: "They do different jobs. Lots of people have film on the front and coating everywhere else.",
        heads: ["Best for", "How long it lasts", "Stops chips and scratches?", "Price"], cols: [
          { name: "Wax", cells: ["A quick shine for a show or a sale", "Weeks to a few months", "No", "Lowest cost"] },
          { name: "Ceramic coating", cells: ["Lasting gloss and easy washing", "Years, if it’s looked after", "Only light wash marks", "In the middle"], on: true },
          { name: "Paint protection film", cells: ["Stopping stone chips", "Years. A damaged panel can be redone", "Yes, that’s its job", "Highest cost"] },
        ] },
      { kind: "steps", title: "Most of the work is before the coating", lead: "It locks in whatever is underneath, so the paint has to be right first.", items: [
        ["wash", "Wash and strip", "Dirt, tar and old wax come off safely."],
        ["machine", "Machine polish", "Swirls and light scratches are polished out."],
        ["cloth", "Coat", "The coating goes on by hand, one panel at a time."],
        ["inspect", "Check and cure", "We check it under bright lights, then leave it to harden."],
      ] },
      { kind: "pick", title: "Which sounds like your car?", id: "ceramic", items: [
        { label: "It’s new, or nearly new", hint: "Protect it before the marks start", name: "New car", list: ["Safe wash and decontamination", "Light polish for any delivery marks", "Coating on all paintwork", "Coating on the wheels"], note: "Goes well with film on the front end." },
        { label: "I drive it every day", hint: "It has swirls and a few scratches", name: "Daily driver", list: ["Safe wash and decontamination", "Machine polish to take out most swirls", "Coating on all paintwork", "Windscreen coating"], note: "Deeper scratches may need touching in. We’ll show you which." },
        { label: "It’s my pride and joy", hint: "I want it as close to perfect as it gets", name: "Show car", list: ["Safe wash and decontamination", "Several stages of machine polishing", "Coating on paint, wheels, glass and trim", "Leather and cabin protection"], note: "Takes the longest, so book ahead." },
      ] },
      { kind: "keep", title: "Keeping it that way", img: "foam", alt: "Black car covered in snow foam", id: "valet", book: "Book a safe wash",
        list: ["Use two buckets and a soft mitt", "Pick a shampoo without wax in it", "Rinse bird mess off the same day", "Stay away from brush car washes"] },
    ],
    faqTitle: "Straight answers", faq: [
      ["Does it stop scratches and stone chips?", "No. It helps against light wash marks, but it’s far too thin to stop a stone. For that you want paint protection film, and the two work well together."],
      ["Do I still need to wash the car?", "Yes, but it’s quicker. Dirt doesn’t stick as hard, so it comes off with less rubbing."],
      ["Is it worth it on an older car?", "Yes, if the paint is sound. We polish it first, because the coating locks in whatever is underneath."],
      ["Can I wash it straight after?", "Keep it dry for the first day and leave shampoo for about a week, while the coating hardens."],
    ],
  },
  {
    slug: "paint-protection-film", name: "Paint protection film", h1: "Paint protection film", img: "film", alt: "Fitting clear film around a headlight", right: true,
    intro: "A clear, tough film over your paint. Stones hit the film instead, and most people will never know it’s there.",
    ids: ["ppf-front", "ppf-full"], book: "Book it in",
    meta: "Paint protection film in Ilford from ACE Autocare. Front end or whole car, in gloss or satin, to stop stone chips reaching your paint.",
    sections: [
      { kind: "columns", title: "How much should you cover?", lead: "Most damage happens at the front, so that’s where most people start.", cols: [
        { name: "Front end", sub: "The parts that take the stones.", items: ["Front bumper", "Bonnet and wings", "Headlights", "Door mirrors"], on: true, id: "ppf-front", book: "Book the front end" },
        { name: "Whole car", sub: "Every painted panel, protected.", items: ["Everything in the front end", "Doors, sills and rear", "Gloss, or satin for a new look", "Best on a new car"], id: "ppf-full", book: "Book the whole car" },
      ] },
      { kind: "steps", title: "How it goes on", lead: "Film shows up anything trapped under it, so clean paint matters most.", items: [
        ["wash", "Deep clean", "Every bit of grit and tar comes off."],
        ["machine", "Polish", "Marks are polished out, because film will seal them in."],
        ["ppf", "Fit", "The film is laid wet, stretched to shape and squeezed flat."],
        ["inspect", "Check the edges", "We look over every edge and corner under bright lights."],
      ] },
      { kind: "keep", title: "Looking after film", img: "wash", alt: "Rinsing a dark car by hand", id: "valet", book: "Book a safe wash",
        list: ["Leave it a week before the first wash", "Keep a jet wash well back from the edges", "Wipe off bird mess and fuel quickly", "Light marks can fade with warmth"] },
    ],
    faqTitle: "Film questions", faq: [
      ["Can you see it?", "Hardly. Up close you may spot an edge where a panel can’t be wrapped round. We’ll show you where those will be."],
      ["Does it come off?", "Yes. It’s made to be removed, and sound factory paint underneath isn’t harmed."],
      ["Can I have ceramic coating too?", "Yes. The coating goes on top of the film and makes it easier to wash.", "ceramic"],
      ["What if one panel gets damaged?", "We replace the film on that panel. The rest stays as it is."],
    ],
  },
  {
    slug: "detailing", name: "Detailing", h1: "Detailing", img: "seat", alt: "Tan leather car seat", right: true,
    intro: "A proper clean, inside and out, done by hand. Then we fix what washing alone can’t.",
    ids: ["valet", "interior", "polish", "leather", "headlights"], book: "Book it in",
    meta: "Car detailing in Ilford from ACE Autocare: full valets, interior deep cleans, machine polishing, leather care and headlight restoration.",
    sections: [
      { kind: "columns", title: "Inside, outside or both", lead: "Tell us how the car is used and we’ll say which one makes sense.", cols: [
        { name: "Full valet", sub: "The whole car, clean again.", items: ["Safe hand wash and dry", "Wheels, arches and door shuts", "Carpets and seats vacuumed", "Glass and trim cleaned"], on: true, id: "valet", book: "Book a valet" },
        { name: "Interior deep clean", sub: "For spills, pets and years of use.", items: ["Seats and carpets shampooed", "Stains and smells treated", "Vents, buttons and seams", "Headlining spot cleaned"], id: "interior", book: "Book the interior" },
        { name: "Machine polish", sub: "For paint that’s lost its shine.", items: ["Wash and decontamination", "Swirls polished out", "Light scratches reduced", "Finished with protection"], id: "polish", book: "Book a polish" },
      ] },
      { kind: "jobs", title: "The details", items: [
        ["seat", "leather", "Leather care", "Cleaned, fed and protected. Small marks can be touched in."],
        ["rrl", "headlights", "Cloudy headlights", "Sanded clear and sealed, so you see further at night."],
        ["polish", "ceramic", "Ceramic coating", "Lock the shine in once the paint is right."],
        ["cloth", "glass", "Windscreen coating", "Rain beads up and blows away."],
      ] },
    ],
    faqTitle: "Good to know", faq: [
      ["Can you get every stain out?", "Most, not all. Old dye and bleach marks can be permanent. We’ll tell you what to expect before we start."],
      ["What’s the difference between a valet and a polish?", "A valet cleans the car. A polish removes a very fine layer of lacquer to take the scratches away."],
      ["Do I need to empty the car first?", "Please take out anything personal or valuable, and child seats if you can."],
    ],
  },
  {
    slug: "servicing", name: "Servicing and repair", h1: "Servicing and repair", img: "workshop", alt: "Mechanic working on a Mercedes in a workshop",
    intro: "Servicing, MOT preparation, brakes, tyres and warning lights. We explain what’s needed and what can wait.",
    ids: ["servicing", "mot", "brakes", "diagnostics", "suspension", "tyres", "aircon"], book: "Book it in",
    meta: "Car servicing and repair in Ilford from ACE Autocare: full and interim services, MOT preparation, brakes, diagnostics, suspension, tyres and air conditioning.",
    sections: [
      DUE,
      { kind: "jobs", title: "Something not right?", items: [
        ["diag", "diagnostics", "Warning light on", "We read the fault, then test to find the cause."],
        ["brake", "brakes", "Squealing or grinding", "Usually worn pads. Grinding means get it looked at now."],
        ["lift", "suspension", "Knocks over bumps", "Worn arms, bushes or links. We find which."],
        ["tyre", "tyres", "Pulling to one side", "Tyres and alignment checked together."],
        ["rrin", "aircon", "Weak or smelly air con", "Leak check first, then a re-gas and clean."],
        ["oil", "mot", "MOT coming up", "We go through it first and fix what would fail."],
      ] },
    ],
    faqTitle: "Servicing questions", faq: [
      ["Will this affect my manufacturer’s warranty?", "In the UK you don’t have to use the main dealer. Your warranty stays in place as long as the service follows the maker’s schedule and uses the right parts. Keep the invoice as proof."],
      ["What if you find something else?", "We stop, send you a photo and a price, and wait for your answer."],
      ["Can I drive with a warning light on?", "Red means stop as soon as it’s safe. Amber means get it checked soon. If you’re not sure, call us."],
    ],
  },
  {
    slug: "wraps-and-tints", name: "Wraps and tints", h1: "Wraps and tints", img: "tint", alt: "Side windows of a black car", right: true,
    intro: "A new colour, a blacked-out roof or darker glass. Your own paint stays safe underneath.",
    ids: ["wrap", "partwrap", "tint"], book: "Book it in",
    meta: "Car wraps and window tints in Ilford from ACE Autocare: full colour changes, roof wraps, chrome delete and road-legal window tints.",
    sections: [
      { kind: "columns", title: "How far do you want to go?", lead: "Start small if you’re not sure. You can always add more later.", cols: [
        { name: "Tints", sub: "Privacy and less heat.", items: ["Rear glass in the shade you like", "Front windows kept legal", "Blocks most UV light"], id: "tint", book: "Book tints" },
        { name: "Part wrap", sub: "Small changes, big difference.", items: ["Black roof", "Chrome delete", "Badges and mirrors", "Grille and trim"], id: "partwrap", book: "Book a part wrap" },
        { name: "Full wrap", sub: "A different car.", items: ["Gloss, satin or matte", "Bumpers and mirrors included", "Can be removed when you sell"], on: true, id: "wrap", book: "Book a full wrap" },
      ] },
      { kind: "keep", title: "What’s legal on the road", img: "wrap", alt: "Fitting blue vinyl to a car", id: "tint", book: "Ask about tints",
        list: ["Front side windows must let in at least 70% of light", "The windscreen must let in at least 75%", "Rear windows can be as dark as you like", "Tell your insurer about any wrap or tint"] },
    ],
    faqTitle: "Wrap questions", faq: [
      ["Do I need to tell the DVLA?", "Yes, if the car’s main colour changes. You update the colour on your V5C logbook, and it’s free."],
      ["Will it damage my paint?", "Not if the paint is sound. Film can lift paint that’s already peeling or was badly resprayed, so we check first."],
      ["How do I wash it?", "By hand, with a soft mitt. Avoid brush car washes, and keep a jet wash back from the edges."],
      ["Do the legal limits apply to older cars?", "For cars first used before 1 April 1985 the windscreen limit is 70%, the same as the front side windows."],
    ],
  },
  {
    slug: "body-and-paint", name: "Body and paint", h1: "Body and paint", img: "booth", alt: "Car masked up in a paint booth", right: true,
    intro: "Scratches, dents, kerbed wheels and accident repairs. We use the smallest repair that does the job.",
    ids: ["scratch", "panel", "accident", "alloys", "calipers"], book: "Book it in",
    meta: "Car body and paint repair in Ilford from ACE Autocare: scratches, dents, panel painting, accident repair, alloy wheel refurbishment and caliper painting.",
    sections: [
      { kind: "jobs", title: "What needs fixing?", items: [
        ["inspect", "scratch", "Scratches and dents", "If your nail doesn’t catch in it, it may polish out."],
        ["booth", "panel", "Panel painting", "Mixed to match your paint as it is now, not when it was new."],
        ["workshop", "accident", "Accident repair", "We take photos before, during and after for your insurer."],
        ["wheel", "alloys", "Kerbed alloys", "Repaired and refinished in the original colour or a new one."],
        ["brake", "calipers", "Caliper painting", "Any colour, in heat-resistant paint."],
      ] },
      { kind: "steps", title: "How a paint repair works", lead: "The painting is the quick part. Getting ready for it takes the time.", items: [
        ["inspect", "Look closely", "We check how deep the damage goes."],
        ["machine", "Prepare", "The area is repaired, filled and sanded smooth."],
        ["booth", "Paint", "Colour, then lacquer, in a clean booth."],
        ["polish", "Blend and polish", "The new paint is polished to match the panels around it."],
      ] },
    ],
    faqTitle: "Repair questions", faq: [
      ["Can I choose who repairs my car after an accident?", "Usually, yes. Ask your insurer first, because some charge a higher excess if you don’t use their own repairer."],
      ["Will the new paint match?", "We match it to your car as it is today and blend it into the next panel, so you shouldn’t see a line."],
      ["Can you tell me a price from photos?", "A rough one. We give the real price once we’ve seen the car."],
    ],
  },
  {
    slug: "upgrades", name: "Upgrades", h1: "More sound. More grip. More go.", img: "exhaust", alt: "Twin sport exhaust tips",
    intro: "Upgrades that suit your car and how you use it, fitted and set up by us.",
    ids: ["remap", "exhaust", "bigbrakes", "coilovers", "kit"], book: "Talk about your car",
    meta: "Car upgrades in Ilford from ACE Autocare: remapping, sport exhausts, brake upgrades, coilovers, body kits and carbon parts, with Stage 1, 2 and 3 explained.",
    sections: [
      { kind: "columns", stairs: true, title: "What the stages mean", lead: "You’ll hear Stage 1, 2 and 3 a lot. Each one builds on the last, and most road cars are best left at Stage 1.", cols: [
        { name: "Stage 1", sub: "Software only. The car keeps its standard parts.", items: ["Engine remap", "Health check first"], id: "remap" },
        { name: "Stage 2", sub: "Software, plus parts that help the engine breathe.", items: ["Everything in Stage 1", "Intake and intercooler", "Sport exhaust"], id: "remap" },
        { name: "Stage 3", sub: "A proper build, planned around your car.", items: ["Everything in Stage 2", "Bigger turbo", "Fuel system upgrades", "Clutch or gearbox work, and brakes to match"], id: "remap" },
      ] },
      { kind: "jobs", title: "Pick your upgrade", items: [
        ["exhaust", "exhaust", "Exhausts", "Sport systems, including valved ones: quiet on your street, loud when you want it."],
        ["turbo", "remap", "Remapping", "Smoother pull and sharper gear changes."],
        ["brake", "bigbrakes", "Brakes", "Shorter, steadier stops. Do this before adding power."],
        ["wheel", "coilovers", "Lowering and suspension", "The right height, without rubbing."],
        ["carbon", "kit", "Carbon and body kits", "Splitters, diffusers and bonnets."],
        ["diag", "diagnostics", "Health check", "We check the car over before we change anything."],
      ] },
    ],
    faqTitle: "Before you upgrade", faq: [
      ["Do I need to tell my insurer?", "Yes, always, before you drive it. A remap, exhaust, wheels or lowered suspension all count as changes to the car, and not telling them can cancel your cover."],
      ["Will it still pass its MOT?", "It should, if it’s done properly. We won’t remove catalytic converters or particulate filters, because that isn’t legal on the road."],
      ["Will it affect my warranty?", "It can. If the car is still under the maker’s warranty, talk to us before you decide."],
    ],
  },
];

/** One page per make in ACE's logo strip. `jobs` are what each page leads with. */
export type Make = {
  slug: string; make: string; img: string; alt: string; right?: boolean; intro: string; models: string[];
  jobs: [img: string, id: string, title: string, text: string][]; faq: Faq;
};
const NOT_LISTED: Faq[number] = ["My model isn’t listed. Can you help?", "Most likely. Send us the reg and tell us what it needs."];
const HISTORY: Faq[number] = ["Will you stamp the service book?", "Yes, if it has a paper one. You also get an invoice listing what was done, which is worth keeping when you sell."];
const ONE_VISIT: Faq[number] = ["Can you do bodywork and a service in one visit?", "Yes. Tell us everything you want done and we’ll plan it as one booking."];

export const MAKES: Make[] = [
  { slug: "rolls-royce", make: "Rolls-Royce", img: "polish", alt: "Hand polishing dark paintwork", right: true,
    intro: "Quiet, careful work on cars that deserve it: paint, leather and wood treated by hand.",
    models: ["Phantom", "Ghost", "Cullinan", "Wraith", "Dawn"],
    jobs: [["seat", "leather", "Leather and trim", "Soft hides and lambswool cleaned with the right products."], ["machine", "polish", "Paint correction", "Large, dark panels show every swirl. We take them out."], ["ppf", "ppf-full", "Paint protection film", "Clear cover for paint that’s hard to match."], ["cloth", "ceramic", "Ceramic coating", "Less rubbing at every wash."]],
    faq: [ONE_VISIT, NOT_LISTED] },
  { slug: "ferrari", make: "Ferrari", img: "ferrari", alt: "Ferrari wheel with a yellow brake caliper",
    intro: "Low noses, wide wheels and paint that marks easily. We protect it before the road gets to it.",
    models: ["Roma", "Portofino", "488", "F8", "296", "SF90"],
    jobs: [["film", "ppf-front", "Front end film", "A low nose meets every stone. Film takes the hit."], ["ferrari", "calipers", "Calipers and wheels", "Brake dust cleaned off, colours brought back."], ["machine", "polish", "Paint correction", "Swirls out, depth back in the colour."], ["seat", "interior", "Cabin care", "Leather and Alcantara cleaned the right way."]],
    faq: [["Is it safe to lift or load a car this low?", "Tell us the model when you book, so we can plan how it comes in."], NOT_LISTED] },
  { slug: "lamborghini", make: "Lamborghini", img: "ppf", alt: "Fitting clear film to a dark purple panel", right: true,
    intro: "Sharp edges and bold colours. Wrapped, filmed and polished with the time it needs.",
    models: ["Urus", "Huracán", "Aventador", "Gallardo"],
    jobs: [["wrap", "wrap", "Colour wraps", "Satin, matte or gloss, and back to standard when you like."], ["film", "ppf-front", "Front end film", "Clear film on the parts that take the stones."], ["exhaust", "exhaust", "Exhausts", "Valved systems you can turn down for the neighbours."], ["cloth", "ceramic", "Ceramic coating", "Works on matte paint too, with the right product."]],
    faq: [["Can you look after matte paint?", "Yes. Matte paint can’t be polished, so we clean and protect it with products made for it."], NOT_LISTED] },
  { slug: "bentley", make: "Bentley", img: "seat", alt: "Quilted tan leather seat", right: true,
    intro: "Big, comfortable and full of leather. We keep the cabin fresh and the ride smooth.",
    models: ["Continental GT", "Flying Spur", "Bentayga", "Mulsanne"],
    jobs: [["seat", "leather", "Leather care", "Cleaned, fed and protected from dye off your jeans."], ["lift", "suspension", "Air suspension", "Sitting low or a warning on the dash? We’ll check it."], ["machine", "polish", "Paint correction", "Swirls out of long, flat panels."], ["workshop", "servicing", "Servicing", "Done to the maker’s schedule."]],
    faq: [HISTORY, NOT_LISTED] },
  { slug: "porsche", make: "Porsche", img: "hero", alt: "Black Porsche 911 in a dark studio",
    intro: "Weekend 911 or everyday Macan, looked after the way you’d do it yourself.",
    models: ["911", "Cayenne", "Macan", "Panamera", "Boxster", "Cayman"],
    jobs: [["wheel", "brakes", "Brakes", "Pads, discs and fluid, for the road or a track day."], ["film", "ppf-front", "Front end film", "Bumper, bonnet and the arches behind the wheels."], ["workshop", "servicing", "Servicing", "Done to the maker’s schedule, with an invoice for the file."], ["carbon", "ceramic", "Ceramic coating", "Paint, wheels and carbon parts."]],
    faq: [HISTORY, ["Can you set it up for track days?", "Yes. Start with brake fluid, pads and tyres. We’ll go from there."], NOT_LISTED] },
  { slug: "range-rover", make: "Range Rover", img: "rr", alt: "Black Range Rover in a detailing bay",
    intro: "Servicing, air suspension, bodywork and detailing for Range Rover and Land Rover, all in one place.",
    models: ["Range Rover", "Sport", "Velar", "Evoque", "Defender", "Discovery"],
    jobs: [["lift", "suspension", "Air suspension", "Sitting low, leaning, or a suspension warning on the dash."], ["diag", "diagnostics", "Warning lights", "We find the cause before we change a part."], ["rrl", "ppf-front", "Front end film", "That big flat nose collects stone chips."], ["rrin", "interior", "Family-proof cabins", "Mud, crumbs and dog hair, gone."], ["brake", "brakes", "Brakes", "Heavy cars wear pads and discs faster."], ["def", "partwrap", "Black pack looks", "Chrome delete and a black roof, Defender included."]],
    faq: [["My Range Rover sits low on one corner. Is that serious?", "It usually means the air suspension is losing air. Get it looked at soon, because the pump can wear out trying to keep up."], ONE_VISIT, NOT_LISTED] },
  { slug: "mercedes-benz", make: "Mercedes-Benz", img: "mercedes", alt: "Outline of a Mercedes in the dark",
    intro: "From an A-Class service to an AMG brake job, with the reasons explained.",
    models: ["A-Class", "C-Class", "E-Class", "S-Class", "GLC", "GLE", "G-Class", "AMG"],
    jobs: [["workshop", "servicing", "Servicing", "Service A or Service B, to the maker’s schedule."], ["diag", "diagnostics", "Warning lights", "We test before we replace."], ["wheel", "alloys", "Kerbed alloys", "Repaired and refinished, diamond cut included."], ["tint", "tint", "Window tints", "Darker at the back, legal at the front."]],
    faq: [["What’s the difference between Service A and Service B?", "A is the smaller one: oil, filter and checks. B adds more, such as the cabin filter and brake fluid when they’re due."], HISTORY, NOT_LISTED] },
  { slug: "audi", make: "Audi", img: "audi", alt: "Dark green Audi RS6 in a showroom",
    intro: "A3 to RS6: serviced, sorted and made to look the way you want.",
    models: ["A3", "A4", "A5", "A6", "Q5", "Q7", "Q8", "RS models"],
    jobs: [["workshop", "servicing", "Servicing", "Engine and gearbox oil when each is due."], ["turbo", "remap", "Remapping", "Popular on turbo models. We check the car first."], ["def", "partwrap", "Black trim", "Chrome delete, badges and roof."], ["wheel", "alloys", "Kerbed alloys", "Repaired and refinished."]],
    faq: [["Does an S tronic gearbox need servicing?", "Many do, at set mileages. Send us the reg and we’ll check what yours needs."], HISTORY, NOT_LISTED] },
  { slug: "bmw", make: "BMW", img: "bmw", alt: "Front of a grey BMW M4",
    intro: "1 Series to M cars. Serviced on time, fixed properly and upgraded if you like.",
    models: ["1 Series", "3 Series", "4 Series", "5 Series", "X3", "X5", "M cars"],
    jobs: [["oil", "servicing", "Servicing", "Oil and filters, and a proper check over."], ["m4", "remap", "Remapping", "More pull, once we know the engine is healthy."], ["exhaust", "exhaust", "Exhausts", "A better sound without the drone."], ["film", "headlights", "Headlights", "Cloudy lenses made clear again."]],
    faq: [["The car tells me when a service is due. Can I wait for that?", "You can, but lots of owners change the oil sooner, especially with short trips. We’ll tell you what suits your miles."], HISTORY, NOT_LISTED] },
];

export const MAIN_FAQ: Faq = [
  ["How much will it cost?", "It depends on the car and its condition, so we look first and give you a price before any work starts. Send a few photos with your booking for a rough idea."],
  ["Does my car have to be a prestige car?", "No. We look after everyday cars with the same care."],
  ["How long will you need the car?", "A valet or service is usually done in a day. Coatings, film and wraps take longer because they need time to set. We’ll tell you when you book."],
  ["Do I pay when I book?", "No. Booking online is a request. We ring you to agree the time and the price first."],
];

const home = "/autocare";
export const bookPath = (id?: string) => `${home}/book${id ? `?service=${id}` : ""}`;
export const pagePath = (slug = "") => home + (slug && `/${slug}`);

/** What ACE offers right now, with the services switched off in the admin left out. */
export function offered(hidden: string[]) {
  const has = (id: string) => !hidden.includes(id) && SERVICES.some((x) => x.id === id);
  const jobs = <T extends { jobs: Make["jobs"] }>(m: T) => ({ ...m, jobs: m.jobs.filter((j) => has(j[1])) });
  return {
    has,
    groups: GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => has(i.id)) })).filter((g) => g.items.length),
    pages: PAGES.filter((p) => p.ids.some(has)),
    makes: MAKES.map(jobs).filter((m) => m.jobs.length),
    spots: SPOTS.map((x) => ({ ...x, go: x.go.filter(has) })).filter((x) => x.go.length),
  };
}

/** Title and description of each address under /autocare; null when there is no such page (or nothing left on it). */
export function pageInfo(slug: string, hidden: string[]): { title: string; description: string } | null {
  const now = offered(hidden);
  if (!now.groups.length) return null;
  if (!slug) return { title: "ACE Autocare | Detailing, servicing and upgrades in Ilford", description: "Detailing, paint protection, servicing, bodywork and upgrades in Ilford from ACE Prestige Motors. Pick what your car needs and book it in online." };
  if (slug === "services") return { title: "All services | ACE Autocare, Ilford", description: "Every ACE Autocare service in one list, from a full valet to paint protection film, servicing and body repairs. Search it and book in online." };
  if (slug === "book") return { title: "Book your car in | ACE Autocare, Ilford", description: "Book your car in with ACE Autocare in Ilford. Send your reg, what you’d like done and a day that suits, and we’ll ring to confirm." };
  const page = now.pages.find((p) => p.slug === slug);
  if (page) return { title: `${page.name} in Ilford | ACE Autocare`, description: page.meta };
  const make = now.makes.find((m) => m.slug === slug);
  if (make) return { title: `${make.make} care and servicing in Ilford | ACE Autocare`, description: `${make.intro} Book your ${make.make} in with ACE Autocare in Ilford.` };
  return null;
}
