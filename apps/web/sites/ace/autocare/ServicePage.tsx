"use client";

import { useState } from "react";
import { DUE, type Make, type Page, type Section } from "./data";
import { BookLink, Jobs, Pic, Questions, Top, useOffered } from "./parts";

const Head = ({ title, lead }: { title: string; lead: string }) => (
  <div className="ac-top"><h2 className="ph-h2">{title}</h2><p className="ac-lead">{lead}</p></div>
);

function Pick({ s }: { s: Extract<Section, { kind: "pick" }> }) {
  const { has } = useOffered();
  const [at, setAt] = useState(0);
  const c = s.items[at];
  return (
    <section className="ph-section">
      <div className="wrap">
        <h2 className="ph-h2 ac-h">{s.title}</h2>
        <div className="ac-opt">
          <div className="ac-opt-pick">
            {s.items.map((x, i) => (
              <button key={x.name} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>{x.label}<small>{x.hint}</small></button>
            ))}
          </div>
          <div className="ac-opt-out" aria-live="polite">
            <h3 className="ph-h3">{c.name}</h3>
            <ul className="ac-ticks">{c.list.map((x) => <li key={x}>{x}</li>)}</ul>
            {(!c.noteIds || c.noteIds.some(has)) && <p>{c.note}</p>}
            <BookLink id={s.id}>Ask for a price</BookLink>
          </div>
        </div>
      </div>
    </section>
  );
}

function Block({ s }: { s: Section }) {
  const { has } = useOffered();
  switch (s.kind) {
    case "compare":
      return (
        <section className="ph-section"><div className="wrap">
          <Head title={s.title} lead={s.lead} />
          <div className="ac-vs">
            {s.cols.filter((c) => !c.ids || c.ids.some(has)).map((c) => (
              <article key={c.name} className={c.on ? "on" : ""}>
                <h3>{c.name}</h3>
                <dl>{s.heads.map((h, i) => <div key={h}><dt>{h}</dt><dd>{c.cells[i]}</dd></div>)}</dl>
              </article>
            ))}
          </div>
        </div></section>
      );
    case "columns": {
      const cols = s.cols.filter((c) => !c.id || has(c.id));
      if (!cols.length) return null;
      return (
        <section className="ph-section"><div className="wrap">
          <Head title={s.title} lead={s.lead} />
          <div className={s.stairs ? "ac-stage" : "ac-serv"} style={s.stairs ? undefined : { ["--n" as string]: cols.length }}>
            {cols.map((c) => (
              <article key={c.name} className={c.on ? "on" : ""}>
                <h3 className="ph-h3">{c.name}</h3>
                <p className="ac-sub">{c.sub}</p>
                <ul className="ac-ticks">{c.items.map((x) => <li key={x}>{x}</li>)}</ul>
                {c.book && <BookLink id={c.id} className={c.on ? "ph-outline light" : "ph-outline"}>{c.book}</BookLink>}
              </article>
            ))}
          </div>
        </div></section>
      );
    }
    case "steps":
      return (
        <section className="ph-section ac-how"><div className="wrap">
          <Head title={s.title} lead={s.lead} />
          <ol className="ac-stages">
            {s.items.map(([img, t, d]) => <li key={t}><Pic name={img} /><h3 className="ac-h4">{t}</h3><p>{d}</p></li>)}
          </ol>
        </div></section>
      );
    case "pick":
      return <Pick s={s} />;
    case "keep":
      return (
        <section className="ph-section"><div className="wrap ac-two">
          <div>
            <h2 className="ph-h2">{s.title}</h2>
            <ul className="ac-ticks">{s.list.map((x) => <li key={x}>{x}</li>)}</ul>
            {has(s.id) && <BookLink id={s.id} className="ph-outline">{s.book}</BookLink>}
          </div>
          <Pic name={s.img} alt={s.alt} />
        </div></section>
      );
    case "jobs":
      return <Jobs title={s.title} items={s.items} />;
  }
}

export function ServicePage({ page }: { page: Page }) {
  const { has } = useOffered();
  return (
    <>
      <Top h1={page.h1} intro={page.intro} img={page.img} alt={page.alt} right={page.right} here={page.name} book={page.book} id={page.ids.find(has)} />
      {page.sections.map((s) => <Block key={s.title} s={s} />)}
      <Questions title={page.faqTitle} items={page.faq} />
    </>
  );
}

export function MakePage({ make }: { make: Make }) {
  return (
    <>
      <Top h1={`${make.make} care in Ilford`} intro={make.intro} img={make.img} alt={make.alt} right={make.right} here={make.make} book="Book it in" id={make.jobs[0]?.[1]} />
      <div className="wrap ac-models-w"><ul className="ac-models" aria-label="Models we look after">{make.models.map((m) => <li key={m}>{m}</li>)}</ul></div>
      <Jobs title="What owners bring them in for" items={make.jobs} />
      <Block s={DUE} />
      <Questions title={`${make.make} questions`} items={make.faq} />
    </>
  );
}
