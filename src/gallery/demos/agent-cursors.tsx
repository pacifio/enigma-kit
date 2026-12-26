import { useEffect, useState } from "react";
import { AgentCursors, applySuggestion, placeAfter, type AgentCursorsProps, type CursorBlock, type CursorComment, type CursorPlace, type CursorSuggestion } from "@/components/ui/agent-cursors";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

type Doc = { blocks: CursorBlock[]; suggestions: CursorSuggestion[]; cursors: Record<string, CursorPlace | null>; comments: CursorComment[] };

const team = agents.filter((a) => ["scout", "coder", "writer"].includes(a.id));
const says = "Every coupon was rounded once per item and then once more on the sum. With three items or more, the total could be a cent too high.";
const change = "The cart now adds up the exact amounts and rounds once, at the very end. All tests pass.";
const blocks: CursorBlock[] = [
  { id: "t", kind: "title", text: "Why the checkout was a cent off" },
  { id: "p1", text: says },
  { id: "h1", kind: "heading", text: "What changed" },
  { id: "p2", text: change },
  { id: "i1", kind: "item", text: "Prices of single items look the same as before" },
  { id: "i2", kind: "item", text: "Invoices that were already sent stay as they are" },
];
const at = (text: string, words: string) => text.indexOf(words);
const added = " The fix went live on Tuesday, for every shop.";
const start: Doc = {
  blocks,
  suggestions: [
    { id: "s1", agent: "scout", block: "p1", at: at(says, "With three"), remove: "With three items or more", insert: "In 3 of 1,200 orders", note: "The order log says how often it happened." },
    { id: "s2", agent: "coder", block: "p2", at: at(change, "All tests"), remove: "All tests", insert: "All 48 tests", note: "The number from the last run." },
    { id: "s3", agent: "writer", block: "p2", at: change.length, insert: added, note: "Readers ask when it was fixed." },
  ],
  cursors: { scout: { block: "p1", at: at(says, "rounded once"), select: 21, doing: "Checks the numbers" }, coder: { block: "i1", at: 10, doing: "Reads" }, writer: { block: "p2", in: "s3", doing: "Writes" } },
  comments: [{ id: "c1", agent: "coder", block: "p1", at: at(says, "a cent"), select: 6, text: "Never more than one cent. I tried carts with up to 200 items." }],
};

/** An app that keeps the document, and writes in what somebody accepts */
function useDocument(first: Doc) {
  const [doc, setDoc] = useState(first);
  const accept = (d: Doc, s: CursorSuggestion): Doc => {
    const now = d.suggestions.find((x) => x.id === s.id) ?? s;
    const moved = <T extends { block: string; at?: number; in?: string }>(p: T): T => (p.in === s.id ? { ...p, in: undefined, at: now.at + (now.insert?.length ?? 0) } : p.block === s.block && !p.in && p.at !== undefined ? { ...p, at: placeAfter(p.at, now) } : p);
    return { ...applySuggestion(d.blocks, d.suggestions, s.id), cursors: Object.fromEntries(Object.entries(d.cursors).map(([id, p]) => [id, p && moved(p)])), comments: d.comments.map(moved) };
  };
  const props: Pick<AgentCursorsProps, "onAccept" | "onDismiss" | "onAcceptAll" | "onResolve"> = {
    onAccept: (s) => setDoc((d) => accept(d, s)),
    onDismiss: (s) => setDoc((d) => ({ ...d, suggestions: d.suggestions.filter((x) => x.id !== s.id), cursors: Object.fromEntries(Object.entries(d.cursors).map(([id, p]) => [id, p?.in === s.id ? { block: p.block } : p])) })),
    onAcceptAll: (all) => setDoc((d) => all.reduce(accept, d)),
    onResolve: (c) => setDoc((d) => ({ ...d, comments: d.comments.filter((x) => x.id !== c.id) })),
  };
  return { doc, setDoc, props };
}

/** Writer types, the other two walk through the text */
function useWork(play: boolean) {
  const { doc, setDoc, props } = useDocument(play ? { ...start, suggestions: start.suggestions.map((s) => (s.id === "s3" ? { ...s, insert: "", writing: true } : s)) } : start);
  useEffect(() => {
    if (!play) return;
    let n = 0;
    const walk: [string, CursorPlace][] = [
      ["coder", { block: "i2", at: 9, doing: "Reads" }],
      ["scout", { block: "p1", at: at(says, "a cent"), select: 6, doing: "Checks the numbers" }],
      ["coder", { block: "p2", at: 13, doing: "Reads" }],
      ["scout", { block: "t", at: 8, doing: "Reads" }],
    ];
    const t = setInterval(() => {
      n++;
      setDoc((d) => {
        const suggestions = d.suggestions.map((s) => (s.id === "s3" && s.writing ? { ...s, insert: added.slice(0, n * 4), writing: n * 4 < added.length || undefined } : s));
        const step = n % 10 === 0 ? walk[(n / 10 - 1) % walk.length] : undefined;
        return { ...d, suggestions, cursors: step ? { ...d.cursors, [step[0]]: step[1] } : d.cursors };
      });
    }, 220);
    return () => clearInterval(t);
  }, [play, setDoc]);
  return { doc, props };
}

const long: Doc = {
  blocks: [
    ...blocks,
    { id: "h2", kind: "heading", text: "How it was found" },
    { id: "p3", text: "A customer wrote that the total and the receipt didn't match. Support saw the same in two more orders and opened a ticket." },
    { id: "code", kind: "code", text: "const total = round(\n  sum(items.map((i) => i.price - i.coupon)),\n);" },
    { id: "p4", text: "The test for the cart now has a case for every number of items from 1 to 200." },
  ],
  suggestions: [],
  cursors: { scout: { block: "p3", at: 30, doing: "Reads" }, coder: { block: "code", at: 14, select: 5, doing: "Compares it with the code" }, writer: { block: "h1", at: 4 } },
  comments: [],
};

const word = "Preisnachlasskombinationsprüfungsvorschrift";
const crowdText = `In the shop for Germany the rule is called ${word}, and it is read before every order. Four systems have to agree on it: the cart, the invoice, the warehouse and the bank.`;
const names = ["Scout", "Coder", "Writer", "Tester", "Reader", "Translator for the German shop", "Reviewer", "Planner", "Checker", "Archivist", "Editor", "Mapper"];
const crowd: Doc = {
  blocks: [{ id: "a", kind: "heading", text: "Twelve at once" }, { id: "b", text: crowdText }, { id: "c", text: "" }],
  suggestions: [
    { id: "g1", agent: "a5", block: "b", at: at(crowdText, word), remove: word, insert: `${word} (rule for combined discounts)`, note: "Not everybody who reads this speaks German." },
    { id: "g2", agent: "a3", block: "b", at: at(crowdText, "the cart"), remove: "the basket", insert: "the shopping cart", note: "The same word as in the app." },
  ],
  cursors: Object.fromEntries(names.map((_, i) => [`a${i}`, i > 9 ? null : i === 9 ? { block: "c", doing: "Starts a paragraph" } : { block: "b", at: [3, 8, 16, 100, 104, 60, 140, 143, 160][i], doing: "Reads" }])),
  comments: [
    { id: "k1", agent: "a6", block: "b", at: at(crowdText, "Four systems"), select: 12, text: "Are there four? I only find three in the code." },
    { id: "k2", agent: "a4", block: "b", at: at(crowdText, "the bank"), select: 8, text: "The bank only gets the total. It never sees the rule." },
  ],
};

export default function Demo({ still }: { still?: boolean }) {
  const live = useWork(!still);
  const asked = useDocument({ ...start, cursors: { coder: { block: "p2", in: "s2" } }, comments: [], blocks: blocks.slice(0, 4), suggestions: start.suggestions.slice(1, 2) });
  const follows = useDocument(long);
  const many = useDocument(crowd);
  return (
    <Stack width={760} gap={28}>
      <AgentCursors title="Release note" agents={team} {...live.doc} {...live.props} />
      <div><Label>One suggestion, opened</Label><AgentCursors title="Release note" agents={team} {...asked.doc} {...asked.props} defaultOpen="s2" /></div>
      <div><Label>Following Coder through a longer text</Label><AgentCursors title="Release note" agents={team} {...follows.doc} {...follows.props} defaultFollowing="coder" height={260} /></div>
      <div><Label>Twelve agents, a long word, and a suggestion that came too late</Label><AgentCursors title="Rules for discounts in the shop for Germany" agents={names.map((name, i) => ({ id: `a${i}`, name }))} {...many.doc} {...many.props} /></div>
      <div><Label>Nothing written yet</Label><AgentCursors title="Untitled" agents={team} blocks={[]} /></div>
      <div><Label>On its way</Label><AgentCursors title="Release note" agents={team} blocks={[]} loading /></div>
      <div><Label>It couldn't be loaded</Label><AgentCursors title="Release note" agents={team} blocks={[]} error="The document couldn't be loaded." onRetry={() => {}} /></div>
    </Stack>
  );
}
