import { useState } from "react";
import { AgentCheckpoints } from "@/components/ui/agent-checkpoints";
import type { Checkpoint } from "@/kernel";
import { Stack } from "../kit";

const start: Checkpoint[] = [
  { id: "c1", title: "Reproduced the wrong total", at: 9_000, cost: 0.02 },
  { id: "c2", parentId: "c1", title: "Rounded every item", at: 64_000, cost: 0.05, files: ["src/cart/total.ts"] },
  { id: "c3", parentId: "c2", title: "Tests fail, 4 of 12", status: "failed", at: 131_000, cost: 0.03, files: ["src/cart/cart.test.ts"] },
  { id: "c4", parentId: "c1", title: "Rounded once, at the end, and removed the helper that nothing else used any more", at: 169_000, cost: 0.04, files: ["src/cart/total.ts", "src/cart/round.ts"] },
  { id: "c5", parentId: "c4", title: "Running the cart suite", status: "running", at: 214_000, cost: 0.01 },
];

export default function Demo() {
  const [points, setPoints] = useState(start);
  const [head, setHead] = useState("c5");
  return (
    <Stack width={460}>
      <AgentCheckpoints
        task="Fix the checkout total" checkpoints={points} head={head}
        onRewind={async (c) => {
          await new Promise((r) => setTimeout(r, 600));
          const id = `r${points.length}`;
          setPoints((p) => [...p.map((x) => (x.status === "running" ? { ...x, status: "stopped" as const } : x)), { id, parentId: c.id, title: "Trying another way", at: p[p.length - 1].at + 20_000, status: "running" }]);
          setHead(id);
        }}
      />
    </Stack>
  );
}
