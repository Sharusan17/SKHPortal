// The "Features & comfort" tick-list, for a stock car's advert and a car displayed as sold.
// `groups` comes from the server; `value` is the list of ticked keys.
export default function FeatureTicks({ groups = [], value, onChange }) {
  const flip = (k) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <>
      <div className="lf-groups">
        {groups.map((g) => (
          <fieldset key={g.group} className="lf-group">
            <legend>{g.group}</legend>
            {g.items.map((it) => (
              <label key={it.key} className={"lf-item" + (value.includes(it.key) ? " on" : "")}>
                <input type="checkbox" checked={value.includes(it.key)} onChange={() => flip(it.key)} />
                <span>{it.label}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <span className="small muted">{value.length} ticked</span>
      <style>{`.lf-groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
        .lf-group { border: 1px solid var(--border, #e3e7ea); border-radius: 10px; padding: 10px 12px 12px; margin: 0; min-width: 0; }
        .lf-group legend { padding: 0 6px; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted, #667); }
        .lf-item { display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: 7px; cursor: pointer; font-size: 14px; }
        .lf-item:hover { background: rgba(0,0,0,.04); }
        .lf-item.on { font-weight: 600; }
        .lf-item input { width: 16px; height: 16px; margin: 0; accent-color: var(--accent, #0E7490); }`}</style>
    </>
  );
}
