import { ACE_INSTAGRAM } from "@/lib/ace";
import { InstagramIcon } from "@/components/SocialIcons";
import type { Vehicle } from "@/lib/cars";

export type InstaPost = { image: string; url: string; alt: string };
const HANDLE = "@4c3prestigemotors";

// "Follow us on Instagram": two rows of square tiles that open the ACE Instagram.
// The tiles are our latest Instagram posts (from the backend's /api/instagram, each opening its post).
// With fewer than 6 posts (no token yet, or Instagram down) they fall back to photos of our own stock.
export default function InstagramGrid({ vehicles, posts }: { vehicles: Vehicle[]; posts?: InstaPost[] }) {
  const tiles: InstaPost[] = (posts && posts.length >= 6 ? posts : vehicles.flatMap((v) =>
    v.images.slice(0, 2).map((img) => ({ image: img.url, url: ACE_INSTAGRAM, alt: v.name }))
  )).filter((t) => t.image).slice(0, 16);
  if (tiles.length < 6) return null;
  return (
    <section className="ph-ig" aria-labelledby="insta-title">
      <a className="ph-ig-head" href={ACE_INSTAGRAM} target="_blank" rel="noopener noreferrer">
        <span className="ph-ig-avatar"><img src="/logos/ace-white.svg" alt="" /></span>
        <span>
          <h2 id="insta-title">Follow us on Instagram</h2>
          <span className="ph-ig-handle">{HANDLE}</span>
        </span>
      </a>
      <div className="ph-ig-grid">
        {tiles.map((t, i) => (
          <a key={i} className="ph-ig-tile" href={t.url} target="_blank" rel="noopener noreferrer" aria-label={`${t.alt} on Instagram`}>
            <img src={t.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
            <span className="ph-ig-ic"><InstagramIcon size={20} /></span>
          </a>
        ))}
      </div>
    </section>
  );
}
