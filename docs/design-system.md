# Design system

Rules for everything the app draws. Read before any interface change; mockups follow them too.

## Text
- **No all caps, anywhere** (owner, 2026-12-28: banned). Not by `text-transform`, not by small caps, not typed that way.
  Titles are in sentence case: "Flood in the wadi". Only real abbreviations keep their capitals (DWG, STEP, EN).
  `app/test/design.test.mjs` fails when a style brings capitals back.
- Titles stand out by size, weight and colour:

| Level | Where | Style |
|---|---|---|
| Heading | sections of the Library and Projects tabs (`h2`) | 15 px, semibold, `--ink`; the first letter is made a capital, categories are often stored in lowercase |
| Panel title | Layers, Options, Info (`.ph`) | 13 px, semibold, `--ink` |
| Group title in a panel | Ground, Layout, Saved views (`.gh`) | 12 px, semibold, orange: `--acc` in light, `--acc2` in dark |
| Text | everything else | 12 to 13 px, regular, `--ink`; secondary text `--mid` |

## Colours
- Only the CSS variables at the top of `app/viewer/index.html`. No new colours.

## Time
- A model that plays from a start to an end gets the timeline tile, in the middle above the bottom bar; the user may drag it away. Everything about time is in it: no play checkbox, hour slider or time label beside it.
- Motion that only repeats (air, water in a pipe) gets a checkbox and no tile.

## Offers
- Something the user may do with the open model is a line at the top, between the panels and the view bar (`#upline`): a title, one short sentence, one orange button, "Not now". One at a time, and never again after "Not now".

## Lists of models
- Two ways to show the same things are one fused switch (`.seg`) with an icon each, the active one orange. An order is a menu (`.dd`) that names the current choice.
- Going from one to the other glides (260 ms), and not at all when the system asks for less motion.

## Choices
- One of several: radio buttons, one per line (`.cbx.rd`). On or off: a checkbox (`.cbx`). The whole line is clickable; long text wraps to the left.
- A button that takes something back (Reset) is filled orange while there is something to take back, and grey otherwise.
