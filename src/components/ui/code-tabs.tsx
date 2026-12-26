"use client";

import { Copy01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useId, useRef, useState, type ReactNode } from "react";
import { Announce, cx, Style, useControllable, useMorph, usePassed } from "@/kernel";
import { Button } from "./button-clean";
import { CodeBlock } from "./code-block-clean";
import { IconButton } from "./icon-button-clean";
import { LinearFade } from "./linear-fade";
import { SegmentedControl } from "./segmented-control-clean";

/*
 * Code Tabs – one thing written in several ways: a command for each package manager, React next to HTML.
 * Switching glides to the height of the next piece. Long code starts short and fades out at the bottom, with a
 * button that opens it. The colors come from the kit's Code Block, whose own header is hidden here, because the tabs
 * and the one copy button take its place.
 */

export type CodeTab = {
  id: string;
  label: string;
  code: string;
  /** ts, tsx, json, bash, python … Anything else is shown without colors */
  language?: string;
  /** What to know about this one, below the code */
  note?: ReactNode;
};

export type CodeTabsProps = {
  /** Names the set: "Install" */
  label: string;
  tabs: CodeTab[];
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  /** Lines before the rest hides behind a button */
  lines?: number;
  /** After a copy, for a toast or a count */
  onCopy?: (id: string) => void;
  /** Next to the copy button */
  actions?: ReactNode;
  className?: string;
};

const LINE = 20;

export function CodeTabs({ label, tabs, value, defaultValue, onChange, lines = 16, onCopy, actions, className }: CodeTabsProps) {
  const uid = useId();
  const body = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useControllable(value, defaultValue ?? tabs[0]?.id ?? "", onChange);
  const [opened, setOpened] = useState<string[]>([]);
  const [copied, setCopied] = useState<{ id: string; turn: number; failed?: boolean } | null>(null);
  // The check goes back to the copy sign after a moment
  const passed = usePassed(copied ? `${copied.id} ${copied.turn}` : null, 1600);
  useMorph(body);
  const tab = tabs.find((t) => t.id === picked) ?? tabs[0];
  if (!tab) return null;

  const count = tab.code.replace(/\n$/, "").split("\n").length;
  // One that hides three lines saves nothing
  const long = count > lines + 3;
  const open = !long || opened.includes(tab.id);
  const done = copied?.id === tab.id && !passed;
  const copy = () =>
    Promise.resolve(navigator.clipboard?.writeText(tab.code) ?? Promise.reject()).then(
      () => { setCopied((c) => ({ id: tab.id, turn: (c?.turn ?? 0) + 1 })); onCopy?.(tab.id); },
      () => setCopied((c) => ({ id: tab.id, turn: (c?.turn ?? 0) + 1, failed: true })),
    );

  return (
    <section className={cx("ds-ctabs", className)} aria-label={label}>
      <Style name="code-tabs">{css}</Style>
      <div className="ds-ctabs__head">
        {tabs.length > 1 ? <SegmentedControl variant="tray" size="sm" kind="tabs" aria-label={label} value={tab.id} onChange={setPicked} options={tabs.map((t) => ({ value: t.id, label: t.label, controls: `${uid}-code` }))} /> : <span className="ds-ctabs__label">{tab.label}</span>}
        <span className="ds-ctabs__end">
          {actions}
          <IconButton size="sm" label={done ? (copied.failed ? "Couldn't copy" : "Copied") : `Copy ${tab.label}`} icon={<HugeiconsIcon icon={done && !copied.failed ? Tick02Icon : Copy01Icon} size={14} strokeWidth={1.5} />} onClick={() => void copy()} />
        </span>
      </div>
      <div ref={body} className="ds-ctabs__body" id={`${uid}-code`} role={tabs.length > 1 ? "tabpanel" : undefined} aria-label={tabs.length > 1 ? tab.label : undefined}>
        <div key={tab.id} className="ds-ctabs__in">
          <div className="ds-ctabs__code" data-cut={!open || undefined} style={open ? undefined : { height: lines * LINE + 10 }}>
            <CodeBlock code={tab.code} language={tab.language} copyable={false} />
            {long && <LinearFade edge="bottom" size={120} solid={20} color="var(--ds-surface)" shown={!open} />}
          </div>
          {long && <div className="ds-ctabs__more" data-over={!open || undefined}><Button size="sm" variant="secondary" aria-expanded={open} onClick={() => setOpened((o) => (open ? o.filter((id) => id !== tab.id) : [...o, tab.id]))}>{open ? "Show less" : `Show all ${count} lines`}</Button></div>}
          {tab.note && <p className="ds-ctabs__note">{tab.note}</p>}
        </div>
      </div>
      <Announce>{done ? (copied.failed ? "The browser didn't allow copying. Select the code instead." : "Copied") : ""}</Announce>
    </section>
  );
}

const css = `
.ds-ctabs { min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: clip; }
.ds-ctabs__head { display: flex; align-items: center; gap: 8px; min-width: 0; height: 40px; padding: 0 8px; border-bottom: 0.5px solid var(--ds-border); }
.ds-ctabs__head > :first-child { min-width: 0; }
.ds-ctabs__label { padding-inline-start: 6px; font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-ctabs__end { flex: none; display: flex; align-items: center; gap: 4px; margin-inline-start: auto; }
.ds-ctabs__body { overflow: clip; }
.ds-ctabs__in { animation: ds-ctabs-in var(--ds-dur-3) ease; }
@keyframes ds-ctabs-in { from { opacity: 0; } }
.ds-ctabs__code { position: relative; }
.ds-ctabs__code[data-cut] { overflow: clip; }
/* The block's own frame and header: this component has them already */
.ds-ctabs .ds-ctabs__code .ui-codec { --ui-codec-bg: transparent; margin: 0; border: 0; border-radius: 0; box-shadow: none; background: none; }
.ds-ctabs .ds-ctabs__code .ui-codec__head { display: none; }
.ds-ctabs__more { position: relative; z-index: 2; display: flex; justify-content: center; padding: 4px 8px 12px; }
.ds-ctabs__more[data-over] { margin-block-start: -44px; }
.ds-ctabs__note { margin: 0; padding: 10px 14px; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 18px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-ctabs__note code { font: 400 11px/16px var(--ds-font-mono); padding: 1px 4px; border-radius: 4px; background: var(--ds-subtle-strong); }
@media (prefers-reduced-motion: reduce) { .ds-ctabs__in { animation: none; } }
`;
