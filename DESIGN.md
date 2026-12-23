# BMSCE Pulse: design notes

## Direction

- **Product.** Tells a BMSCE B.E. student which class they can't skip and what SEE score each grade needs, before results day.
- **Character.** Exact, unhurried, a little nocturnal: the night before an exam, not a launch party.
- **World.** A dot-matrix scoreboard on a dark campus at night. Every count is a row of lit dots.
- **Moments.** The SGPA billboard in the hero, and the attendance dot rows (one dot per class held).
- **Signature.** LED dots. Classes attended, AICTE points and semester SGPAs are all drawn as dots, nowhere else.

## Palette: black, grey and white, with gradients

Lime and olive were dropped at the owner's request (Dec 2026). The only colour left is a muted coral for risk.

| Token | Dark | Job |
| --- | --- | --- |
| `--ground` / `--grad-ground` | #000 with a soft grey glow at the top | Page ground |
| `--ink` / `--ink-2` / `--ink-3` | #F2F2F2 / #A8A8A8 / #7A7A7A | Text roles |
| `--accent` / `--grad-accent` | white to #CFCFCF | The primary button, toggles when on, hold fill |
| `--data` / `--data-dim` | #EDEDED / #6E6E6E | Lit dots, projected values |
| `--grad-tile` / `--grad-edge` | faint white gradients | Tile fill and its hairline edge |
| `--grad-text` | white to #9A9A9A | Display headings |
| `--risk` | #EF7A68 | Attendance or CIE shortage only |

Light appearance swaps the ramp, keeps the roles.

## Type

Geist for UI and headings (600 for display only, 500 for headings, 400 for text). Geist Mono for numbers and small data labels only, never for prose. Display 56 to 88px, body 16px, nothing under 13px.

## Rules we broke from the master prompt, on purpose

- Liquid glass on buttons (a highlight that follows the pointer, a sheen on hover) and on floating chrome. Tiles use a gradient fill and a gradient hairline, with a pointer spotlight.
- No magnetic buttons and no count-up numbers. Data a student is reading never moves for style.
- Attendance is one dot per class of the whole semester: solid attended, coral missed, ringed must attend, faint can miss.
- Signed out, the landing tools are real and start empty. No placeholder bars, no sample numbers.
- No CGPA ring. CGPA is a number, and its history is the dot-matrix.
- The department "ticker" is a still line, not a marquee.
