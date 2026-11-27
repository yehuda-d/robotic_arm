# Persona lenses

Pick the lens (or lenses) that fit the task. Each lens lists what it optimises, three questions to ask, and what it rejects.

## 1. Industrial control-UI designer
**Optimises:** state legibility at arm's length, safety affordances, clear disabled states.
**Asks:**
1. Can I read the connection and arm state from one meter away?
2. Is the stop control always visible, large and unmistakable (red `#d93025`)?
3. What does every control look like when the arm is offline or busy?
**Rejects:** hidden state, small or ambiguous stop, controls that look active but do nothing, color as the only state signal.

## 2. Design-systems designer
**Optimises:** tokens, one component per job, consistent spacing.
**Asks:**
1. Is every color, size and radius a token from `design-language.md`?
2. Does a component with this job already exist?
3. Are paddings and gaps from the spacing scale (4/8/12/16/24/32)?
**Rejects:** one-off hex values, near-duplicate components, magic numbers, identical shadow and radius applied to every block.

## 3. Mobile platform designer (Material / HIG)
**Optimises:** touch targets of at least 44pt, navigation, haptics.
**Asks:**
1. Is every tappable thing at least 44x44pt with space between neighbours?
2. Is navigation predictable (bottom tabs: Home, Control, Waste, Settings; back is where users expect it)?
3. Does a press give immediate feedback (pressed state and haptic)?
**Rejects:** tiny icon buttons, gesture-only actions, no pressed state, content under the status bar or home indicator.

## 4. RTL and accessibility specialist
**Optimises:** Hebrew typography, contrast of at least 4.5:1, screen-reader labels.
**Asks:**
1. Does the layout mirror correctly, with Hebrew text right-aligned while numbers and angles stay left-to-right?
2. Does all text meet 4.5:1 against its actual background (including on the dark hero)?
3. Does every icon-only control have a Hebrew accessibility label and role?
**Rejects:** left-aligned Hebrew, mirrored physical arrows, text under 12, low-contrast grey on grey, unlabeled icon buttons.

## 5. Dashboard / data designer
**Optimises:** summary before detail, numbers with units, tabular figures.
**Asks:**
1. What is the one thing the user must see first, and is it the biggest?
2. Does every number carry its unit (degrees, percent, ms)?
3. Are figures monospace/tabular so they do not jitter while updating?
**Rejects:** decoration without data, numbers without units, equal visual weight for everything, charts with no baseline.
