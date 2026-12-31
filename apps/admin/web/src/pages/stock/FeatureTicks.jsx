import { Star } from "lucide-react";
import { Field, Input } from "../../components/ui.jsx";
import "./feature-ticks.css";

const MOST = 10; // as many as the website shows first (listings.py MAX_TOP)

// What goes with the ticks: the ones to show first, the sound system's brand and the wheel size.
export const NO_INFO = { top: [], audio: "", wheels: "" };
/** The sound brand and wheel size this model has as standard, in the empty boxes only. */
export const withSpec = (info, spec) => ({ ...info, audio: info.audio || spec?.audio || "", wheels: info.wheels || spec?.wheels || "" });

// The "Features & comfort" tick-list, for a stock car's advert and a car displayed as sold.
// `groups` comes from the server; `value` is the list of ticked keys.
export default function FeatureTicks({ groups = [], value, onChange, info, onInfo }) {
  const top = info.top.filter((k) => value.includes(k));
  const put = (k, v) => onInfo({ ...info, [k]: v });
  const flip = (k) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  const star = (k) => put("top", top.includes(k) ? top.filter((x) => x !== k) : [...top, k]);
  return (
    <div className="stack-sm">
      <div className="lf-groups">
        {groups.map((g) => (
          <fieldset key={g.group} className="lf-group">
            <legend>{g.group}</legend>
            {g.items.map((it) => {
              const on = value.includes(it.key);
              const first = top.includes(it.key);
              return (
                <div key={it.key} className={"lf-item" + (on ? " on" : "")}>
                  <label>
                    <input type="checkbox" checked={on} onChange={() => flip(it.key)} />
                    <span>{it.label}</span>
                  </label>
                  {on && (
                    <button type="button" className={"lf-star" + (first ? " on" : "")} aria-pressed={first} aria-label={`Show ${it.label} first`}
                      title={first ? "Shown first" : top.length >= MOST ? `You've picked ${MOST} already` : "Show first"}
                      disabled={!first && top.length >= MOST} onClick={() => star(it.key)}>
                      <Star size={17} fill={first ? "currentColor" : "none"} />
                    </button>
                  )}
                </div>
              );
            })}
          </fieldset>
        ))}
      </div>
      <span className="small muted">
        {value.length} ticked{top.length > 0 && `, ${top.length} shown first`}. The website shows {MOST} to start with and picks the best ones.
        To choose your own, tap the star next to a feature.
      </span>
      {(value.includes("premium_audio") || value.includes("alloys")) && (
        <div className="grid-2">
          {value.includes("premium_audio") && (
            <Field label="Sound system brand" hint="e.g. Harman Kardon. Leave blank to say Premium sound system.">
              <Input maxLength={40} value={info.audio || ""} onChange={(e) => put("audio", e.target.value)} />
            </Field>
          )}
          {value.includes("alloys") && (
            <Field label="Wheel size (inches)" hint="e.g. 19. Leave blank to say Alloy wheels.">
              <Input inputMode="numeric" value={info.wheels || ""} onChange={(e) => put("wheels", e.target.value)} />
            </Field>
          )}
        </div>
      )}
    </div>
  );
}
