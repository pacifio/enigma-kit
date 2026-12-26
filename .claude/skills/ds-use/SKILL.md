---
name: ds-use
description: Chooses components from this design system for a screen or feature and brings them into an app with real data. Use when the user describes an interface they need ("show what our agents are doing", "let people approve refunds") rather than a component to build.
argument-hint: "[what the screen has to do]"
---

# Use the kit for: $ARGUMENTS

1. **Find out what people have to decide on this screen.** Not what data there is. One screen, one main question: what needs me, what is happening, what did it cost, what went wrong.
2. **Pick components.** Search `catalog.json` (`name`, `about`, `section`) and read the "When to use" and "When not to use" parts of the reference files of the best two or three. Usual answers:

   | Question | Start with |
   | --- | --- |
   | What needs me? | agent-inbox, approval-card. Many decisions in a row: review-center |
   | What is it doing right now? | agent-trail, thinking-state. As a card: agent-monitor |
   | Who does what? | agent-tree. Over time: agent-lanes |
   | Where did the time go? | trace-waterfall |
   | What does it cost? | token-budget, cost-waterfall, usage-meter |
   | What did it change, and can I undo it? | agent-ledger |
   | What happened while I was away? | away-summary, agent-recap |
   | An answer in a chat | response-stream, ai-answer |
   | A page for one run, or for all agents | run-inspector, mission-control |

3. **Prefer what is built.** `npm run coverage` tells you. If the right one isn't, offer to build it with `/ds-build`, and name the closest finished one as the alternative.
4. **Two or three components, not eight.** Each fact is shown in one place.
5. **Map the data once.** Write one function from the app's backend to `Run` (`docs/data-model.md`), with tests. Never shape data inside a component.
6. **Bring it into the app** as `docs/use-in-your-app.md` describes: tokens, kernel, the components and what they import, licenses.
7. **Wire every callback** to something real, or leave it out so the button isn't there.
8. **Check it with real, ugly data**: long names, failures, nothing at all, hundreds of rows, dark mode, a phone.
