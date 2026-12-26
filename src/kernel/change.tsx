"use client";

import { ArrowDown02Icon, ArrowUp02Icon } from "@hugeicons/core-free-icons";
import { Badge } from "../components/ui/badge-clean";
import { formatPercent } from "./format";
import { useRolling } from "./motion";

/* How a number moved, and a number that moves. Every metric card shows both the same way. */

/** A change from zero has no percentage (it is infinite), so there is nothing to print then */
const isChange = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** "up 12.4%" – the change for people who can't see the arrow; empty if there is none */
export const changeWords = (value: number | null | undefined) => (!isChange(value) ? "" : value === 0 ? "no change" : `${value > 0 ? "up" : "down"} ${formatPercent(Math.abs(value), 1)}`);

/** The arrow is the direction, the color the judgement. A share: 0.124 is 12.4% more. Other metric cards use it too */
export function Change({ value, lowerIsBetter }: { value: number | null | undefined; lowerIsBetter?: boolean }) {
  if (!isChange(value)) return null;
  return <Badge tone={value === 0 ? "neutral" : value > 0 === !lowerIsBetter ? "success" : "danger"} icon={value === 0 ? undefined : value > 0 ? ArrowUp02Icon : ArrowDown02Icon}>{formatPercent(Math.abs(value), 1)}</Badge>;
}

/** A number that counts, as a part of its own: sixty frames a second redraw this and not the card around it */
export function Rolling({ value, format, duration }: { value: number; format: (n: number) => string; duration?: number }) {
  return <>{format(useRolling(value, duration))}</>;
}
