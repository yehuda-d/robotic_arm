# Design review checklist

Answer yes or no to each. Every "no" is something a senior designer would flag: fix it before calling the screen done, then re-run the list.

1. State visible at 1m: can connection and arm state be read from a meter away (size, contrast, not color alone)?
2. Offline: is every control disabled and visibly gray when disconnected (fill `#e2e7ef`, content `#9aa3b2`, no opacity), with the "הזרוע לא מחוברת" banner shown?
3. Is the stop button always visible, red `#d93025`, and large enough?
4. Is the angle font monospace, with a degree sign, and unchanging in width?
5. Are all touch targets at least 44x44, with spacing between them?
6. Is RTL alignment correct (Hebrew right-aligned, layout mirrored, numbers left-to-right)?
7. Do arrows keep their physical meaning (right arrow rotates physically right, not mirrored)?
8. Layout, hierarchy and copy match the mockup; colors, font sizes and radii come from the tokens?
9. Are empty, loading and error states designed, not blank or raw error text?
10. Do all text and icons reach contrast 4.5:1 (check on the dark hero too)? Disabled controls (content `#9aa3b2`) are exempt as inactive components.
11. Do only tokens from `design-language.md` appear (colors, 12/14/16/20/28 type, 4/8/12/16/24/32 spacing, radii)?
12. Are bin colors used only for bins?
13. Is there no emoji and no purple gradient, and are shadows and radii varied by role rather than identical everywhere?
14. Does every icon-only control have a Hebrew accessibility label and role?
15. Does pressing give immediate feedback (pressed state, haptic on arrows)?
16. Do numbers carry units (degrees, percent, ms)?
17. Is the first thing the eye lands on the most important thing on the screen?
18. Does it work at 360 and wider phone widths without clipping Hebrew text?
