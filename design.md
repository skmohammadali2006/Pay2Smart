# Design: Pay2Smart Admin

The locked system for the Pay2Smart operations console. Every admin screen uses these tokens and patterns. Existing routes, copy, permissions, data calls and workflows remain the source of truth.

## System
- Genre: modern-minimal
- Shape of the first page: app screen, ledger-first operations workbench
- Theme: Console, light-only
- Axes: clean white surfaces / soft neutral canvas / charcoal typography / amber actions
- Brand: Pay2Smart name and existing chart-mark retained
- Material: existing screens, Supabase-backed metrics, order and top-up records, support threads and settings. No figures or testimonials added.
- Color mode: light only. The application sets `color-scheme: light` and does not respond to system dark-mode preferences.

## Tokens
`apps/admin/src/tokens.css` is the source of truth. The roles:
- Paper: soft neutral page canvas with white reading surfaces and subtle raised panels.
- Ink: charcoal primary text with a muted supporting scale.
- Amber: one primary operator action and the active selection.
- Cool blue: provider and instrument information.
- Green and red: success and failure only.
- Type: local Satoshi retained from the existing project. Monospaced figures and identifiers use the system mono stack.
- Radius: 10px panels, 7px controls, square table geometry.
- Motion: short state feedback only, no decorative reveals.

## Controls
- Primary: amber fill, dark ink, 7px radius, 38px high.
- Secondary: white surface, neutral rule, same radius and height.
- Destructive: semantic red outline or fill, with explicit confirmation.
- Inputs: white inset, 1px rule, 38px high, visible focus ring.
- Tabs: single horizontal ruled strip. On phones they scroll rather than wrap.
- Status: sentence-case text tag with semantic border and subdued background.

## Data surfaces
- Tables precede cards. Table headings stay sentence case and do not wrap.
- Tables use horizontal rules only. First and action columns remain visible on narrow screens.
- Figures use tabular numerals and keep their source labels.
- Dashboard leads with recent orders and operational work, not a grid of decorative KPI tiles.
- Loading, empty, error and full states remain explicit.

## Navigation and responsive behaviour
- Existing role-filtered sidebar remains the navigation model because the console has more than seven destinations.
- Sidebar uses a white surface with a subtle neutral divider and becomes an overlay menu below 60rem.
- Filters and form toolbars wrap into a vertical stack on phones.
- Data tables scroll horizontally with the identifying and action columns pinned.
- Support inbox changes from split panes to a stacked ticket list and conversation view on phones.

## Motion and accessibility
- State feedback uses colour and opacity, never width, height, top or left animation.
- Every interactive control has a visible, instant `:focus-visible` ring.
- Reduced-motion users receive the same final state without animation.
- Dynamic states keep labels and textual status, not colour alone.
