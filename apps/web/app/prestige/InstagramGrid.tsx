"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useAce } from "@/components/AceSettingsProvider";
import { InstagramIcon } from "@/components/SocialIcons";

export type InstaPost = {
  id: string;
  image: string;
  images: string[];
  url: string;
  caption: string;
  fullCaption: string;
  takenAt: string | null;
  likes: number | null;
  comments: number | null;
};

const HANDLE = "@4c3prestigemotors";
const NAME = "ACE Prestige Motors";
const MAX = 9; // one big post plus up to eight smaller ones

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

function Avatar({ size }: { size: number }) {
  return (
    <span className="ig-avatar" style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logos/ace-logo.webp" alt="" width={420} height={174} loading="lazy" decoding="async" />
    </span>
  );
}

// "Follow us on Instagram": our real posts only, as a mosaic: the newest post large (two rows tall) beside
// two rows of smaller ones. We keep an odd count (1 + 2 per column) so the two rows always end level.
// Hovering a post shows its caption with our logo; clicking opens it in a pop-up with the full caption.
export default function InstagramGrid({ posts = [] }: { posts?: InstaPost[] }) {
  const { instagram: ACE_INSTAGRAM } = useAce();
  const real = posts.filter((p) => p.image).slice(0, MAX);
  const tiles = real.length >= 3 ? real.slice(0, 1 + 2 * Math.floor((real.length - 1) / 2)) : real;
  const mosaic = tiles.length >= 3;
  const [open, setOpen] = useState<number | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

  const close = useCallback(() => {
    setOpen(null);
    opener.current?.focus();
  }, []);

  return (
    <section className="ph-ig" aria-labelledby="insta-title">
      <a className="ph-ig-head" href={ACE_INSTAGRAM} target="_blank" rel="noopener noreferrer">
        <span className="ph-ig-avatar">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logos/ace-logo.webp" alt="" width={420} height={174} loading="lazy" decoding="async" />
        </span>
        <span>
          <h2 id="insta-title">Follow us on Instagram</h2>
          <span className="ph-ig-handle">{HANDLE}</span>
        </span>
      </a>
      {tiles.length > 0 && (
        <div
          className={`ph-ig-grid${mosaic ? " mosaic" : ""}`}
          data-count={tiles.length}
          style={mosaic ? ({ "--ig-cols": 2 + (tiles.length - 1) / 2 } as CSSProperties) : undefined}
        >
          {tiles.map((t, i) => (
            <button
              key={t.id}
              type="button"
              className="ph-ig-tile"
              onClick={(e) => { opener.current = e.currentTarget; setOpen(i); }}
              aria-label={`Open Instagram post: ${t.caption || NAME}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="ph-ig-blur" src={t.image} alt="" loading="lazy" referrerPolicy="no-referrer" aria-hidden="true" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="ph-ig-img" src={t.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
              {t.images.length > 1 && <span className="ph-ig-multi" aria-hidden="true" />}
              <span className="ph-ig-hover" aria-hidden="true">
                {t.caption && <span className="ph-ig-cap">{t.caption}</span>}
                <span className="ph-ig-by"><Avatar size={22} /><span>{NAME}</span><InstagramIcon size={16} /></span>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="ph-ig-cta">
        <a className="ph-ig-follow" href={ACE_INSTAGRAM} target="_blank" rel="noopener noreferrer">
          <InstagramIcon size={18} /> Follow on Instagram
        </a>
      </div>
      {open !== null && tiles[open] && (
        <PostModal
          posts={tiles}
          index={open}
          onIndex={setOpen}
          onClose={close}
        />
      )}
    </section>
  );
}

function PostModal({ posts, index, onIndex, onClose }: {
  posts: InstaPost[]; index: number; onIndex: (i: number) => void; onClose: () => void;
}) {
  const post = posts[index];
  const [pic, setPic] = useState(0);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const touchX = useRef<number | null>(null);
  const many = posts.length > 1;
  const album = post.images.length > 1;

  useEffect(() => setPic(0), [index]);
  const go = useCallback((d: 1 | -1) => onIndex((index + d + posts.length) % posts.length), [index, onIndex, posts.length]);
  const slide = useCallback((d: 1 | -1) => setPic((p) => Math.min(Math.max(p + d, 0), post.images.length - 1)), [post.images.length]);

  useEffect(() => {
    closeBtn.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") (album && pic < post.images.length - 1 ? slide(1) : many && go(1));
      else if (e.key === "ArrowLeft") (album && pic > 0 ? slide(-1) : many && go(-1));
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose, go, slide, album, many, pic, post.images.length]);

  return (
    <div className="ig-modal" role="dialog" aria-modal="true" aria-label={`Instagram post from ${NAME}`} onClick={onClose}>
      {many && <button className="ig-nav prev" onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label="Previous post">‹</button>}
      <div className="ig-box" onClick={(e) => e.stopPropagation()}>
        <div
          className="ig-media"
          onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            touchX.current = null;
            if (Math.abs(dx) > 40) (album ? slide(dx < 0 ? 1 : -1) : many && go(dx < 0 ? 1 : -1));
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={post.images[pic]} src={post.images[pic]} alt={post.caption || `Post from ${NAME}`} referrerPolicy="no-referrer" />
          {album && (
            <>
              {pic > 0 && <button className="ig-slide prev" onClick={() => slide(-1)} aria-label="Previous photo">‹</button>}
              {pic < post.images.length - 1 && <button className="ig-slide next" onClick={() => slide(1)} aria-label="Next photo">›</button>}
              <div className="ig-dots">
                {post.images.map((_, i) => (
                  <button key={i} className={i === pic ? "on" : ""} onClick={() => setPic(i)} aria-label={`Photo ${i + 1} of ${post.images.length}`} aria-current={i === pic} />
                ))}
              </div>
            </>
          )}
        </div>
        <div className="ig-side">
          <header className="ig-head">
            <Avatar size={40} />
            <span className="ig-who"><strong>{NAME}</strong><span>{HANDLE}</span></span>
            <button ref={closeBtn} className="ig-close" onClick={onClose} aria-label="Close">×</button>
          </header>
          <div className="ig-body">
            {post.takenAt && <time className="ig-date" dateTime={post.takenAt}>{day(post.takenAt)}</time>}
            {post.fullCaption ? <p className="ig-text">{post.fullCaption}</p> : <p className="ig-text muted">No caption.</p>}
          </div>
          <footer className="ig-foot">
            <a className="ig-go" href={post.url} target="_blank" rel="noopener noreferrer"><InstagramIcon size={18} /> View on Instagram</a>
            {(post.likes !== null || post.comments !== null) && (
              <span className="ig-stats">
                {post.likes !== null && <span>{post.likes.toLocaleString("en-GB")} {post.likes === 1 ? "like" : "likes"}</span>}
                {post.comments !== null && <span>{post.comments.toLocaleString("en-GB")} {post.comments === 1 ? "comment" : "comments"}</span>}
              </span>
            )}
          </footer>
        </div>
      </div>
      {many && <button className="ig-nav next" onClick={(e) => { e.stopPropagation(); go(1); }} aria-label="Next post">›</button>}
    </div>
  );
}
