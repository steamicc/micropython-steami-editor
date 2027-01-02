---
name: STeaMi Python
description: A compact MicroPython workspace for the STeaMi board.
colors:
  steami-yellow: '#ffbf23'
  steami-yellow-hover: '#f2ae0c'
  accent-ink: '#916700'
  accent-tint: '#fff5cc'
  graphite: '#15171c'
  on-accent: '#15171c'
  muted-ink: '#5b6270'
  workspace: '#f4f5f7'
  surface: '#ffffff'
  soft-surface: '#eef0f3'
  subtle-surface: '#fafbfc'
  divider: '#e1e4ea'
  field-border: '#7d8592'
  link: '#1d4ed8'
  success-surface: '#e8f5ee'
  success-ink: '#0b5a33'
  warning-surface: '#fff4e5'
  warning-ink: '#8a3b00'
  error-surface: '#fde8e8'
  error-ink: '#8a1c1c'
  danger-fill: '#8a1c1c'
  danger-text: '#ffffff'
  console-surface: '#101216'
  console-ink: '#e6e8ec'
typography:
  interface:
    fontFamily: 'Inter, system-ui, sans-serif'
    fontSize: '0.875rem'
  action:
    fontFamily: 'Inter, system-ui, sans-serif'
    fontSize: '0.8125rem'
  status:
    fontFamily: 'Inter, system-ui, sans-serif'
    fontSize: '0.75rem'
    fontWeight: 500
  code:
    fontFamily: 'JetBrains Mono, ui-monospace, monospace'
    fontSize: '0.84375rem'
    lineHeight: '22px'
  console:
    fontFamily: 'JetBrains Mono, ui-monospace, monospace'
    fontSize: '0.8125rem'
    lineHeight: '18px'
rounded:
  compact: '5px'
  control: '6px'
  segmented: '7px'
  popover: '8px'
  dialog: '10px'
  dot: '50%'
spacing:
  target: '28px'
  row: '26px'
  tabs: '33px'
  touch-target: '44px'
  touch-tabs: '46px'
  dialog-target: '34px'
components:
  button-primary:
    backgroundColor: '{colors.steami-yellow}'
    textColor: '{colors.on-accent}'
    typography: '{typography.action}'
    rounded: '{rounded.control}'
    padding: '0 10px'
    height: '{spacing.target}'
  button-primary-hover:
    backgroundColor: '{colors.steami-yellow-hover}'
  button-outlined:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.graphite}'
    typography: '{typography.action}'
    rounded: '{rounded.control}'
    padding: '0 10px'
    height: '{spacing.target}'
  button-discreet:
    backgroundColor: 'transparent'
    textColor: '{colors.graphite}'
    typography: '{typography.action}'
    rounded: '{rounded.control}'
    padding: '0 10px'
    height: '{spacing.target}'
  button-danger:
    backgroundColor: '{colors.danger-fill}'
    textColor: '{colors.danger-text}'
    typography: '{typography.action}'
    rounded: '{rounded.control}'
    padding: '0 10px'
    height: '{spacing.dialog-target}'
  button-icon:
    backgroundColor: 'transparent'
    textColor: '{colors.graphite}'
    rounded: '{rounded.control}'
    padding: '0'
    size: '{spacing.target}'
  workspace-tab:
    backgroundColor: 'transparent'
    textColor: '{colors.muted-ink}'
    typography: '{typography.interface}'
    padding: '0 12px'
    height: '{spacing.tabs}'
  board-status:
    backgroundColor: '{colors.soft-surface}'
    textColor: '{colors.graphite}'
    typography: '{typography.status}'
    rounded: '{rounded.control}'
    padding: '0 9px'
    height: '{spacing.target}'
  board-status-connected:
    backgroundColor: '{colors.success-surface}'
    textColor: '{colors.success-ink}'
  board-status-busy:
    backgroundColor: '{colors.warning-surface}'
    textColor: '{colors.warning-ink}'
  execution-target:
    backgroundColor: '{colors.soft-surface}'
    textColor: '{colors.graphite}'
    typography: '{typography.action}'
    rounded: '{rounded.segmented}'
    padding: '2px'
    height: '{spacing.target}'
  dialog-field:
    rounded: '{rounded.control}'
    padding: '0 8px'
    height: '{spacing.dialog-target}'
    width: '100%'
  console-output:
    backgroundColor: '{colors.console-surface}'
    textColor: '{colors.console-ink}'
    typography: '{typography.console}'
    padding: '6px 10px'
---

# Design System · STeaMi Python

## Overview

**Creative North Star** “The Classroom Workbench”

A compact, practical, and calm workspace. Code has the largest continuous surface, with files and reference material within reach and program output directly below. The simulator’s board photograph gives students a familiar place to look for the screen, buttons, and LEDs.

Flat workspace with compact controls and lifted overlays. STeaMi Yellow guides the next action, while narrow dividers and consistent tab rows keep tools easy to find. Plain French labels and short explanations support students as they move between editing, running, and observing.

**Key characteristics**

- Continuous code surface surrounded by tools that can move or collapse.
- Neutral panels, a dark terminal, and STeaMi Yellow for immediate actions.
- Hardware-faithful simulator, larger touch targets, and independently scaled presentation content.

## Colors

### Primary

**STeaMi Yellow** fills primary actions such as « Essayer ». Graphite stays on the yellow fill in both themes. Use the darker accent ink for selected tab underlines, links that use the accent, and focus rings on light surfaces. The accent tint marks active files, the active code gutter, and advisory notices.

### Neutral

Graphite is the light theme’s main text color. The workspace background and soft surfaces distinguish controls and recessed areas from the white panels. Use the subtle surface for line-number gutters, the divider for panel edges, and the stronger field border for inputs. The console keeps its dark background and pale text in both themes.

### Feedback and data

Green marks connected or running board states. Amber marks operations in progress and warnings. Red marks faults, invalid fields, and destructive actions. Keep a readable label beside the state color. CodeMirror syntax and analyzer channels have their own palettes in `src/tokens.css`.

The frontmatter records light defaults. Dark mode follows the system via `prefers-color-scheme`. It swaps the workspace to `#1b1b1d`, the main surface to `#242526`, soft surfaces to `#323438`, main text to `#e8eaed`, and the accent ink to STeaMi Yellow. Use the semantic CSS variables from `src/commun.css` and `src/tokens.css` for both schemes.

## Typography

Inter is self-hosted at weights 400, 500, 600, and 700. Use the 14px (`0.875rem`) interface base for tabs and general UI, 13px (`0.8125rem`) for toolbar actions, 12px (`0.75rem`) for status, and 16px (`1rem`) for dialog titles. Selected tabs use weight 500 and the selected execution target uses 600.

JetBrains Mono is self-hosted at weights 400 and 500. The code editor starts at 13.5px (`0.84375rem`) with a 22px line height. Console output starts at 13px (`0.8125rem`) with an 18px line height. The editor and console input disable ligatures (`font-variant-ligatures: none`) so operators and prompts (`!=`, `>=`, `>>>`) retain their individual characters.

### Font rationale

- **Why Inter is kept deliberately:** Although Inter is widely used across web interfaces, it is an explicit choice for STeaMi Python rather than an unexamined default. Middle and high school students read dense 12–14px French labels, tabs, and error explanations on modest 1366×768 school laptops and classroom projectors; Inter's tall x-height, clear counters, and full French diacritic coverage keep the chrome quiet and legible without competing against student code or the hardware simulator.
- **Why JetBrains Mono pairs with it:** JetBrains Mono separates executable code, terminal output, and logic-analyzer measurements from interface copy while disambiguating easily confused characters (`0`/`O`, `1`/`l`/`I`) for beginners.
- **Self-hosted budget:** All six weights are bundled locally as `woff2` only in `apps/editor/src/polices.css` (~140 kB total), avoiding external font requests on locked-down school networks and preserving zero-telemetry privacy.

## Layout

The app fills the viewport. The toolbar sits above a resizable workspace with files, examples, and reference on the left, code above output in the center, and the simulator on the right when there is room. Toolbars group buttons with small gaps (typically 2–6px), and tab labels have 12px horizontal padding at full width. Code tabs scroll horizontally so execution controls stay in place.

The left dock is available from 800px. Below it, the left panel opens over the code. The simulator can dock on the right above 1100px, or from 1024px in presentation mode. When the right dock has no room, the simulator is available as a bottom tab. At 640px and below, bottom tools can wrap under the scrollable tabs.

Coarse pointers increase the shared target and list row to 44px and the tab row to 46px. The header wraps at 789px or below, and at 959px or below with a coarse pointer. Presentation uses `--echelle` for content and `--barre` for the toolbar, with a toolbar factor of 1.5 (1.25 through 1199px).

## Elevation & Depth

Flush panels share 1px dividers and use tonal changes to separate work areas. The selected execution target has a shallow shadow (light theme `0 1px 2px rgb(21 23 28 / 25%)`). A file menu (light theme `0 4px 16px rgb(21 23 28 / 16%)`), toolbar dropdown (`0 8px 24px rgb(21 23 28 / 16%)`), and overlay panel (`0 0 24px rgb(21 23 28 / 30%)`) sit above the workspace. An overlay panel or modal dims the workspace with `--voile`. Dark mode supplies its own shadow and veil values.

## Shapes

Buttons, inputs, and status chips have 6px corners. The segmented control uses a 7px track with 5px segments. Toolbar dropdowns use 8px corners and dialogs use 10px. Docked panels meet at square edges. The board state dot is an 8px circle.

## Components

- **Buttons.** « Essayer » uses yellow with a dark 1px border and a deeper yellow on hover. Outlined buttons sit on the panel surface. Discreet actions such as « Envoyer » and square icon buttons gain a soft fill on hover. Use the danger fill for destructive confirmations. Shared button focus uses a 2px accent-ink outline with a 2px offset. Disabled primary and outlined buttons use the same muted surface and ink. Icon-only actions keep a tooltip or an accessible name.
- **Workspace tabs and execution target.** Tabs use a 2px underline and stronger text when selected, with an inset focus outline to keep it visible in a clipped row. The « Simulateur » / « Carte » control uses small segments on a soft track. The pressed segment has a surface fill, shallow shadow, and weight 600. An unavailable target uses muted ink.
- **Board status.** A compact button combines a status dot and short text. Disconnected uses a soft neutral fill, connected and running use green, and busy states use amber. The dot stays visible when the label truncates.
- **Dialog fields.** Text fields in dialogs are full width with a strong border, a 34px height, 8px horizontal padding, and 14px monospace text. An invalid field gets the error border and a visible explanation. Dialog actions align to the right and wrap as space narrows.
- **Code and console.** CodeMirror reserves space in the gutter for mistake markers and uses distinct treatments for the active line, the fault, and an unknown name. Console output and its input share the terminal colors. The explanation of an execution error sits above output, where both can be read.
- **Simulator.** The STeaMi v1c front photograph anchors the view. The screen, LEDs, and button hit areas track their physical positions. Keep the image’s proportions and align overlays to the hardware as the view scales.

## Do's and Don'ts

### Do

- **Do** use the 2px accent-ink focus treatment and keep it visible inside clipped tab rows.
- **Do** pair a board or diagnostic state color with a short, plain-French label.
- **Do** preserve the 44px shared targets and 46px tab height for coarse pointers.

### Don't

- **Don't** use STeaMi Yellow as text or a focus outline on light surfaces. Use `--accent-texte` there.
- **Don't** apply overlay shadows to docked panels. Use the shared 1px dividers.
