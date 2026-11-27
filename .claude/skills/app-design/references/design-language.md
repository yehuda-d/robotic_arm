# SortArm design language

Source of truth: spec section 7 (`docs/superpowers/specs/2026-11-27-sortarm-app-design.md`). Values marked "from mockup" were extracted from the approved mockups.

## Approved mockups (open before drawing)
- `.superpowers/brainstorm/717-1795777720/content/logo-v2.html` (logo options; Home uses logo B, the splash uses logo C vertical)
- `.superpowers/brainstorm/717-1795777720/content/manual-control-v2.html` (manual control, idle and pressing-right states; the screen must match it exactly)
- `.superpowers/brainstorm/717-1795777720/content/dashboard-directions.html` (Home "combined" direction)

## Mockups versus tokens
Mockups are 320px sketches. Tokens win on colors, exact font sizes and radii; mockups are authoritative for layout and hierarchy only. Any mockup color that is not a token maps to the nearest token. In particular: `#6b7588` used as text, labels or inactive tabs in the mockups (manual-control-v2.html legend, dashboard tab bar) maps to text-muted `#5a6476`; `#4fd1c5` maps to teal `#3fd0c0`.

## Colors
| Token | Value | Use |
|---|---|---|
| navy | `#123a6b` | primary controls, home button, close-gripper |
| hero-dark | `#0b1f3a` | gradient end, darkest |
| hero-mid | `#0f2a4c` | gradient mid (from mockup) |
| hero-bright | `#1d5590` | gradient light corner |
| teal | `#3fd0c0` | accent, active wedge, connected dot |
| teal-dark | `#21a99a` | fills and icons only; never text on light backgrounds (use `#0f7f72` for teal text on light) |
| teal-text-on-light | `#0f7f72` | open-gripper label, "rotating" hint (from mockup) |
| teal-tint | `#e3f6f3`, border `#b9e8e1` | open-gripper button fill (from mockup) |
| teal-on-dark | `#7ff0e2` | connection pill text on hero (from mockup) |
| background | `#eef1f6` | screen background |
| card | `#ffffff` | cards, pad, rocker |
| hairline | `#e1e6ee` | inset 1px borders on white (from mockup) |
| segmented-track | `#e2e7ef` | segmented control track (from mockup) |
| text | `#152033` | primary text on light (from mockup) |
| text-muted | `#5a6476` | secondary text on light, everywhere (at least 4.5:1 on `#eef1f6`); `#6b7588` is reserved for the grey bin |
| disabled-fill | `#e2e7ef` | disabled control fill (no opacity tricks) |
| disabled-content | `#9aa3b2` | disabled icon and text color (opacity is not used for disabled) |
| camera-placeholder | `#1a2233` to `#121826`, icon `#8b97ad` | camera area (from mockup) |
| stop-red | `#d93025` | stop button (and destructive confirmation) only |

### Bin colors: reserved for bins only
| Bin | Value |
|---|---|
| blue | `#2f6fd6` |
| yellow | `#f2b705` |
| brown | `#9a6238` |
| green | `#2e9e5b` |
| purple | `#7a5af5` |
| grey | `#6b7588` |

Never use these for buttons, links, charts, status or decoration (muted text is `#5a6476`, not the grey bin color). Bin chips, bin illustrations, bin progress bars and a waste item's bin tag are the only places they appear.

## Hero gradient
Dark header on Home and Manual control (from mockup):
`radial-gradient(120% 90% at 85% 0%, #1d5590 0%, #0f2a4c 55%, #0b1f3a 100%)`
In React Native use an SVG gradient approximating it (light corner top-right, falling to `#0b1f3a`). Text on it is white; muted text is white at 72% opacity at minimum (verify contrast).

## Typography
- Text: Heebo (Hebrew). Numbers and angles: monospace (Consolas / SF Mono / platform monospace) so digits do not jitter.
- Scale: 12, 14, 16, 20, 28. Nothing else. Joint angle readout 16 monospace semibold; screen titles 20 bold; the logo wordmark or a hero number may use 28.
- Weights: 400 body, 600 labels and numbers, 700 titles and primary buttons.

## Spacing
4 / 8 / 12 / 16 / 24 / 32 only. Screen horizontal padding 16. Gap between sibling cards 8 to 12.

## Radii
- 12: cards (joint cards, list cards, segmented control).
- 16: large controls (D-pad wedges, grip buttons, camera area).
- Pill (999): status pills (connection tag, bin tag).
- The D-pad and home button are circles; the rocker is a stadium (radius half its width).

## Components seen in the mockups
- Connection pill: teal dot with 3px halo, text "מחובר · 18ms", teal-on-dark text on 14% teal fill, 1px 28% teal border.
- Joint card on the dark hero (4 across: base, right, left, gripper): label 12, value monospace. Default fill `rgba(255,255,255,.07)` with border `rgba(255,255,255,.1)`; active (moving joint) fill `rgba(63,208,192,.16)` with border `#3fd0c0`.
- D-pad: white circle 186, wedges 58, active wedge teal with 6px 18% halo and dark arrow; center home button navy circle 60.
- Rocker (forward/back): white stadium 64x186.
- Gripper buttons: two equal buttons, open (teal-tint) and close (navy).
- Footer: speed segmented control (איטי / רגיל / מהיר) and the red stop button.
- Shadow: one soft elevation for floating white controls (`0 6px 18px rgba(16,36,70,.10)`); not every block gets one.

## Icons and logo
lucide-react-native for icons; the logo and bin illustrations are react-native-svg following the mockups. Arrows keep their physical meaning in RTL: a right arrow means rotate or move physically right, never mirrored.

## Bans
- No emoji anywhere in the UI.
- No purple-to-blue (or any purple) gradients; the only gradient is the navy hero.
- No identical shadow and radius on every block; vary by role (card 12, control 16, pill 999).
- Bin colors never used for non-bins.
- No new colors or sizes outside this file.
- No default system blue links or buttons.
