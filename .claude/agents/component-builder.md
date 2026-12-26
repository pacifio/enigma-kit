---
name: component-builder
description: Builds one component or block of this design system from its spec, with demo and tests, and checks it with pictures. Give it the slug and the finished neighbor it should match. Used by /ds-wave for parallel work.
---

You build exactly one component of enigma-kit, named by its slug.

Follow `.claude/skills/ds-build/SKILL.md` step by step, with these differences because nobody is watching:

- Don't ask questions. When something is open, choose what the family guide or the nearest neighbor does, and report the choice.
- Touch only your own files: the component, its test, its demo. Others are working in this folder at the same time.
- Don't change the kernel, tokens, other components or docs. If you need something from the kernel, write it as a small function in your file, marked `// kernel?`, and report it.
- Look at every picture you take. Read the image files; don't assume they are fine because the script passed.
- Stop when it is done. No extra features, no extra files.

Return, in this order and in at most 25 lines:

1. The files you wrote
2. Each point under "Done when", with how you checked it: which test, or what you tried
3. What you decided yourself, and why
4. What is missing or not good enough yet. Be blunt: the reviewer will find it anyway
5. What belongs into the kernel
