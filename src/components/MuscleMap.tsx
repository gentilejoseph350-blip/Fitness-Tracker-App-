/* The body, front and back, shaded by how many sets you've logged for each muscle. It's an
   estimate, and every place that shows it says so. The list beside it has the same facts in words. */
import { BACK, FIGURE, FRONT, OUTLINE } from "../lib/figure";
import { levelOf, LEVELS, MUSCLE_IDS, MUSCLES, setsWord, type Muscle, type MuscleSets } from "../lib/exercises";

const W = FIGURE.half * 2;
/** One side of the figure. `shade` gives each muscle its class. */
function Side({ parts, x, shade, onPick }: { parts: Partial<Record<Muscle, string>>; x: number; shade: (m: Muscle) => string; onPick?: (m: Muscle) => void }) {
  return (
    <g transform={"translate(" + (x + FIGURE.half) + " 0)"}>
      {[1, -1].map((side) => (
        <g key={side} transform={"scale(" + side + " 1)"}>
          <path className="skin" d={OUTLINE} />
          {(Object.entries(parts) as [Muscle, string][]).map(([m, d]) => <path key={m} className={shade(m)} d={d} onClick={onPick && (() => onPick(m))} />)}
        </g>
      ))}
    </g>
  );
}
const list = (xs: string[]) => (xs.length > 1 ? xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1] : xs[0] || "");
const lower = (m: Muscle) => MUSCLES[m].name.toLowerCase();
/** The most-trained muscles, and the ones still to do. */
export function mostAndLeast(sets: MuscleSets): { most: Muscle[]; none: Muscle[] } {
  const by = [...MUSCLE_IDS].sort((a, b) => sets[b] - sets[a]);
  return { most: by.filter((m) => sets[m] >= 1).slice(0, 3), none: MUSCLE_IDS.filter((m) => !sets[m]) };
}
/** The same in a sentence or two, for under the picture. */
export function muscleWords(sets: MuscleSets): string {
  const { most, none } = mostAndLeast(sets);
  if (!most.length) return "Log some sets and the muscles they work light up here.";
  const big = none.filter((m) => m !== "forearms" && m !== "calves" && m !== "rear" && m !== "lower_back");
  return "Most so far: " + list(most.map(lower)) + "." + (!big.length ? " Every big muscle has had some work." : big.length <= 4 ? " Still to come: " + list(big.map(lower)) + "." : "");
}
export function MuscleMap({ sets, picked, onPick }: { sets: MuscleSets; picked?: Muscle | null; onPick?: (m: Muscle) => void }) {
  const shade = (m: Muscle) => "m" + levelOf(sets[m]) + (picked === m ? " picked" : ""), worked = MUSCLE_IDS.filter((m) => sets[m]).sort((a, b) => sets[b] - sets[a]);
  return (
    <div className="musclemap">
      <svg viewBox={"0 0 " + (W * 2 + 20) + " " + (FIGURE.height + 22)} role="img" aria-label={"Muscle map, an estimate. " + (worked.length ? worked.map((m) => MUSCLES[m].name + ", " + setsWord(sets[m])).join("; ") : "Nothing trained yet") + "."}>
        <Side parts={FRONT} x={0} shade={shade} onPick={onPick} /><Side parts={BACK} x={W + 20} shade={shade} onPick={onPick} />
        <text x={W / 2} y={FIGURE.height + 18}>Front</text><text x={W * 1.5 + 20} y={FIGURE.height + 18}>Back</text>
      </svg>
      <ul className="shades" aria-hidden="true">{LEVELS.map((name, i) => <li key={name}><i className={"m" + i} />{["0", "1–3", "4–7", "8–11", "12+"][i]}</li>)}<li>sets</li></ul>
    </div>
  );
}
