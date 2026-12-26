# Prompt Bar (Beautiful UI)

A composer with @ for sources, / for commands, a model menu and dictation. Rounded or pill.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/prompt-bar.tsx` |
| Current version | `npm run sync:beautiful -- prompt-bar` writes `src/beautiful/official/components/primitives/PromptBar.tsx` |
| Closest in affectUI | [Chat Composer](../components/chat-composer.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#prompt-bar |

## The idea worth taking

@ and / open the same menu in the same place, with a hint line at its foot.

## Decision: base for the spec

Use it as the starting point for chat-composer and add what the spec asks for: IME, drafts, attachments, states. It needs the glimm package.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
