/* Fold.tsx — a section that stays shut until you tap it. Its total is on the outside, with a button
   beside it to add to it, so most of the time there's no need to open it at all. */
import type { ReactNode } from "react";
import { ICONS } from "./common";
import { Chip, type Area, type IconName } from "./Widgets";

interface FoldProps {
  id: string; area: Area; icon: IconName; name: string; total: string;
  /** Nothing in it yet, so its picture isn't lit up. */
  empty?: boolean;
  open: boolean; onToggle: () => void;
  /** What the + does: go somewhere, or open something. */
  add: { label: string; href?: string; onClick?: () => void; testId?: string };
  children: ReactNode;
}
export function Fold({ id, area, icon, name, total, empty, open, onToggle, add, children }: FoldProps) {
  return (
    <section className={"card fold in-" + area + (open ? " open" : "") + (empty ? " empty" : "")} aria-label={name} data-testid={id}>
      <div className="foldhead">
        <h2><button type="button" aria-expanded={open} aria-controls={id + "-inside"} data-testid={id + "-open"} onClick={onToggle}>
          <Chip icon={icon} /><span><b>{name}</b><span className="dim">{total}</span></span><span className="chev">{ICONS.down()}</span>
        </button></h2>
        {add.href ? <a className="addround" href={add.href} aria-label={add.label} data-testid={add.testId} onClick={add.onClick}>{ICONS.plus()}</a> : <button type="button" className="addround" aria-label={add.label} data-testid={add.testId} onClick={add.onClick}>{ICONS.plus()}</button>}
      </div>
      <div className="foldin" id={id + "-inside"} hidden={!open}>{open && children}</div>
    </section>
  );
}
