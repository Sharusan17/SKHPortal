import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { api } from "../api.js";
import { navigate } from "../router.js";
import "./top-search.css";

// The search box at the top of every page. What's typed still narrows the list on the page you're on;
// under the box it also shows every car, customer, lead and invoice that matches, to open from anywhere.
export default function TopSearch({ value, onChange }) {
  const [found, setFound] = useState(null); // { q, groups } | { q, error }
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1); // the result the arrow keys are on
  const box = useRef(null);
  const q = value.trim();
  const enough = q.replace(/\s/g, "").length >= 2;

  useEffect(() => {
    setAt(-1);
    if (!enough) { setFound(null); return undefined; }
    let gone = false; // a slow answer to what was typed before is dropped
    const wait = setTimeout(() => {
      api.get("/admin/api/dealer/search", { q })
        .then((d) => !gone && setFound({ q, groups: d.groups }))
        .catch((e) => !gone && setFound({ q, error: e.message }));
    }, 250);
    return () => { gone = true; clearTimeout(wait); };
  }, [q, enough]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const groups = found?.groups || [];
  const items = groups.flatMap((g) => g.items);
  const go = (item) => {
    setOpen(false);
    if (item.href.startsWith("/admin/api/")) window.open(item.href, "_blank", "noopener"); // an invoice's PDF
    else { onChange(""); navigate(item.href); }
  };
  const key = (e) => {
    if (e.key === "Escape") setOpen(false);
    else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && items.length) {
      e.preventDefault();
      setOpen(true);
      setAt((i) => (e.key === "ArrowDown" ? (i + 1) % items.length : (i <= 0 ? items.length : i) - 1));
    } else if (e.key === "Enter" && open && found?.q === q && items.length && (at >= 0 || items.length === 1)) {
      e.preventDefault();
      go(items[Math.max(at, 0)]);
    }
  };
  const show = open && enough;
  let n = -1;
  return (
    <div className="search top-search" ref={box} onBlur={(e) => { if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false); }}>
      <Search size={16} aria-hidden="true" />
      <input type="search" placeholder="Search reg, name, phone or invoice" value={value} aria-label="Search everything" autoComplete="off"
        role="combobox" aria-expanded={show} aria-controls="top-search-list" aria-autocomplete="list"
        aria-activedescendant={show && at >= 0 ? `top-search-${at}` : undefined}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={key} />
      {show && (
        <div className="ts-panel" id="top-search-list" role="listbox" aria-label="Search results">
          {!found && <p className="ts-none">Searching</p>}
          {found?.error && <p className="ts-none">Couldn&rsquo;t search: {found.error}</p>}
          {found?.groups && !groups.length && <p className="ts-none">Nothing matches &ldquo;{found.q}&rdquo;.</p>}
          {groups.map((g) => (
            <div key={g.key} role="group" aria-label={g.label}>
              <p className="ts-head" aria-hidden="true">{g.label}{g.total > g.items.length && <span>first {g.items.length} of {g.total}</span>}</p>
              {g.items.map((item, i) => {
                n += 1;
                const here = n;
                return (
                  <button key={i} type="button" role="option" id={`top-search-${here}`} aria-selected={at === here} tabIndex={-1}
                    className={`ts-item ${at === here ? "on" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => go(item)}>
                    <span className="ts-text"><b>{item.title}</b>{item.sub && <span>{item.sub}</span>}</span>
                    {item.reg && <span className="ts-plate">{item.reg}</span>}
                    {item.tag && <span className="ts-tag">{item.tag}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
