// ACE Prestige Motors contact details, shared by the ACE pages.
export const ACE_PHONE = "07398 984736";
export const ACE_TEL = "tel:07398984736";
export const ACE_WA_NUMBER = "447398984736";
export const ACE_WHATSAPP = `https://wa.me/${ACE_WA_NUMBER}`;
export const ACE_EMAIL = "aceprestigemotors@outlook.com";
export const ACE_ADDRESS = "Unit E1 11, 17 Fowler Rd, Ilford, IG6 3UJ";

/** A WhatsApp link that opens a chat with the message already typed in. */
export const waWithText = (text: string) => `${ACE_WHATSAPP}?text=${encodeURIComponent(text)}`;

// TODO: swap in the real Facebook page when it is set up.
export const ACE_FACEBOOK = "https://www.facebook.com/";
export const ACE_INSTAGRAM = "https://www.instagram.com/4c3prestigemotors";
// Placeholders until the real TikTok and YouTube pages are set up.
export const ACE_TIKTOK = "https://www.tiktok.com/";
export const ACE_YOUTUBE = "https://www.youtube.com/";

/** Google Maps: directions to the showroom, and the embedded map. */
export const ACE_DIRECTIONS = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`ACE Prestige Motors, ${ACE_ADDRESS}`)}`;
export const ACE_MAP_EMBED = `https://maps.google.com/maps?q=${encodeURIComponent(ACE_ADDRESS)}&z=15&output=embed`;
