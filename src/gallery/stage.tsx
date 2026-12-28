import { Component, lazy, Suspense, useEffect, useState, type ReactNode, type Ref } from "react";
import { useInBrowser } from "./browser";
import { beautifulCss, type Entry } from "./entries";

const cached = new Map<string, ReturnType<typeof lazy>>();
const demoOf = (e: Entry) => (cached.has(e.id) ? cached.get(e.id)! : (cached.set(e.id, lazy(async () => {
  // Its styles first, or the component would be drawn bare for a moment
  if (e.kind === "beautiful") await beautifulCss();
  return e.load!();
})), cached.get(e.id)!));

// Beautiful UI components fill what they are given; these need more than a card's width
const WIDE: Record<string, number> = { "records-table": 720, "filter-table": 460, "selection-actions": 460, "diff-table": 420 };

/** A demo that runs. Shared by the pages and the pictures. Only in a browser: many demos begin with what time it is */
export function Stage({ entry, still, onReady, ref, className }: { entry: Entry; still?: boolean; onReady?: () => void; ref?: Ref<HTMLDivElement>; className?: string }) {
  const Demo = demoOf(entry);
  const here = useInBrowser();
  return (
    <div className={`g-stage${className ? ` ${className}` : ""}`} data-stage={entry.id} ref={ref}>
      {here && <Catch>
        <Suspense fallback={null}>
          {entry.kind === "beautiful" ? <><BeautifulStyles /><div style={{ width: WIDE[entry.slug] ?? 380 }}><Demo /></div></> : <Demo still={still} />}
          {onReady && <Mounted then={onReady} />}
        </Suspense>
      </Catch>}
    </div>
  );
}

function BeautifulStyles() {
  const [css, setCss] = useState("");
  useEffect(() => void beautifulCss().then(setCss), []);
  return css ? <style data-beautiful="">{css}</style> : null;
}

/** Sits next to a lazy demo, so it mounts at the moment the demo does */
function Mounted({ then }: { then: () => void }) {
  useEffect(() => {
    const t = setTimeout(then, 400);
    return () => clearTimeout(t);
  }, [then]);
  return null;
}

class Catch extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError = (error: Error) => ({ error });
  render() {
    return this.state.error ? <p data-error role="alert">This demo failed: {this.state.error.message}</p> : this.props.children;
  }
}
