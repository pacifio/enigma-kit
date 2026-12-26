# Asking a person

An agent stops and asks a person. The part of an agent product where mistakes cost the most.

Copy from: `src/components/ui/approval-card.tsx`. It has the lock, the promise, the failure, the countdown and the resolved line; most of this family differs in what it asks, not in how.

## Rules

- **Say what will happen, then to what exactly.** "Refund $84.20 to order 4821" is the title. The preview lists every file, person or amount. Nobody should approve something they didn't see.
- **Nothing is focused when it appears.** A person typing must not approve by hitting Enter. Approving by key takes Cmd or Ctrl with Enter, from inside the card.
- **Denying is as easy as approving**: same size, same place, one key.
- **Lock with a ref, not with state.** Two clicks in one frame both see the old state.
- **`onDecide` may return a promise.** The card shows that it works, and if it fails the request is open again with the reason. Never "Approved" before it is true.
- **Running out of time means no.** The clock stands still while someone reads. Expired is its own state with its own words and "Ask again".
- **"Always" has a scope next to it** ("for this repository"), and isn't offered for anything that can't be undone.
- **The decision stays** as one line: who, what, when.
- High risk gets the red button and one more sentence, not three warnings.

## Number keys

Single keys are good for people who decide a lot, and dangerous while they type.

```tsx
"use client";

import { useEffect } from "react";

const typing = (target: EventTarget | null) => target instanceof Element && !!target.closest("input, textarea, select, [contenteditable='true'], [role='textbox']");

/** Calls pick(0) for "1", pick(1) for "2" … while `active`, and never while someone types */
export function useNumberKeys(active: boolean, count: number, pick: (index: number) => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || typing(e.target)) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= count) {
        e.preventDefault();
        pick(n - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, count, pick]);
}
```

## Test these every time

1. Two fast clicks send one decision.
2. A rejected promise leaves the request open and shows why.
3. Expiry counts as no and is announced.
4. No focus moves when the card appears.

## Traps

- Disabling both buttons while it works. The person can't see which one they pressed. Spin the pressed one, disable the other.
- Two components with two countdowns for one request. Take `expiresAt` from the data and let both read it.

## The 5 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 5 | [Approval Card](../../specs/components/approval-card.md) | 1 | M | `useControllable`, `useNow`, `formatClock`, `Announce` |
| 19 | [Handoff Request](../../specs/components/handoff-request.md) | 1 | S | `useNow`, `formatDuration`, `useControllable`, `AgentMark` |
| 20 | [Autonomy Dial](../../specs/components/autonomy-dial.md) | 1 | M | `useGlide`, `useControllable`, `useRoving` |
| 21 | [Decision Card](../../specs/components/decision-card.md) | 1 | M | `useControllable`, `useRoving`, `Fold` |
| 22 | [Permission Request](../../specs/components/permission-request.md) | 1 | M | `useControllable`, `useNow`, `formatClock` |
