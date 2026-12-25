import { useEffect, useRef } from "react";
import { X } from "lucide-react";

// A panel that slides in from the right over the page. Escape, the X and a click outside close it;
// the keyboard stays inside while it's open and goes back to where it was after.
export default function Drawer({ title, onClose, children }) {
  const panel = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    const inside = () => [...panel.current.querySelectorAll("a[href], button, input, select, textarea")].filter((el) => !el.disabled && el.offsetParent);
    (inside().find((el) => el.matches("input, select, textarea")) || panel.current).focus();
    const key = (e) => {
      if (e.key === "Escape") { close.current(); return; }
      if (e.key !== "Tab") return;
      const all = inside(), last = all[all.length - 1];
      if (e.shiftKey && document.activeElement === all[0]) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); all[0].focus(); }
    };
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = scroll; before?.focus?.(); };
  }, []);
  return (
    <>
      <div className="drawer-back" onClick={onClose} aria-hidden="true" />
      <section className="drawer-panel" role="dialog" aria-modal="true" aria-label={title} ref={panel} tabIndex={-1}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={20} /></button>
        </header>
        <div className="drawer-in">{children}</div>
      </section>
    </>
  );
}
