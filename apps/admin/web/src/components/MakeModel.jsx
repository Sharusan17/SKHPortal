import { useState } from "react";
import { Field, Input } from "./ui.jsx";

// Makes of more than one word. Keep in step with TWO_WORD_MAKES in api/listings.py.
const TWO_WORD_MAKES = /^(land rover|range rover|aston martin|alfa romeo|rolls royce|mercedes benz|great wall|general motors)(?=\s|$)/i;

/** The stock book keeps a car's name as one text ("Land Rover Defender 110"). This gives [make, model].
 *  `known` is the make a look-up gave, for one that isn't in the list above. */
export function splitName(name, known = "") {
  const text = String(name || "").trim().replace(/\s+/g, " ");
  const given = known && `${text} `.toLowerCase().startsWith(`${known.toLowerCase()} `) ? known : "";
  const make = text.slice(0, given.length) || text.match(TWO_WORD_MAKES)?.[0] || text.split(" ")[0];
  return [make, text.slice(make.length).trim()];
}

const join = ([make, model]) => `${make.trim()} ${model.trim()}`.trim();

/** A Make box and a Model box for that one text. `onChange` gets the whole name. */
export default function MakeModel({ value, known, onChange, id }) {
  const [typed, setTyped] = useState(() => splitName(value, known));
  // Something else changed the name (a look-up, another car): split it again. Typing keeps its own boxes.
  const parts = join(typed) === String(value || "").trim() ? typed : splitName(value, known);
  const set = (i) => (e) => {
    const next = [...parts];
    next[i] = e.target.value;
    setTyped(next);
    onChange(join(next));
  };
  return (
    <>
      <Field label="Make"><Input id={id} value={parts[0]} onChange={set(0)} /></Field>
      <Field label="Model"><Input value={parts[1]} onChange={set(1)} /></Field>
    </>
  );
}
