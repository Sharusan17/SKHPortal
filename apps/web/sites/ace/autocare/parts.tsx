"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { bookPath, offered, pagePath, type Faq } from "./data";
import { serviceName } from "./services";

/** The services switched on in the admin, and every page and make that still has something on it. */
export function useOffered() {
  const { autocareHidden } = useSettings();
  return useMemo(() => offered(autocareHidden), [autocareHidden]);
}

export const Pic = ({ name, alt = "", eager }: { name: string; alt?: string; eager?: boolean }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/autocare-photos/${name}.webp`} alt={alt} loading={eager ? undefined : "lazy"} decoding="async" />
);

export function BookLink({ id, className = "ph-solid", children }: { id?: string; className?: string; children: React.ReactNode }) {
  const site = useSite();
  return <Link prefetch={false} className={className} href={site.href(bookPath(id))}>{children}</Link>;
}

export function Crumb({ here }: { here: string }) {
  const site = useSite();
  return (
    <nav className="ac-crumb" aria-label="Where you are">
      <Link href={site.href(pagePath())}>Autocare</Link><span aria-hidden="true">/</span><span>{here}</span>
    </nav>
  );
}

/** A service's own page if it has one that is showing, otherwise the booking form with it picked. */
export function useServiceHref() {
  const site = useSite();
  const { pages } = useOffered();
  return (id: string, page?: string) => site.href(page && pages.some((p) => p.slug === page) ? pagePath(page) : bookPath(id));
}

/** Picture cards, each opening the booking form with that service picked. */
export function Jobs({ title, items }: { title: string; items: [img: string, id: string, title: string, text: string][] }) {
  const site = useSite();
  const { has } = useOffered();
  const shown = items.filter(([, id]) => has(id));
  if (!shown.length) return null;
  return (
    <section className="ph-section ac-how">
      <div className="wrap">
        <h2 className="ph-h2 ac-h">{title}</h2>
        <div className="ac-list2">
          {shown.map(([img, id, name, text]) => (
            <Link key={name} prefetch={false} href={site.href(bookPath(id))} aria-label={`${name}: book ${serviceName(id)}`}>
              <Pic name={img} />
              <div><h3 className="ac-h4">{name}</h3><p>{text}</p></div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Questions({ title = "Good to know", items }: { title?: string; items: Faq }) {
  const info = useSettings();
  const { has } = useOffered();
  return (
    <section className="ph-section">
      <div className="wrap ac-faq">
        <div>
          <h2 className="ph-h2">{title}</h2>
          <p className="ac-lead">Can’t see your question? {info.whatsapp ? "Message us or give us a ring." : "Give us a ring."}</p>
          <a className="ac-link" href={info.tel}>Call {info.phone}</a>
        </div>
        <div>
          {items.filter(([, , id]) => !id || has(id)).map(([q, a], i) => <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </div>
    </section>
  );
}

export function Top({ h1, intro, img, alt, right, here, book, id }: {
  h1: string; intro: string; img: string; alt: string; right?: boolean; here: string; book: string; id?: string;
}) {
  const info = useSettings();
  return (
    <section className={`ac-wide${right ? " right" : ""}`}>
      <Pic name={img} alt={alt} eager />
      <div className="wrap">
        <div className="in">
          <Crumb here={here} />
          <h1>{h1}</h1>
          <p>{intro}</p>
          <div className="ac-btns"><BookLink id={id}>{book}</BookLink><a className="ph-outline" href={info.tel}>Call us</a></div>
        </div>
      </div>
    </section>
  );
}
