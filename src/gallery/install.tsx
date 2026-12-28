import { CodeTabs, type CodeTab } from "@/components/ui/code-tabs";
import { useSite } from "./browser";
import { Head } from "./head";
import { installTabs, Part } from "./page";
import { installPrompt } from "./prompts";
import { REGISTRY, registryJson } from "./site";
import { usage } from "./texts";

/* The page behind "Install": the two ways to take the kit. The rest, such as dark mode, is in its Markdown (texts.ts) and in docs/use-in-your-app.md */

const one = (label: string, language: string, code: string): CodeTab[] => [{ id: "one", label, language, code }];

const packages: CodeTab[] = [["npm", "npm install"], ["pnpm", "pnpm add"], ["yarn", "yarn add"], ["bun", "bun add"]].map(([id, run]) => ({ id, label: id, language: "bash", code: `${run} enigma-kit` }));

export function Install() {
  const site = useSite();
  return (
    <article className="g-page">
      <Head title="Install" about="Take the kit as a package, or copy single components into your project. It needs React 19 and no Tailwind." prompt={installPrompt} />

      <Part title="As a package">
        <p className="g-say">Everything except the components under “Extra”. Those come from Beautiful UI's own registry, and their pages have the command.</p>
        <CodeTabs label="Install the package" tabs={packages} />
        <p className="g-say">Import the tokens once, then each component under its own name. It is the last part of its address here: <code>/component/agent-tree</code> is <code>enigma-kit/agent-tree</code>.</p>
        <CodeTabs label="Use the package" lines={24} tabs={one("page.tsx", "tsx", usage)} />
      </Part>

      <Part title="As your own code">
        <p className="g-say">This site is a <a href="https://ui.shadcn.com/" target="_blank" rel="noreferrer">shadcn</a> registry. Add it to your project's <code>components.json</code> once. No file yet? <code>npx shadcn@latest init</code> makes one.</p>
        <CodeTabs label="Add the registry" tabs={one("components.json", "json", registryJson(site))} />
        <p className="g-say">Then add what you need. The tokens, the kernel and everything else it is built on come along, and all of it is yours to edit.</p>
        <CodeTabs label="Add a component" tabs={installTabs(`${REGISTRY}/agent-tree`).map((t) => ({ ...t, note: undefined }))} />
      </Part>
    </article>
  );
}
