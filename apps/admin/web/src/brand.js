// Each business's own logo and sign-in photo. Its colours are in styles.css, under [data-business].
import skhLogo from "./assets/logo-skh.png";
import aceLogo from "./assets/logo-ace.webp";
import aceLogoLight from "./assets/logo-ace-light.webp"; // dark letters, for a white ground
import skhPhoto from "./assets/signin-skh.webp";
import acePhoto from "./assets/signin-ace.webp";

const BRANDS = {
  skh: { name: "SKH Inc", logo: skhLogo, width: 600, height: 133, photo: skhPhoto },
  ace: { name: "ACE Prestige Motors", logo: aceLogo, logoLight: aceLogoLight, width: 420, height: 174, photo: acePhoto },
};
export const brandOf = (key) => BRANDS[key] || null;

// ACE's admin is dark or light, picked with the button in the top bar and kept per browser. The
// other business has one look, so data-theme (which ace.css hangs off) is only ever set for ACE.
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } };
export const currentTheme = () => (read("admin-theme") === "light" ? "light" : "dark");
export function setTheme(theme) {
  save("admin-theme", theme);
  document.documentElement.dataset.theme = theme;
}

// The name and icon it gets when it's added to a phone's Home Screen.
function link(rel, href) {
  const el = document.head.querySelector(`link[rel="${rel}"]`) || document.head.appendChild(Object.assign(document.createElement("link"), { rel }));
  if (el.getAttribute("href") !== href) el.setAttribute("href", href);
}

// Put the whole page in one business's colours; none goes back to the neutral ones.
export function wearBrand(key) {
  const root = document.documentElement;
  if (BRANDS[key]) root.dataset.business = key;
  else delete root.dataset.business;
  if (key === "ace") root.dataset.theme = currentTheme();
  else delete root.dataset.theme;
  save("admin-brand", BRANDS[key] ? key : "");
  if (BRANDS[key]) {
    link("manifest", `/admin/${key}.webmanifest`);
    link("apple-touch-icon", `/admin/icons/${key}-180.png`);
  }
}

// Before the server has said whose admin this is: the last one this browser had, so a dark page
// doesn't flash white while it loads.
export function wearLastBrand() {
  if (read("admin-brand") === "ace") wearBrand("ace");
}
