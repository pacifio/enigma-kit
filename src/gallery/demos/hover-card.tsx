import { HoverCard } from "@/components/ui/hover-card-clean";
import { Text } from "../kit";

export default function Demo() {
  return (
    <Text>
      <HoverCard
        width={260}
        content={
          <div style={{ display: "grid", gap: 2 }}>
            <strong style={{ fontWeight: 500 }}>Scout</strong>
            <span style={{ color: "var(--ds-muted)" }}>Researches competitors. Running for 4 minutes.</span>
          </div>
        }
      >
        <a href="#hover-card" style={{ color: "inherit" }}>Scout</a>
      </HoverCard>{" "}
      opened a pull request 2 minutes ago
    </Text>
  );
}
