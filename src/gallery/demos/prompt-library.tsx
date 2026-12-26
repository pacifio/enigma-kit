import { PromptLibrary, type PromptTemplate } from "@/components/ui/prompt-library";
import { Label, Stack } from "../kit";

const templates: PromptTemplate[] = [
  {
    id: "refund", title: "Explain a refund", category: "Support", body: "Write to {customer} about the refund of {amount}. Say why it happened, when the money arrives, and thank {customer} for the report. Stay under {length}.",
    variables: { customer: { description: "First name, as in the ticket" }, amount: { description: "With its currency" }, length: { default: "80 words" } },
  },
  { id: "error", title: "Explain an error", category: "Engineering", body: "Explain this {language} error in plain words, then name the most likely cause:\n\n{error}", variables: { error: { description: "Paste all of it. Line breaks stay" } } },
  { id: "json", title: "Orders as JSON", category: "Data", body: 'List every order from {month} whose total is off by a cent. Answer only with JSON like this:\n\n{ "order": "A-1042", "charged": 41.61, "due": 41.60 }\n\nKeep {{month}} in the file name as it is.' },
  { id: "standup", title: "Yesterday in three lines", category: "Team", body: "Sum up what the agents finished yesterday in three lines. Leave out anything that is still running." },
  { id: "note", title: "Release note", category: "Engineering", body: "Write a release note for {version}. Readers: {audience}." },
  { id: "tone", title: "Change the tone", category: "Writing", body: "Rewrite this so it sounds {tone}, without adding anything:\n\n{text}" },
  { id: "long", title: "Zusammenfassung der Rundungsfehler im Warenkorb für die Geschäftsführung", category: "Writing", body: "Summarize {topic} in {language}." },
];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Demo() {
  return (
    <Stack width={680} gap={28}>
      <PromptLibrary templates={templates} defaultValues={{ refund: { customer: "Mara" } }} onUse={() => wait(700)} useLabel="Send to Atlas" />
      <Stack gap={8}><Label>Braces that are only braces, and a long value</Label><PromptLibrary templates={templates.slice(0, 3)} defaultSelected="json" defaultValues={{ json: { month: "October, November and the first two weeks of December, but only orders with a coupon" } }} onUse={() => wait(500).then(() => Promise.reject(new Error("Atlas is offline. Your words are still here.")))} /></Stack>
      <Stack gap={8}><Label>One prompt, nothing to fill in</Label><PromptLibrary templates={templates.slice(3, 4)} onUse={() => {}} /></Stack>
      <Stack gap={8}><Label>None yet</Label><PromptLibrary templates={[]} onUse={() => {}} /></Stack>
      <Stack gap={8}><Label>On its way</Label><PromptLibrary templates={[]} loading onUse={() => {}} /></Stack>
      <Stack gap={8}><Label>They couldn't be loaded</Label><PromptLibrary templates={[]} error="The prompts didn't load." onRetry={() => {}} onUse={() => {}} /></Stack>
    </Stack>
  );
}
