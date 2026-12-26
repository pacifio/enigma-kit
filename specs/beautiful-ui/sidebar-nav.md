# Sidebar Nav (Beautiful UI)

A collapsible sidebar with chats, where the hover highlight glides from row to row.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/sidebar-nav.tsx` |
| Current version | `npm run sync:beautiful -- sidebar-nav` writes `src/beautiful/official/components/primitives/SidebarNav.tsx` |
| Closest in affectUI | [Research Sidebar](../blocks/research-sidebar.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#sidebar-nav |

## The idea worth taking

Every icon sits on the same vertical line open and closed, so collapsing moves nothing sideways.

## Decision: base for the spec

Use it as the starting point for SidebarFrame, which all five sidebar blocks share.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
