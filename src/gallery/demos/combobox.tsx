import { useState } from "react";
import { AgentMark } from "@/kernel";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { agents } from "../sample-run";
import { Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const people: ComboboxOption[] = [
  { value: "maya", label: "Maya Chen", hint: "Product designer", avatar: true, group: "Design" },
  { value: "bjorn", label: "Björn Dahl", hint: "Design lead", avatar: true, group: "Design" },
  { value: "sara", label: "Sara Okafor", hint: "Staff engineer", avatar: true, group: "Engineering" },
  { value: "tomas", label: "Tomás Rivera", hint: "Payments", avatar: true, group: "Engineering" },
  { value: "marek", label: "Marek Nowak", hint: "On leave until Monday", avatar: true, group: "Engineering", disabled: true },
  ...agents.slice(0, 2).map((a) => ({ value: a.id, label: a.name, hint: a.role, icon: <AgentMark id={a.id} color={a.color} />, group: "Agents" })),
];
const clients: ComboboxOption[] = ["Harbor Bakery", "Harbor Print", "Northfield Dental", "Oak & Linen", "Pine Street Books", "Marble Coffee", "Rechtsschutzversicherungsgesellschaft Oberammergau-Garmisch"].map((label, i) => ({ value: `c${i}`, label, hint: `${12 + i * 7} orders` }));
const files: ComboboxOption[] = Array.from({ length: 1200 }, (_, i) => ({ value: `f${i}`, label: `src/${["cart", "checkout", "orders", "users"][i % 4]}/step-${i + 1}.ts` }));

/** Answers late, and not at all for "offline" */
async function searchClients(query: string) {
  await wait(query.length % 2 ? 900 : 400);
  if (query.toLowerCase() === "offline") throw new Error("The client list didn't answer.");
  return clients.filter((c) => c.label.toLowerCase().includes(query.toLowerCase()));
}

export default function Demo({ still }: { still?: boolean }) {
  const [labels, setLabels] = useState<ComboboxOption[]>([{ value: "bug", label: "bug" }, { value: "checkout", label: "checkout" }, { value: "needs-review", label: "needs review" }]);
  return (
    <div style={{ width: 620, maxWidth: "100%", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", alignItems: "start", gap: 24 }}>
      {/* In a still picture the list stands open, with room under it */}
      <Stack style={{ paddingBottom: still ? 300 : 0 }}>
        <Combobox label="Reviewers" multiple options={people} defaultValue={["maya", "scout"]} defaultOpen={still} hint="The run waits until one of them has answered" />
      </Stack>
      <Stack gap={24}>
        <Combobox label="Client" options={clients.slice(0, 4)} onSearch={searchClients} defaultValue={["c1"]} hint="Searches as you type. Try “offline”" />
        <Combobox
          label="Labels" multiple options={labels} defaultValue={["checkout"]} hint="Type a new one to create it. A slash is refused"
          onCreate={async (text) => {
            await wait(600);
            if (text.includes("/")) throw new Error("A label can't contain a slash. Take it out and try again.");
            const made = { value: text.toLowerCase(), label: text };
            setLabels((l) => [...l, made]);
            return made;
          }}
        />
        <Combobox label="Start from a file" options={files} placeholder="1,200 files" error="Choose a file, or the agent reads all of them" />
        <Combobox label="Owners" multiple options={clients} defaultValue={clients.map((c) => c.value)} />
        <Combobox label="Budget" options={[]} loading placeholder="Loading budgets…" />
        <Combobox label="Workspace" options={people} defaultValue={["sara"]} disabled hint="Only an admin can change this" />
      </Stack>
    </div>
  );
}
