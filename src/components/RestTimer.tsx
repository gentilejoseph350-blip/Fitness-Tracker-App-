/* The rest timer sits in its own row above the Finish button, so it covers nothing. */
import { useSyncExternalStore } from "react";
import * as Rest from "../lib/rest";
import { ICONS } from "./common";

export function RestTimer() {
  useSyncExternalStore(Rest.subscribe, Rest.getTick);
  const r = Rest.current();
  if (!r) return null;
  const left = Rest.secondsLeft();
  return (
    <div className={"rest" + (left ? "" : " over")} data-testid="rest">
      <span className="rest-bar" style={{ transform: "scaleX(" + Math.min(1, left / r.total) + ")" }} />
      <button className="iconbtn" aria-label="15 seconds less" onClick={() => Rest.adjust(-15)}>−15</button>
      <span className="rest-time" role="timer" aria-label={left ? "Rest: " + Rest.clockText(left) + " left" : "Rest over"}>{left ? Rest.clockText(left) : "Rest over"}</span>
      <button className="iconbtn" aria-label="15 seconds more" onClick={() => Rest.adjust(15)}>+15</button>
      <button className="iconbtn" aria-label="Stop the rest timer" onClick={() => Rest.stop()}>{ICONS.close()}</button>
    </div>
  );
}
