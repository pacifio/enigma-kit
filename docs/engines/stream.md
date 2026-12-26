# Text that streams or changes

Text that arrives or changes while people read it: answers, chats, edits.

Copy from: `src/components/ui/response-stream.tsx`. It handles stopping, continuing, failing and selecting text in the middle of it all, and is the building block for chats.

## Skeleton

```tsx
"use client";

import { useRef } from "react";
import { Announce, plural, RichText, Style, useFollow, useWordStream } from "@/kernel";
import { CodeBlock } from "@/components/ui/code-block-clean";
import { Button } from "@/components/ui/button-clean";

type Message = { id: string; from: string; text: string; streaming?: boolean };

export function Thread({ messages }: { messages: Message[] }) {
  const box = useRef<HTMLDivElement>(null);
  const { following, unseen, jump } = useFollow(box, messages.length);
  const last = messages[messages.length - 1];
  return (
    <section className="ds-thread">
      <Style name="thread">{css}</Style>
      <div ref={box} className="ds-thread__scroll" tabIndex={0} role="log" aria-live="off" aria-label="Conversation">
        <div>{messages.map((m) => <Answer key={m.id} message={m} />)}</div>
      </div>
      {!following && <Button size="sm" variant="secondary" onClick={jump}>{unseen ? `${plural(unseen, "new message")}` : "To the end"}</Button>}
      {/* Said once it is complete – a live region around streaming text reads every word again and again */}
      <Announce>{last && !last.streaming ? `${last.from}: ${last.text}` : ""}</Announce>
    </section>
  );
}

function Answer({ message }: { message: Message }) {
  const { shown, done } = useWordStream(message.text, { streaming: !!message.streaming });
  return <article aria-busy={!done}><RichText text={shown} streaming={!done} code={(b) => <CodeBlock code={b.text} language={b.lang || "text"} />} /></article>;
}
const css = `
.ds-thread { position: relative; }
.ds-thread__scroll { max-height: 420px; overflow: auto; }
.ds-thread__scroll:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
`;
```

## Rules

- **Model output is never HTML.** `RichText` turns the small part of Markdown that models use into React nodes, and only real web links become links.
- **Text only grows at its end.** Nothing already on screen moves, re-wraps into another block or changes its style. A half-arrived marker or code fence is handled by `RichText`; a half-arrived word waits in `useWordStream`.
- **An even pace.** Models send in bursts; `useWordStream` evens that out and speeds up when it falls behind.
- **Follow only at the end.** As soon as someone scrolls up, stay where they are and offer a way back (`useFollow`).
- **Stopping keeps every word**, and Continue goes on from there. A failure keeps them too and offers Retry.
- **People select text while it arrives.** Changing a text node clears the selection in it, so let the screen wait until they are done. The full text is in the data anyway.
- **The footer keeps its height** through streaming, stopped, failed and done, so buttons are where people aim.
- A blurred or fading tail on the last few characters makes uneven streaming look smooth. Beautiful UI's streaming-text shows it.
- Enter sends, Shift and Enter break the line, and Enter while composing Japanese, Chinese or Korean does neither (`e.nativeEvent.isComposing`).

## Traps

- A cursor block after the last word that sits on a line of its own at every wrap. Keep it inside the last text node.
- Splitting text into one span per letter. Screen readers spell it out.
- Copy that includes the citation chips. Build the clean text from the data, not from the page.

## The 11 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 6 | [Response Stream](../../specs/components/response-stream.md) | 1 | L | `useWordStream`, `StatusGlyph`, `AgentMark`, `formatDuration`, `formatCount`, `RichText` |
| 23 | [AI Answer](../../specs/components/ai-answer.md) | 1 | L | `useWordStream`, `useControllable`, `RichText` |
| 24 | [Inline Diff](../../specs/components/inline-diff.md) | 1 | L | `useRoving`, `useControllable`, `Announce` |
| 25 | [Run Controls](../../specs/components/run-controls.md) | 1 | L | `useControllable`, `useWordStream`, `formatClock`, `StatusGlyph` |
| 54 | [Cited Answer](../../specs/components/cited-answer.md) | 2 | L | `useRoving`, `Fold`, `useControllable` |
| 55 | [Collaboration Stream](../../specs/components/collaboration-stream.md) | 2 | L | `useWordStream`, `AgentMark`, `formatAgo`, `useRoving`, `useFollow` |
| 56 | [Mail Compose](../../specs/components/mail-compose.md) | 2 | L | `useWordStream`, `useControllable` |
| 101 | [Extraction Review](../../specs/components/extraction-review.md) | 3 | L | `useNodeBoxes`, `curve`, `Wire`, `useRoving`, `useControllable` |
| 102 | [Source Map](../../specs/components/source-map.md) | 3 | L | `useNodeBoxes`, `curve`, `Wire`, `useReducedMotion` |
| 103 | [Writing Assistant](../../specs/components/writing-assistant.md) | 3 | L | `useWordStream`, `useControllable`, `RichText`, `useFollow` |
| 145 | [Agent Cursors](../../specs/components/agent-cursors.md) | 4 | XL | `useWordStream`, `prefersReducedMotion`, `AgentMark` |
