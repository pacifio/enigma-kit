import { useEffect, useState } from "react";
import { RepoMap, type RepoAgent, type RepoFile } from "@/components/ui/repo-map";
import { Stack } from "../kit";

const sizes: Record<string, Record<string, number>> = {
  "src/lib": { "auth.ts": 320, "session.ts": 240, "token.ts": 130, "http.ts": 410, "dates.ts": 88, "money.ts": 142, "index.ts": 24, "env.ts": 31, "log.ts": 52 },
  "src/components": { "LoginForm.tsx": 210, "OrderTable.tsx": 540, "Dialog.tsx": 190, "Button.tsx": 74, "Avatar.tsx": 41, "Toast.tsx": 96, "Sidebar.tsx": 260, "index.ts": 18 },
  "src/routes": { "orders.tsx": 380, "login.tsx": 120, "settings.tsx": 290, "invoices.tsx": 330 },
  "src/server": { "db.ts": 460, "orders.ts": 610, "refunds.ts": 350, "webhooks.ts": 280, "queue.ts": 170 },
  tests: { "auth.test.ts": 230, "orders.test.ts": 480, "refunds.test.ts": 310 },
  docs: { "setup.md": 140, "how-we-round-prices-and-why-it-is-harder-than-it-looks.md": 190 },
};
const base: RepoFile[] = [...Object.entries(sizes).flatMap(([dir, list]) => Object.entries(list).map(([name, lines]) => ({ path: `${dir}/${name}`, lines }))), { path: "package.json", lines: 64 }, { path: "README.md", lines: 90 }, { path: "src/lib/empty.ts", lines: 0 }];
const team = [{ id: "auth", name: "Auth agent", task: "Adding token refresh" }, { id: "orders", name: "Orders agent", task: "Splitting the order table" }, { id: "tests", name: "Test agent", task: "Covering refunds" }];
/** One row per step: where each of the three is. A star means that it only reads */
const path = [
  ["src/lib/auth.ts", "src/server/orders.ts", "tests/auth.test.ts*"],
  ["src/components/LoginForm.tsx", "src/server/orders.ts", "tests/refunds.test.ts"],
  ["src/lib/session.ts", "src/components/OrderTable.tsx", "tests/refunds.test.ts"],
  ["src/lib/session.ts", "src/lib/session.ts", "src/server/refunds.ts*"],
  ["src/lib/token.ts", "src/routes/orders.tsx", "tests/auth.test.ts"],
  ["src/lib/http.ts", "src/routes/orders.tsx", "tests/orders.test.ts"],
];
const story = (t: number): { files: RepoFile[]; agents: RepoAgent[] } => ({
  agents: team.map((a, i) => ({ ...a, file: path[t][i].replace("*", ""), action: path[t][i].endsWith("*") ? "read" : "edit" })),
  files: base.map((f) => {
    const edits = path.slice(0, t).flatMap((row, s) => row.flatMap((p, i) => (p === f.path ? [{ agent: team[i].id, added: 12 + ((s * 23 + i * 31) % 60), removed: (s * 7 + i * 5) % 20 }] : [])));
    return { ...f, lines: f.lines + edits.reduce((n, e) => n + e.added - e.removed, 0), edits };
  }),
});
const areas = ["api", "app", "core", "jobs", "mail", "pay", "search", "ui", "web", "auth", "cli", "data"];
const large: RepoFile[] = Array.from({ length: 3000 }, (_, i) => ({ path: `packages/${areas[Math.floor((i * i) % 97 / 8.2) % 12]}${i % 41 === 0 ? `-${i % 9}` : ""}/src/module-${i}.ts`, lines: 8 + Math.round(((i * 37) % 101) ** 2 / 14) + (i % 211 === 0 ? 1900 : 0), edits: i % 173 === 0 ? [{ agent: `a${i % 5}`, added: 9 + (i % 80), removed: i % 13 }] : undefined }));
const crowd: RepoAgent[] = Array.from({ length: 6 }, (_, i) => ({ id: `a${i}`, name: i === 4 ? "Agent for the migration of all date handling" : `Agent ${i + 1}`, file: i === 5 ? undefined : large[i * 173 + 173].path }));
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [t, setT] = useState(3);
  const [failed, setFailed] = useState(true);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setT((n) => (n + 1) % path.length), 2600);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack width={720}>
      <RepoMap title="shop/web" branch="feat/token-refresh" {...story(t)} />
      <RepoMap title="One agent's files" branch="main" {...story(5)} defaultAgentId="auth" height={220} rows={4} />
      <RepoMap title="platform" branch="chore/a-long-branch-name-that-says-everything-twice" files={large} agents={crowd} rows={4} />
      <div style={half}>
        <RepoMap title="One file" files={[{ path: "notes.md", lines: 12 }]} height={120} />
        <RepoMap title="New repository" files={[]} height={120} />
        <RepoMap title="shop/app" files={[]} height={120} loading />
        <RepoMap title="shop/api" files={failed ? [] : base} height={120} error={failed ? "The repository couldn't be read." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
