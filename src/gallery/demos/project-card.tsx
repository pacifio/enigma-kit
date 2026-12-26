import { useState, type CSSProperties, type ReactNode } from "react";
import { ProjectCard, type ProjectCardProps, type ProjectMember, type ProjectTask } from "@/components/ui/project-card";
import { Label } from "../kit";

const mara: ProjectMember = { id: "mara", name: "Mara Lind" };
const jonas: ProjectMember = { id: "jonas", name: "Jonas Falk" };
const scout: ProjectMember = { id: "scout", name: "Scout", kind: "agent", color: "var(--ds-agent-2)" };
const rounding: ProjectTask[] = [
  { id: "find", label: "Find where the cent comes from", done: true, assignee: "scout" },
  { id: "plan", label: "Agree on one place to round", done: true, assignee: "mara" },
  { id: "fix", label: "Round once, at the end", done: true, assignee: "jonas" },
  { id: "test", label: "Test two coupons on one order", assignee: "scout" },
  { id: "eu", label: "Check how EU orders round", assignee: "mara" },
  { id: "docs", label: "Update the help page", assignee: "scout" },
  { id: "ship", label: "Ship it to everyone", assignee: "jonas" },
];

/** Holds the state. Shipping fails, so the way back can be seen */
function Project({ tasks: first, status: at = "in-progress", ...rest }: Omit<ProjectCardProps, "onTaskChange">) {
  const [tasks, setTasks] = useState(first);
  const [status, setStatus] = useState(at);
  return (
    <ProjectCard
      {...rest} tasks={tasks} status={status}
      onTaskChange={async (id, done) => {
        await new Promise((r) => setTimeout(r, 400));
        if (id === "ship") throw new Error("Shipping needs an approval first. Ask for one.");
        setTasks((l) => l.map((t) => (t.id === id ? { ...t, done } : t)));
      }}
      onStatusChange={async (id) => { await new Promise((r) => setTimeout(r, 400)); setStatus(id); }}
    />
  );
}
const Place = ({ label, height, children }: { label: string; height?: number; children: ReactNode }) => (
  <div style={{ display: "grid", gap: 8, alignContent: "start", minWidth: 0, minHeight: height } as CSSProperties}><Label>{label}</Label>{children}</div>
);
const crowd: ProjectMember[] = [mara, jonas, scout, ...["Ida Berg", "Noor Haddad", "Tomasz Wilk", "Lea Brandt", "Kofi Mensah"].map((name) => ({ id: name, name }))];
const flood: ProjectTask[] = Array.from({ length: 43 }, (_, i) => ({ id: `t${i}`, label: i === 1 ? "Rechnungspositionszusammenfassung for every customer who was moved over from the old shop" : `Move over the orders of week ${i + 1}`, done: i < 17, assignee: crowd[i % crowd.length].id }));

export default function Demo() {
  const people = [mara, jonas, scout];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: "32px 28px", width: 700, maxWidth: "100%" }}>
      <Place label="A list of them. Open one: nothing moves">
        <Project title="Checkout rounding" tasks={rounding} due="Oct 24" members={people} action={{ label: "Open project", onClick: () => {} }} />
        <Project title="Help pages for coupons" tasks={rounding.slice(3, 6).map((t) => ({ ...t, done: true }))} status="in-review" due="Oct 27" members={[mara, scout]} />
        <Project title="Move the old shop's customers" tasks={flood.slice(0, 14).map((t, i) => ({ ...t, done: i < 4 }))} due="Nov 14" members={crowd} />
        <Project title="Faster search" tasks={[]} status="todo" members={[jonas]} />
      </Place>
      <Place label="Open" height={372}><Project title="Checkout rounding" tasks={rounding} due="Oct 24" members={people} defaultOpen action={{ label: "Open project", onClick: () => {} }} /></Place>
      <Place label="Far too many, and very long" height={400}><Project title="Kundenstammdatenabgleich for the shop we took over last year" tasks={flood} due="Nov 14" members={crowd} defaultOpen /></Place>
      <Place label="One, only to read" height={150}><ProjectCard title="Release note" tasks={[{ id: "a", label: "Write it", done: true, assignee: "mara" }]} status="done" members={[mara]} defaultOpen /></Place>
      <Place label="On its way" height={180}><ProjectCard title="Checkout rounding" tasks={[]} status="in-progress" due="Oct 24" members={people} loading defaultOpen /></Place>
      <Place label="Nothing yet" height={150}><ProjectCard title="Faster search" tasks={[]} members={[jonas]} defaultOpen /></Place>
    </div>
  );
}
