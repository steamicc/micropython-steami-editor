# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary users — Middle and high school students (_collège_ and _lycée_, e.g. SNT, NSI, STI2D):** Programming the STeaMi board in MicroPython during classroom lab sessions (often on shared, locked-down school computers) and continuing or testing work at home, with or without a physical board on hand.
- **Primary users — Teachers (_enseignants_):** Preparing sets of STeaMi boards before class (`#preparer`), demonstrating live code and board behavior on classroom projectors (presentation mode with simulator mirror), publishing interactive examples on the STeaMi wikis, and sharing starter or student projects by link.

## Product Purpose

STeaMi Python (`python.steami.cc`) and its shared companion packages (`@steamicc/board-connection`, `@steamicc/docusaurus-steami`, `@steamicc/partage`) provide a zero-install, browser-based MicroPython environment for learning and teaching programming, electronics, and communication protocols with the STeaMi board.

Success means a student or teacher can open the site on a school or home computer, write, understand, simulate, run, observe, and share MicroPython programs — and maintain physical boards — without installing software, creating accounts, or losing class time to environment setup.

## Positioning

- **Zero-install, zero-account classroom reliability:** Runs entirely in the browser on locked-down school computers with browser-local project storage, local file export/import, and optional encrypted short-link sharing — no login wall, no student accounts, and no telemetry.
- **Faithful board-to-simulator parity:** Runs the same pinned MicroPython firmware and STeaMi libraries on both the real board (over WebUSB) and the in-browser WASM simulator, with matching sensors, buzzer, Jacdac modules, sandboxed neighbor-device extensions, live curves, and bus/protocol analyzer (I2C, SPI, Jacdac, Serial) so work transfers seamlessly between classroom hardware and home simulation.

## Operating Context

- **Classroom hardware & screens:** Must work smoothly on modest school equipment — including 1366×768 laptops, classroom video projectors, tablets, and Chromebooks — with coarse-pointer touch support and a teacher presentation mode (`A−`/`A+` scaling and simulator mirroring).
- **Shared computers & sessions:** Browser storage is ephemeral on shared machines; users need clear cues about local-only saving, conflict/multi-tab locking, file download/open, and short-link sharing (`partage.steami.cc`).
- **Browser capabilities:** Static site hosted on GitHub Pages (`python.steami.cc`) using a service worker (`isolation.js`) for cross-origin isolation. Direct board communication uses WebUSB (Chromium browsers); Firefox and Safari/WebKit have no WebUSB and gracefully center on the in-browser simulator.
- **Ecosystem integration:** Shares board communication, encrypted sharing, the standalone simulator demo archive (`steami-demo.zip`), and Docusaurus interactive components with `wiki.steami.cc`, `wiki.labaixbidouille.com`, and `steami.cc`.
- **Operational rhythm:** Production deployments happen outside class hours to avoid serving stale cached `index.html` bundles during live lessons.

## Capabilities and Constraints

### Confirmed Scope & Capabilities

- **Repo-wide scope:** Covers the main editor app (`apps/editor` at `python.steami.cc`), its standalone embeddable simulator demo (`apps/editor/demo`), the shared Docusaurus wiki components (`packages/docusaurus-steami`), board communication (`packages/board-connection`), and encrypted short-link sharing (`packages/partage`, `apps/partage`).
- **Editor & pedagogical assistance:** Multi-file MicroPython projects (CodeMirror 6), real-time checking (Pyright + MicroPython compilation) surfacing one clear mistake at a time with plain-French explanations and unknown-name advice, pinned firmware-matched examples with wiki links, and an integrated API reference.
- **Board workflow:** WebUSB DAPLink/REPL connection, run in RAM (_Essayer_), persistent flash transfer (_Envoyer_) with interrupted-send resume and recursive `/flash` backup/restore, firmware/DAPLink/radio-stack updates, and a dedicated batch board-preparation screen (`#preparer`) for teachers.
- **Simulator & wiki demo:** Single-precision MicroPython WASM engine mirroring board pins/sensors/screen/LED/buzzer, Jacdac modules (kit A built-in + external), sandboxed device extensions, step-by-step execution, and a minimal iframe demo embedded in wiki pages.
- **Observability:** Serial console, live numeric curves with CSV export, live Jacdac module viewer, and a bus/logic analyzer for I2C, SPI, Jacdac, and Serial exchanges (real and simulated).

### Durable Constraints

- **Privacy & RGPD by default:** Strict no-account, no-telemetry, school-safe privacy stance; shared project links are end-to-end encrypted (`partage.steami.cc`).
- **Static delivery & isolation:** Editor ships as a static site; `apps/editor/public/isolation.js` (and `static/isolation.js` in wikis) must never be deleted if isolation is ever withdrawn (must follow the documented self-unregistering sequence).
- **Domain terminology:** Preserve the exact single-meaning domain vocabulary defined in `GLOSSARY.md` (e.g., _Mistake_, _Explanation_, _Unknown name_, _Advice_, _Mirror_, _Extension_, _Device_, _Connection_, _Jacdac module_, _Exchange_, _Frame_, _Background_, _Message_).
- **License:** GPL-3.0-or-later (with MIT-licensed vendored components as documented in `README.md`).

### Explicitly Undecided

- **Localization beyond French:** Interface strings are currently French (`apps/editor/src/textes/fr.mjs`, `lang="fr"`) in a structured key map; whether or when additional languages will be added is undecided.
- **Formal accessibility compliance standard:** No formal WCAG/RGAA certification tier has been committed yet (see Accessibility & Inclusion).

## Brand Commitments

- **Name & ecosystem:** **STeaMi Python** (`python.steami.cc`), part of the STeaMi ecosystem (`steami.cc`, `wiki.steami.cc`, `wiki.labaixbidouille.com`, `makecode.steami.cc`).
- **Voice:** Direct, concrete, pedagogical French written for students and teachers — plain explanations of what happened and what to do next, avoiding opaque compiler or protocol jargon.
- **Existing brand assets:**
  - `apps/editor/public/logo.svg` (STeaMi board outline)
  - `apps/editor/public/favicon.svg` (round screen emblem)
  - `apps/editor/src/simulateur/steami-v1c-recto.webp` (STeaMi v1c board photograph)
- **Ecosystem identity anchor:** STeaMi yellow (`#ffbf23`) shared with `steami.cc` and the STeaMi wiki (binding brand color; contrast handled via darkened text/focus token in code).

## Evidence on Hand

- **Repository documentation & glossary:** `README.md`, `GLOSSARY.md`, `packages/docusaurus-steami/README.md`, `apps/partage/README.md`.
- **Hardware & protocol assets:** Pinned STeaMi firmware, examples, and simulator extensions (`apps/editor/epinglage/`), real bus capture fixtures (`apps/editor/src/bus/captures/`), board photo (`apps/editor/src/simulateur/steami-v1c-recto.webp`), and brand SVGs (`apps/editor/public/logo.svg`, `apps/editor/public/favicon.svg`).
- **End-to-end test suite:** Cross-browser Playwright specs covering Chromium, Firefox, WebKit, and the wiki demo (`apps/editor/e2e/`).
- **Absences not to fabricate:** No user testimonials, school adoption numbers, partner logos, press quotes, or comparative benchmarks are on hand — never invent them.

## Product Principles

1. **Classroom-ready from the first click:** Every workflow must work without installation, accounts, or admin privileges, and degrade cleanly on shared or modest school machines.
2. **Same mental model on board and simulator:** Running, inspecting, and debugging a program should feel consistent whether a physical STeaMi board is plugged in or simulated in the browser.
3. **Explain clearly, one step at a time:** Surface actionable, plain-French feedback (mistakes, recovery steps, hardware states) instead of raw errors or overwhelming diagnostics.
4. **Respect student privacy and fragile sessions:** Never add tracking or login gates; protect unsaved work across shared computers, multi-tab locks, and accidental unplugging.
5. **Serve both the learner and the teacher:** Keep day-to-day coding uncluttered for students while supporting projection, wiki embedding, and batch board preparation for teachers.

## Accessibility & Inclusion

No formal WCAG or RGAA compliance target has been committed yet, though the codebase already establishes durable accessibility practices that future work must preserve:

- Full keyboard operability across panels and tabs (roving `tabindex`, arrow-key navigation, focus preservation on boundary controls via `aria-disabled`, and focus return when closing panels).
- Semantic ARIA roles and polite screen-reader status announcements (`sr-seul`, `role="status"`).
- Accessible contrast for interactive text and focus outlines (never using bare STeaMi yellow `#ffbf23` as text or focus rings on light surfaces).
- Enlarged touch targets on coarse-pointer devices (`@media (pointer: coarse)`) and scalable presentation sizing (`A−`/`A+`) for classroom readability.
