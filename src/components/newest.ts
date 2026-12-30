/* newest.ts — keeps the chat at its newest message. It opens there, and stays there while replies
   arrive, pictures load, the message box grows and the keyboard comes and goes. Scroll up to read
   something older and it leaves you where you are, with a button to get back down. */
import { useLayoutEffect, useRef, useState } from "react";

const NEAR = 80;   // this close to the end counts as being at it
const page = () => document.scrollingElement || document.documentElement;
const toGo = () => page().scrollHeight - page().clientHeight - scrollY;

/** `last` = the newest message, `mine` = you sent it. `on` = the chat is what's showing. */
export function useNewest(last: string | undefined, mine: boolean, on: boolean) {
  const view = useRef<HTMLDivElement>(null), box = useRef<HTMLFormElement>(null);
  const at = useRef(true), seen = useRef(last), kept = useRef<number | null>(null), [away, setAway] = useState(false), [unread, setUnread] = useState(false);
  const arrived = () => { at.current = true; setAway(false); setUnread(false); };
  const down = () => { arrived(); scrollTo(0, page().scrollHeight); };
  useLayoutEffect(() => {
    if (!on || !view.current || !box.current) { scrollTo(0, 0); return; }
    const v = view.current, b = box.current;
    let y = scrollY;
    // Room at the end for the message box, however tall it is just now.
    const fit = () => { v.style.setProperty("--box", b.offsetHeight + "px"); if (at.current) down(); };
    // Only your own scrolling up counts as leaving: a long reply also puts the end further away.
    const moved = () => { const up = scrollY < y - 1; y = scrollY; if (toGo() <= NEAR) arrived(); else if (up) { at.current = false; setAway(true); } };
    const watch = new ResizeObserver(fit);
    fit(); watch.observe(v, { box: "border-box" }); watch.observe(b); addEventListener("scroll", moved, { passive: true });
    return () => { watch.disconnect(); removeEventListener("scroll", moved); };
  }, [on]);
  useLayoutEffect(() => {
    if (last === seen.current) return;
    seen.current = last;
    if (mine || at.current) down(); else setUnread(true);
  }, [last]);
  // Older messages go in above, so the one you were reading stays where it was.
  useLayoutEffect(() => { if (kept.current != null) { scrollTo(0, page().scrollHeight - kept.current); kept.current = null; } });
  return { view, box, away, unread, down, /** Call it just before adding older messages at the top. */ hold: () => { kept.current = page().scrollHeight - scrollY; } };
}
