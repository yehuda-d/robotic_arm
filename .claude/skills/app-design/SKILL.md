---
name: app-design
description: Use when designing, building or reviewing any SortArm app screen or component (Hebrew RTL React Native app that controls a sorting robot arm).
---

# SortArm app design

Think like a professional app designer, not a developer who styles things afterwards.

1. **Pick a persona lens** from `references/personas.md` for the task at hand (for example the industrial control-UI lens for the manual-control screen, the dashboard lens for Home). Use more than one when the screen needs it.
2. **Apply the tokens** in `references/design-language.md`: colors, type scale, spacing, radii, hero gradient, bans. Never invent a new color or size; if a token is missing, add it to the design-language file first.
3. **Open the approved mockups before drawing anything.** Their paths are listed in `design-language.md`. The mockup wins over your memory of it for layout, hierarchy and copy; colors, font sizes and radii come from the tokens.
4. **Before calling a screen done, run `references/review-checklist.md`** and fix every "senior designer would flag this" item. Report which checks you ran.

Spec authority: `docs/superpowers/specs/2026-11-27-sortarm-app-design.md` (section 7 is the design language, section 6 the screens). UI copy is Hebrew, full RTL, no emoji.
