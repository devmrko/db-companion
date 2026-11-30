# Web UI review and shared components

DB Companion users need to find a task, inspect its current state, and continue to the relevant detail or action. IBM Carbon Design System is the reference for component structure, sizing, and interaction. WCAG 2.2 AA is the accessibility review baseline; Nielsen's heuristics supplement task reviews. Carbon is a mature reference, not a universal web standard. This project retains its Thymeleaf/Bootstrap implementation and brand colors; it does not claim to use Carbon's component library or match every Carbon pixel.

## Reference-to-implementation contract

| Official reference | Adopted criterion | Shared implementation |
| --- | --- | --- |
| [Carbon type scale](https://www.carbondesignsystem.com/building-blocks/foundations/typography/overview) | 12/14/16/20/24/28px scale; compact 14px text for operational controls, 16px for reading and conversation. | `--app-text-*`; 28px page heading, 16px section heading, 14px controls and table text, 12px secondary metadata. System font stack supports Korean; it is a deliberate deviation from IBM Plex. |
| [Carbon spacing](https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview) | Shared 4/8/12/16/24/32px spacing steps; related items closer than separate groups. | `--app-space-*`; shared card, toolbar, and page spacing. |
| [Carbon text input](https://www.carbondesignsystem.com/building-blocks/core/components/text-input/guidelines) | Default medium field height 40px; labels outside fields; helper text below. | `--app-control-height`, `.app-input`, `.form-control`, `.app-select`; placeholder never replaces a label. |
| [Carbon buttons](https://www.carbondesignsystem.com/building-blocks/core/components/button/guidelines) | One main action per task surface; lower emphasis for auxiliary actions; consistent paired control heights. | `.app-btn-primary`, `.app-btn-secondary` (existing outlined variant), `.app-btn-quiet`, `.app-btn-danger`. Existing secondary naming differs from Carbon tertiary; map by emphasis, not by class name. |
| [Carbon data table](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines) | Title → toolbar → column headers → rows → pagination; selected detail is progressive disclosure. | `.app-card-heading`, `.app-table-toolbar`, `.app-table`, `.app-pagination`; avoid nesting whole tables in small cards. |
| [Carbon left panel](https://www.carbondesignsystem.com/building-blocks/core/components/ui-shell-left-panel/guidelines) | Shared left navigation, expandable submenus, at most two levels; more depth belongs in page tabs. | `.app-sidebar`, `.app-menu-group`, `.app-nav-item`, `.app-tabs`. |
| [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/) | Normal text contrast ≥4.5:1; non-text control indicators ≥3:1; visible focus; 24px minimum targets subject to the standard's exceptions; 320 CSS-pixel reflow except content such as data tables. | Review computed colors, keyboard operation, page overflow, and local table scroll. Whole-product compliance requires more than this first pass. |

Corner radii, teal branding, and the floating window dimensions are product choices, not Carbon requirements. A screenshot review can adjust them without changing the adopted interaction and accessibility criteria.

## Review criteria

| Principle | Implementation rule | Review evidence |
| --- | --- | --- |
| Consistency | Reuse `fragments/common.html` and existing `app-*` components before creating markup or CSS. Add reusable variants to the shared component, rather than copying it into a page. | Compare the same control across pages. |
| Readable hierarchy | Use the Carbon-derived shared type scale. Reading text is 16px; common labels and controls are 14px; 12px is reserved for secondary metadata. Keep line height comfortable for Korean and long identifiers. | Inspect rendered text at normal zoom and 200% zoom. |
| Clear actions | Group related actions. Distinguish the primary action, secondary actions, and destructive actions with shared button variants and concise verbs. | Identify the next action without reading every explanation. |
| Progressive detail | Start with a list or summary, then open the selected item's details. Keep advanced settings and long technical references in disclosures or the relevant task panel. | Walk from a list to detail and back. |
| Visible state | Use text as well as color for loading, empty, success, unavailable, and error states. A configuration check must not imply successful execution. | Inspect each available state; do not invent a successful backend result. |
| Predictable feedback | Keep the user's context after opening a panel or completing a task. Show the result near the action; give actionable error information. | Exercise open, close, cancel, and keyboard navigation. |
| Accessible interaction | Use semantic headings, labels, native controls, visible focus, and meaningful links. Preserve keyboard operation and reduced-motion preferences. | Keyboard pass, contrast checks, focus return, and narrow viewport capture. |
| Responsive density | Allow long identifiers to wrap and tables to scroll locally. Keep the page itself within the viewport. | Capture at 1460px and 390px; check page overflow. |

## Shared implementation

`common.css` owns color, type, spacing, radius, and control-size tokens. `app-card`, `app-card-heading`, `app-detail-list`, `app-table`, `app-btn`, `app-page-heading`, and the common navigation are the shared primitives. `configuration.css` composes those primitives for readiness and the floating assistant. Page styles should handle domain-specific arrangement only.

Use `--app-text-title`, `--app-text-section`, `--app-text-body`, `--app-text-small`, and `--app-text-caption` for text hierarchy. Use `--app-space-*` for new shared spacing. Keep semantic colors for selection, primary actions, success, warning, and errors; a simple interface does not require a grayscale palette. Existing page styles are migrated progressively rather than replaced with a second framework.

The assistant opens from the bottom-right launcher as a nonmodal window. Conversation stays readable, the input stays available, and a task panel appears when needed. Do not turn it into a permanently displayed wall of forms or silently execute proposed database changes.

## Initial review, 2026-11-29

Source inspection found repeated 10–13px sizes, inconsistent spacing, a gray selected navigation state, dense secondary controls, and a full-width vertical readiness list. The first pass updates the shared typography and surface tokens, increases common controls, strengthens navigation selection, groups readiness checks in two columns on wide screens, and improves assistant text sizes. Profile-specific semantic settings now appear after choosing a profile. The glossary starts with its page title and term list; release selection and storage settings use shared disclosures. Missing storage, history, or text prerequisites expand the storage disclosure automatically. Compact viewports start with navigation collapsed while preserving the desktop preference.

Validation on the isolated local review app: authenticated, read-only browser captures of dashboard, profile list, tables, execution history, and glossary at 1460px and 390px; floating assistant loaded at both widths. No page overflow or JavaScript errors were observed on those five routes. Assistant Escape and focus return were exercised. Shared token contrast against white: body 14.50:1, secondary text 6.05:1, primary button text 6.02:1, input boundary 3.50:1. These measurements do not cover every state or custom page style. Java tests: 1,620 passed; JavaScript: 769 passed and one opt-in test skipped; build, PMD, and publication checks passed. No AI inference requests or database mutations were part of this visual pass.

The profile list-to-detail path and glossary create-dialog open/close were also checked without saving. An initial combined probe reached its 30-second glossary readiness timeout; a separate probe confirmed storage/history readiness and dialog operation. Metadata loading latency was not optimized or benchmarked in this pass.

This is a first shared-component and representative-screen pass. It does not claim that every page-specific workflow has been redesigned or that the whole product conforms to WCAG. Ask Oracle and the existing main local app were outside this change's deployment scope.

## Sources

- [Nielsen Norman Group: usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) — consistency, status visibility, familiar language, and recognition.
- [Carbon typography](https://www.carbondesignsystem.com/building-blocks/foundations/typography/style-strategies) and [spacing](https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview) — shared hierarchy and tokens for functional interfaces.
- [Carbon data tables](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines) — table toolbar, density, and progressive detail.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) — contrast, reflow, visible focus, and target size. These are review requirements, not a claim of complete WCAG conformance.
