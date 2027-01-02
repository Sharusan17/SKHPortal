"use client";

import { useState } from "react";
import Carousel from "./Carousel";
import type { Review } from "./reviews";

// A long review is cut to five lines until it is opened, so it can't make the whole row tall.
function ReviewCard({ name, stars, text, service }: Review) {
  const long = text.length > 200;
  const [open, setOpen] = useState(false);
  return (
    <figure className="ph-review">
      <span className="ph-stars" role="img" aria-label={`${stars} out of 5 stars`}>{"★".repeat(stars)}<span>{"★".repeat(5 - stars)}</span></span>
      <blockquote className={long && !open ? "cut" : undefined}>{text}</blockquote>
      {long && <button type="button" className="ph-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Read less" : "Read more"}</button>}
      <figcaption>{name}{service && <span>{service}</span>}</figcaption>
    </figure>
  );
}

/** A heading and a row of reviews customers slide through. Nothing at all when there are none. */
export default function ReviewRow({ title, reviews }: { title: string; reviews: Review[] }) {
  if (!reviews.length) return null;
  return (
    <div className="ph-reviews">
      <h2 className="ph-h2 center">{title}</h2>
      <Carousel label="Customer reviews" noun="review" roll={false} slides={reviews.map((r, i) => ({ key: String(i), node: <ReviewCard {...r} /> }))} />
    </div>
  );
}
