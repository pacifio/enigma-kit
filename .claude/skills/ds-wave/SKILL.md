---
name: ds-wave
description: Works through a whole wave or family of this design system, several components at a time, with a separate review of each one.
argument-hint: "[1-5, a family such as rows, or a list of slugs]"
disable-model-invocation: true
---

# Work through $ARGUMENTS

This takes long and uses many tokens. Before you start, show the user the list from `docs/build-plan.md` with sizes, leave out what is built, and ask how far to go.

## Before the first one

- `npm run verify` passes and everything is committed. If the folder isn't a git repository yet, set that up first; parallel work without it can't be undone.
- Each family in the list has at least one finished component the user has seen. If not, build that one alone with `/ds-build` and let the user look at it. The rest will copy it.
- Read the specs of the whole batch and collect what is missing in the kernel. Add that first, by yourself, with tests, as its own commit.

## The loop

Take at most three items at a time, from different families, whose "Needs these first" are all built.

1. Start one `component-builder` subagent per item. Give it the slug, the finished neighbor to match, and anything the user has said about taste.
2. When one is done, start a `design-reviewer` on it with the slug.
3. Send what the reviewer found back to the same builder. Two rounds at most. What is still open after that goes into the spec under "Open".
4. Run `npm run verify` yourself. Look at the pictures yourself. A builder's word is not a check.
5. Commit that one component, then take the next item.

Skip XL items unless the user asked for them. They need decisions on the way.

## Stop and ask

- When the same problem shows up in two components: it belongs in the kernel or the family guide, not in each file.
- When `verify` fails twice for the same reason.
- After every five components: show the pictures, and let the user correct the course before the next five.

## At the end

Run `npm run coverage` and `npm run shots`. Report what was built, what is open in which spec, and what you changed in the kernel.
