"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { entryOf } from "./entries";
import { firstExample, toHtml } from "./html";
import { Stage } from "./stage";

/*
 * One demo alone on the page, for "Open alone", for pictures (scripts/shots.mjs) and for measurements (scripts/perf.mjs).
 * Which one stands behind the #: <id>?dark, and with &live it moves. data-ready appears once it has been drawn.
 */

const listen = (then: () => void) => {
  addEventListener("hashchange", then);
  return () => removeEventListener("hashchange", then);
};

export function Shot() {
  const hash = useSyncExternalStore(listen, () => decodeURIComponent(location.hash.replace(/^#(shot\/)?/, "")), () => "");
  return hash ? <One key={hash} id={hash.split("?")[0]} dark={hash.includes("dark")} still={!hash.includes("live")} /> : null;
}

function One({ id, dark, still }: { id: string; dark: boolean; still: boolean }) {
  const e = entryOf(id);
  const [ready, setReady] = useState(!e?.load);
  const onReady = useCallback(() => setReady(true), []);
  useEffect(() => {
    document.documentElement.className = dark ? "dark" : "light";
  }, [dark]);
  // For scripts that want the HTML of a component without the page around it
  useEffect(() => void Object.assign(window, { gallery: { toHtml, firstExample } }), []);
  return <div className="g-shot" data-ready={ready || undefined}>{e?.load ? <Stage entry={e} still={still} onReady={onReady} /> : <p data-error>No demo for {id}</p>}</div>;
}
