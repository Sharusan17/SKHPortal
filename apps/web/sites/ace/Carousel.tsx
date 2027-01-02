"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

// Sideways rolling row of cards (cars, reviews): moves on by one card every few seconds, pauses while hovered,
// focused or touched, and stays still for people who ask for reduced motion. Swipe, arrows or dots move it by hand.
// With roll={false} it only moves by hand.
type Slide = { key: string; node: ReactNode };
export default function Carousel({ slides, label, noun, roll = true }: { slides: Slide[]; label: string; noun: string; roll?: boolean }) {
  const count = slides.length;
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const [stops, setStops] = useState(count);   // one dot per position the row can stop at
  const paused = useRef(false);
  const resumeAt = useRef(0);

  const step = () => {
    const t = track.current;
    const card = t?.firstElementChild as HTMLElement | null;
    return card && t ? card.offsetWidth + parseFloat(getComputedStyle(t).columnGap || "0") : 0;
  };
  const go = useCallback((dir: 1 | -1) => {
    const t = track.current;
    if (!t) return;
    const end = t.scrollLeft + t.clientWidth >= t.scrollWidth - 4;
    const s = step();
    const last = s ? Math.max(0, Math.ceil((t.scrollWidth - t.clientWidth) / s - 0.05)) : 0;
    const now = s ? Math.round(t.scrollLeft / s) : 0;
    let next = now + dir;
    if (dir === 1 && end) next = 0;                     // back to the start
    else if (dir === -1 && t.scrollLeft <= 4) next = last;
    next = Math.min(Math.max(next, 0), last);
    setActive(next);
    t.scrollTo({ left: next * s, behavior: "smooth" });
  }, []);
  const goTo = (i: number) => { setActive(i); track.current?.scrollTo({ left: i * step(), behavior: "smooth" }); };
  const hold = () => { resumeAt.current = Date.now() + 6000; };

  useEffect(() => {
    const t = track.current;
    if (!t) return;
    const onScroll = () => {
      const s = step();
      const end = t.scrollLeft + t.clientWidth >= t.scrollWidth - 4;
      const n = s ? Math.max(1, count - Math.round((t.clientWidth + 1) / s) + 1) : count;
      setStops(n);
      setActive(end ? n - 1 : s ? Math.round(t.scrollLeft / s) : 0);
      setAtEnd(end);
    };
    onScroll();
    t.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    if (!roll || window.matchMedia("(prefers-reduced-motion: reduce)").matches || count < 2) {
      return () => { t.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
    }
    const timer = window.setInterval(() => {
      if (paused.current || document.hidden || Date.now() < resumeAt.current) return;
      const r = t.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;                      // only roll while on screen
      go(1);
    }, 3800);
    return () => { t.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); window.clearInterval(timer); };
  }, [count, go, roll]);

  const fits = atEnd && active === 0; // every card already visible: no controls needed
  return (
    <div
      className="ph-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      onMouseEnter={() => { paused.current = true; }}
      onMouseLeave={() => { paused.current = false; }}
      onFocus={() => { paused.current = true; }}
      onBlur={() => { paused.current = false; }}
      onPointerDown={hold}
      onTouchStart={hold}
    >
      <div className="ph-car-track" ref={track}>
        {slides.map((s, i) => (
          <div className="ph-car-slide" key={s.key} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`}>
            {s.node}
          </div>
        ))}
      </div>
      {!fits && (
        <div className="ph-car-ctrl">
          <button className="ph-car-arrow" onClick={() => { hold(); go(-1); }} aria-label={`Previous ${noun}`}>‹</button>
          <div className="ph-car-dots">
            {slides.slice(0, stops).map((s, i) => (
              <button key={s.key} className={i === active ? "on" : ""} onClick={() => { hold(); goTo(i); }} aria-label={`Go to position ${i + 1} of ${stops}`} aria-current={i === active} />
            ))}
          </div>
          <button className="ph-car-arrow" onClick={() => { hold(); go(1); }} aria-label={`Next ${noun}`}>›</button>
        </div>
      )}
    </div>
  );
}
