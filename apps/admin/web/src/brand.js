// Each business's own logo and sign-in photo. Its colours are in styles.css, under [data-business].
import skhLogo from "./assets/logo-skh.png";
import aceLogo from "./assets/logo-ace.webp";
import skhPhoto from "./assets/signin-skh.webp";
import acePhoto from "./assets/signin-ace.webp";

const BRANDS = {
  skh: { name: "SKH Inc", logo: skhLogo, width: 600, height: 133, photo: skhPhoto },
  ace: { name: "ACE Prestige Motors", logo: aceLogo, width: 420, height: 174, photo: acePhoto },
};
export const brandOf = (key) => BRANDS[key] || null;

// Put the whole page in one business's colours; none goes back to the neutral ones.
export function wearBrand(key) {
  if (BRANDS[key]) document.documentElement.dataset.business = key;
  else delete document.documentElement.dataset.business;
}
