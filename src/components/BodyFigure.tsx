/* The body beside your weight and scan numbers. Pick a number and the part it measures lights up.
   It's the same plain figure for everyone, never a picture of you. The only numbers written on it
   are the ones a scan really gives for that place. */
import { FIGURE, FRONT, OUTLINE } from "../lib/figure";
import { num } from "../lib/training";

export type Lights = "all" | "muscle" | "fat" | "middle";
export interface Limbs { left_arm?: number; right_arm?: number; trunk?: number; left_leg?: number; right_leg?: number }

const PARTS = Object.values(FRONT), SIDE = 62;   // SIDE = room for the numbers either side
/** Your left is on the left, as it is in a mirror. */
const PLACES: { key: keyof Limbs; name: string; word: string; x: number; y: number; end?: boolean }[] = [
  { key: "left_arm", name: "left arm", word: "left", x: -74, y: 128, end: true }, { key: "right_arm", name: "right arm", word: "right", x: 74, y: 128 },
  { key: "trunk", name: "middle", word: "middle", x: 48, y: 30 },
  { key: "left_leg", name: "left leg", word: "left", x: -54, y: 306, end: true }, { key: "right_leg", name: "right leg", word: "right", x: 54, y: 306 },
];
const kg = (n: number) => num(Math.round(n * 10) / 10) + " kg";
const LIT: Record<Lights, string> = { all: "All of it is lit up", muscle: "The muscles are lit up", fat: "The layer over the muscles is lit up", middle: "The middle is lit up" };

/** `limbs` = lean weight in kg for each arm and leg and the middle. `room` keeps the figure the
    same size when they come and go. */
export function BodyFigure({ lights, limbs, room }: { lights: Lights; limbs?: Limbs | null; room?: boolean }) {
  const at = limbs ? PLACES.filter((p) => limbs[p.key] != null) : [], wide = FIGURE.half + (room || at.length ? SIDE : 0);
  return (
    <svg className={"bodyfig lights-" + lights} viewBox={-wide + " 0 " + wide * 2 + " " + FIGURE.height} role="img" data-testid="body-figure" aria-label={"Body outline. " + LIT[lights] + "." + (at.length ? " Lean weight: " + at.map((p) => p.name + " " + kg(limbs![p.key]!)).join(", ") + "." : "")}>
      {[1, -1].map((side) => <g key={side} transform={"scale(" + side + " 1)"}><path className="skin" d={OUTLINE} />{PARTS.map((d) => <path key={d} className="muscle" d={d} />)}</g>)}
      {lights === "middle" && <ellipse className="belly" cx={0} cy={170} rx={25} ry={36} />}
      {at.map((p) => <g key={p.key} textAnchor={p.end ? "end" : "start"}>
        {p.key === "trunk" && <path className="lead" d="M46 38L22 88" />}
        <text x={p.x} y={p.y}>{kg(limbs![p.key]!)}</text><text className="which" x={p.x} y={p.y + 21}>{p.word}</text>
      </g>)}
    </svg>
  );
}
