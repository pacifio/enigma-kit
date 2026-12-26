import { useState } from "react";
import { Button } from "@/components/ui/button-clean";
import { CommitTrail, type CommitAuthor, type TrailCommit } from "@/components/ui/commit-trail";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const [MIN, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const now = Date.UTC(2026, 10, 14, 15, 30);
const coder: CommitAuthor = agents[2];
const mara: CommitAuthor = { id: "mara", name: "Mara Lind", kind: "person" };
const kai: CommitAuthor = { id: "kai", name: "Kai Brandt", kind: "person" };

const main: TrailCommit[] = [
  { id: "a41c7e2b90d1f3aa", message: "Release 3.1", author: mara, at: now - 26 * MIN, kind: "release", tag: "v3.1" },
  {
    id: "9be20f11c4e07d52", message: "Merge `invoice-pdf` into `main`", author: mara, at: now - 3 * HOUR, kind: "merge",
    commits: [
      { id: "d7a90c4e11", message: "Render line items as a table", author: coder, at: now - 4 * HOUR, kind: "feat", files: 6, added: 286, removed: 22 },
      { id: "53f1b8a022", message: "Embed the fonts in `export.ts`", author: mara, coAuthor: coder, at: now - 9 * HOUR, kind: "fix", files: 2, added: 41, removed: 8 },
      { id: "0c2ad61e33", message: "Start with an empty page", author: coder, at: now - DAY, kind: "feat", files: 3, added: 97 },
    ],
  },
  { id: "e02c6d9715ab48cd", message: "Round once, at the end, in `cart.ts`", author: kai, coAuthor: coder, at: now - DAY, kind: "fix", files: 2, added: 18, removed: 9, body: "Two lines of the same order were rounded on their own, so the total was off by a cent. The coupon takes part in the same sum now." },
  { id: "77b0e4f2a1c93d60", message: "Retry failed webhooks from `webhook-delivery-queue-with-backoff.ts` and keep the ones that were already sent", author: coder, at: now - 3 * DAY, kind: "perf", files: 4, added: 120, removed: 64 },
  { id: "1fd8a3b6e5427c09", message: "Say what a plan costs per year", author: mara, at: now - 9 * DAY, kind: "docs", files: 1, added: 12, removed: 3 },
];
const others: Record<string, TrailCommit[]> = { "invoice-pdf": main[1].commits!, "webhook-retries": [main[3]] };

function Live() {
  const [branch, setBranch] = useState("main");
  const [state, setState] = useState<"idle" | "writes" | "there">("writes");
  const next: TrailCommit = { id: "c3950aa7d2", message: "Prove the rounding in `cart.test.ts`", author: coder, kind: "test", pending: state === "writes", at: state === "there" ? now : undefined, files: 1, added: 34 };
  return (
    <>
      <CommitTrail
        commits={branch === "main" ? [...(state === "idle" ? [] : [next]), ...main] : others[branch] ?? []} branch={branch} branches={["main", "invoice-pdf", "webhook-retries", "old/checkout"]}
        onBranchChange={(b) => wait(500).then(() => { if (b === "old/checkout") throw new Error("“old/checkout” was deleted last week."); setBranch(b); })}
        refs={{ "cart.ts": "packages/cart, 14 commits", "invoice-pdf": "3 commits, merged by Mara Lind" }} defaultOpen="e02c6d9715ab48cd" now={now} hasMore onMore={() => wait(700).then(() => { throw new Error("The older commits didn't load. Try it again."); })}
      />
      {branch === "main" && <Button size="sm" variant="secondary" onClick={() => setState(state === "writes" ? "there" : state === "there" ? "idle" : "writes")}>{state === "writes" ? "Let it land" : state === "there" ? "Take it back" : "Commit"}</Button>}
    </>
  );
}

const long: TrailCommit[] = [
  { id: "m2", message: "Merge `design-tokens` into `main`", author: kai, at: now - 2 * HOUR, kind: "merge", commits: Array.from({ length: 40 }, (_, i): TrailCommit => ({ id: `t${i}`, message: i % 7 ? `Move \`${["button", "badge", "dialog", "table", "select"][i % 5]}.css\` to tokens` : "Fix what the last one broke", author: i % 3 ? coder : kai, at: now - (3 + i) * HOUR, kind: i % 7 ? "refactor" : "fix", files: 1 })) },
  ...Array.from({ length: 70 }, (_, i): TrailCommit => ({ id: `l${i}`, message: ["Update the packages", "Fix the date in the footer", "Test the empty cart"][i % 3], author: i % 2 ? coder : mara, at: now - (4 + i * 2) * DAY, kind: ["chore", "fix", "test"][i % 3] })),
];

export default function Demo() {
  return (
    <Stack width={640}>
      <Live />
      <Label>With the branch a merge brought in</Label>
      <CommitTrail commits={main} branch="main" defaultExpanded={["9be20f11c4e07d52"]} now={now} />
      <Label>A merge of 40, and 70 more below it</Label>
      <CommitTrail commits={long} branch="main" limit={6} now={now} />
      <Label>One commit, loading, and nothing yet</Label>
      <CommitTrail commits={[{ id: "f00dfeed", message: "", author: { id: "you", name: "You", kind: "person" }, at: now }]} now={now} />
      <CommitTrail commits={[]} branch="main" loading />
      <CommitTrail commits={[]} branch="new-idea" />
    </Stack>
  );
}
