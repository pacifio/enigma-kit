import { AiMagicIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type ReactNode } from "react";
import { Announce, usePassed } from "@/kernel";
import { useSite } from "./browser";

/** Copies a task for a coding agent. See prompts.ts for what is in it */
export function CopyPrompt({ prompt }: { prompt: (site: string) => string }) {
  const site = useSite();
  const [last, setLast] = useState<{ turn: number; ok: boolean } | null>(null);
  const passed = usePassed(last?.turn ?? null, 1600);
  const now = last && !passed ? (last.ok ? "Copied" : "Can't copy") : null;
  const copy = () => {
    const said = (ok: boolean) => setLast((l) => ({ turn: (l?.turn ?? 0) + 1, ok }));
    // There is no clipboard on a page without https
    return (navigator.clipboard?.writeText(prompt(site)) ?? Promise.reject(new Error("No clipboard"))).then(() => said(true), () => said(false));
  };
  const row = (icon: typeof AiMagicIcon, label: string) => <><HugeiconsIcon icon={icon} size={14} strokeWidth={1.5} />{label}</>;
  return (
    <span className="g-prompt">
      {/* Not the kit's Button: that one glides to the width of a new label, which is restless for one that comes right back */}
      <button type="button" className="g-copy" title="Copies instructions for a coding agent" onClick={copy}>
        <span>{now ? row(last!.ok ? Tick02Icon : AiMagicIcon, now) : row(AiMagicIcon, LABEL)}</span>
        {/* Holds the width, so nothing moves while the other word is there */}
        <span aria-hidden="true">{row(AiMagicIcon, LABEL)}</span>
      </button>
      <Announce>{now ? (last!.ok ? "Prompt copied" : now) : ""}</Announce>
    </span>
  );
}
const LABEL = "Copy prompt";

/** The top of every page but the first: what it is, and the prompt for it at the end of the line */
export const Head = ({ title, about, prompt, children }: { title: string; about: string; prompt: (site: string) => string; children?: ReactNode }) => (
  <header className="g-head">
    <div className="g-head__line"><h1>{title}</h1><CopyPrompt prompt={prompt} /></div>
    <p className="g-about">{about}</p>
    {children}
  </header>
);
