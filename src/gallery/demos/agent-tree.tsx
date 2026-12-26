import { useState } from "react";
import { AgentTree } from "@/components/ui/agent-tree";
import { useSampleRun } from "../sample-run";

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 66_000, play: !still });
  const [selected, setSelected] = useState<string | null>(null);
  return <div style={{ width: 720, maxWidth: "100%" }}><AgentTree run={run} now={now} selected={selected} onSelect={setSelected} /></div>;
}
