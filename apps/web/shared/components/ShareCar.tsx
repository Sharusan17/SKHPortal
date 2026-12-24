"use client";

import { useEffect, useRef, useState } from "react";
import { FacebookIcon, WhatsAppIcon, XIcon } from "./SocialIcons";
import "./share-car.css";

const ShareIcon = ({ size = 18 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
  </svg>
);
const MailIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
);
const LinkIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></svg>
);

/** Floating Share button on a car page. Phones get their own share sheet; computers get a menu. */
export default function ShareCar({ title, text, inline = false }: { title: string; text: string; inline?: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const url = () => window.location.origin + window.location.pathname;

  async function onShare() {
    const phone = typeof navigator !== "undefined" && !!navigator.share && window.matchMedia("(pointer: coarse)").matches;
    if (phone) {
      try {
        await navigator.share({ title, text, url: url() });
        return;
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return; // they closed the sheet
      }
    }
    setOpen((o) => !o);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url());
    } catch {
      window.prompt("Copy this link", url());
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const go = (href: string) => () => {
    window.open(href, "_blank", "noopener,noreferrer,width=640,height=560");
    setOpen(false);
  };
  const enc = encodeURIComponent;
  const button = (
    <button className="shc-btn" onClick={onShare} aria-haspopup="menu" aria-expanded={open} aria-label="Share this car">
      <ShareIcon size={inline ? 16 : 18} />
      <span>Share</span>
    </button>
  );

  return (
    <div className={"shc" + (inline ? " shc-inline" : " shc-float") + (open ? " open" : "")} ref={box}>
      {inline && button}
      {open && (
        <div className="shc-menu" role="menu" aria-label="Share this car">
          <span className="shc-h">Share this car</span>
          <button role="menuitem" className="fb" onClick={go(`https://www.facebook.com/sharer/sharer.php?u=${enc(url())}`)}><i><FacebookIcon size={16} /></i>Facebook</button>
          <button role="menuitem" className="x" onClick={go(`https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url())}`)}><i><XIcon size={15} /></i>X</button>
          <button role="menuitem" className="wa" onClick={go(`https://wa.me/?text=${enc(`${text} ${url()}`)}`)}><i><WhatsAppIcon size={16} /></i>WhatsApp</button>
          <a role="menuitem" className="em" href={`mailto:?subject=${enc(title)}&body=${enc(`${text}\n\n${url()}`)}`} onClick={() => setOpen(false)}><i><MailIcon /></i>Email</a>
          <button role="menuitem" className="cp" onClick={copy}><i><LinkIcon /></i>{copied ? "Link copied" : "Copy link"}</button>
        </div>
      )}
      {!inline && button}
      <span className="shc-live" aria-live="polite">{copied ? "Link copied" : ""}</span>
    </div>
  );
}
