import { CodeBlock } from "@/components/ui/code-block-clean";

const code = `import { defineAgent } from "./agents";

export const reviewer = defineAgent({
  name: "Code reviewer",
  tools: ["github", "linear"],
  // Ask before anything leaves the repo
  approval: { required: true, timeout: "2h" },
  maxSteps: 24,
});`;

export default function Demo() {
  return <div style={{ width: 460, maxWidth: "100%" }}><CodeBlock language="ts" filename="agents/reviewer.ts" showLineNumbers highlightLines={[7]} code={code} /></div>;
}
