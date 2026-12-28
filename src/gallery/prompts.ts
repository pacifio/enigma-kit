import { releases } from "./changelog";
import { addName, REGISTRY, registryJson, textOf, type Item } from "./site";

/*
 * What "Copy prompt" puts on the clipboard: a task somebody can paste into any coding agent. Each one stands on its own,
 * says where the facts are, and tells the agent to look at the project before it decides anything.
 */

const RULES = (site: string) => `- It needs React 19 and TypeScript. Tailwind is not needed.
- Read a component's page before you use it, and don't guess props. Every page of ${site} is also there as Markdown: ${site}/md/component/<name>.md. The list of everything is ${site}/llms.txt, and the types they share (Run, Agent, Span) are in ${site}/md/data-model.md.
- Components never fetch, store or poll. Data goes in through props, changes come out through callbacks. Connect them to this project's real data, not to sample data.
- Dark mode is class="dark" or data-theme="dark" on <html> or on any part of the page. Use the --ds-* tokens instead of colors of your own.`;

const twoWays = (site: string, name: string) => `   a) As a package: \`npm install enigma-kit\`. Import "enigma-kit/tokens.css" once in the root layout, and the component from "enigma-kit/${name}".
   b) As code in the project, if it uses shadcn or wants to edit the component: add this to components.json, then run \`npx shadcn@latest add ${REGISTRY}/${name}\`.
\`\`\`json
${registryJson(site)}
\`\`\``;

export function itemPrompt(e: Item, usage: string | null, site: string): string {
  const example = usage ? `\n\nExample:\n\`\`\`tsx\n${usage.trim()}\n\`\`\`` : "";
  if (e.kind === "beautiful") return `Add the ${e.name} component from Beautiful UI to this project.

${e.about}

1. It needs React and Tailwind CSS v4. Check that this project has both, and tell me if it doesn't.
2. Run \`npx shadcn@latest add ${addName(e)}\`.
3. Read ${site}${textOf(e.id)} and the file that was added. It is a demo with content and timers of its own: replace them with props and this project's real data.
4. Put it where it belongs in this project, then run the type check.${example}`;
  return `Add the ${e.name} ${e.kind} from Enigma Kit to this project.

${e.about}

1. Read ${site}${textOf(e.id)} first. It has all props, types, states and an example.
2. Look at this project and choose the way that fits it:
${twoWays(site, e.slug)}
3. Put it where it belongs in this project, then run the type check.

Rules:
${RULES(site)}${example && `${example}\n\nThe imports are the ones of way b. In way a, "@/components/ui/<name>" and "@/blocks/<name>" are "enigma-kit/<name>" without "-clean", and "@/kernel" is "enigma-kit/kernel".`}`;
}

export const installPrompt = (site: string) => `Set up Enigma Kit in this project, a React library of components for interfaces to AI agents.

1. Read ${site}/md/install.md.
2. Look at this project and choose the way that fits it:
${twoWays(site, "agent-tree")}
3. Show one component on a page to prove that it works, in light and dark. Then run the type check and tell me what you changed.

Rules:
${RULES(site)}`;

export const changelogPrompt = (site: string) => `Update Enigma Kit in this project to ${releases[0].version}.

1. Find out how it is used here: as the package "enigma-kit" in package.json, or as code that was added from the ${REGISTRY} registry.
2. Read ${site}/md/changelog.md, from the version this project has up to ${releases[0].version}.
3. For the package, install \`enigma-kit@${releases[0].version}\`. For added code, add the changed components again with \`npx shadcn@latest add ${REGISTRY}/<name>\`, and keep what this project has changed in them.
4. Run the type check and the tests. Then tell me what is new and where it would help here. Don't rebuild anything without asking.`;
