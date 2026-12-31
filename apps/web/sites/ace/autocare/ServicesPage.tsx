"use client";

import { useState } from "react";
import Link from "next/link";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { bookPath } from "./data";
import { Crumb, Pic, useOffered, useServiceHref } from "./parts";

/** Every service on one page, with a search box and a button per group. */
export default function ServicesPage({ start = "" }: { start?: string }) {
  const site = useSite();
  const info = useSettings();
  const { groups } = useOffered();
  const href = useServiceHref();
  const [group, setGroup] = useState(start);
  const [find, setFind] = useState("");
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const chosen = groups.some((g) => g.id === group) ? group : "";
  const shown = groups
    .filter((g) => !chosen || g.id === chosen)
    .map((g) => ({ ...g, items: g.items.filter((i) => words.every((w) => `${i.name} ${i.text} ${g.name}`.toLowerCase().includes(w))) }))
    .filter((g) => g.items.length);
  return (
    <section className="ph-section">
      <div className="wrap">
        <Crumb here="Services" />
        <div className="ac-top tight">
          <h1 className="ph-h2 ac-h1">Everything we do</h1>
          <p className="ac-lead">Search, or pick a group. Every price is given after we’ve seen the car.</p>
        </div>
        <div className="ac-find">
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Try scratch, tint or brakes" aria-label="Search services" />
        </div>
        <div className="ac-jump">
          {[{ id: "", name: "All" }, ...groups].map((g) => (
            <button key={g.id} type="button" aria-pressed={chosen === g.id} onClick={() => setGroup(g.id)}>{g.name}</button>
          ))}
        </div>
        <div className="ac-groups">
          {shown.map((g) => (
            <section key={g.id} className="ac-group">
              <div className="ac-group-h"><Pic name={g.img} /><h2 className="ph-h3">{g.name}</h2><p>{g.line}</p></div>
              <ul className="ac-rows">
                {g.items.map((i) => (
                  <li key={i.id}>
                    <Link className="ac-row" href={href(i.id, i.page)} prefetch={false}><b>{i.name}</b><small>{i.text}</small></Link>
                    <Link className="ac-row-book" href={site.href(bookPath(i.id))} prefetch={false} aria-label={`Book ${i.name}`}>Book in</Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {shown.length === 0 && <p className="ac-none" role="status">Nothing matches that. Call {info.phone} and ask, we may still do it.</p>}
        </div>
      </div>
    </section>
  );
}
