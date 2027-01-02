// ACE's customer reviews, in the order shown. Real ones only, in the customer's own words: fake reviews are
// banned in the UK. Each list's section stays hidden until it has one.
export type Review = { name: string; stars: 1 | 2 | 3 | 4 | 5; text: string; service?: string }; // service: Autocare, what was done

/** Prestige Motors: the home page. */
export const HOME_REVIEWS: Review[] = [];

/** Autocare: its main page. */
export const AUTOCARE_REVIEWS: Review[] = [];
