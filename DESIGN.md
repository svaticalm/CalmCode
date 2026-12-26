# CalmCode interface system

Applies to the native desktop shell, shared renderer and bundled plugin surfaces. Desktop paths below start at `packages/desktop`. The terminal uses its theme roles and cell measurements. Marketing pages follow their [web guide](calmcode/website/DESIGN.md).

## Geometry

Use [metrics](packages/desktop/crates/opencode-ui/src/metrics.rs) in shared components. Values are logical pixels before zoom. JS plugins mirror these values in their layout properties.

| Relationship | Size | Example |
| --- | ---: | --- |
| Caption to title | 4 | setting description |
| INLINE | 8 | icon and label, adjacent buttons |
| STACK | 12 | form groups, compact panel padding |
| INSET | 16 | dialog rail, setting vertical padding |
| CARD_INSET | 20 | desktop preference cards |
| SECTION | 24 | successive groups |
| CONTROL_RADIUS | 6 | option and toolbar hover |
| PANEL_RADIUS | 14 | dialog and standalone settings surface |

Compact pickers use a 6 px outer gutter and 10 px item inset. Keep section labels on the same 16 px rail. Use the existing search and virtual list height constants in `crates/opencode-ui/src/dialog.rs`. When adjusting row heights, update scroll calculations and hit regions together. Keep 28 px desktop icon targets, 32 px picker rows and existing touch enlargement. Center glyphs optically. Never change layout on hover.

## Components and states

- Use `style.rs` type roles. Default control text is 13/16, reading text 14/22, setting labels 14/20 and dialog titles 16/20. Use tabular figures for changing numbers. Keep code in the configured monospace face.
- Use Pal roles for surfaces, text, border, accent, focus, selection and status. Reserve accent for the active choice and primary action. Pair error color with text and a recovery action. Retain the theme contrast in both modes.
- Use `widgets::dialog_card` or `compact_dialog_card` and existing modal focus and dismissal handling. In forms, align title, copy, fields and actions. Put long traces in `dialog::diagnostic`. Keep errors selectable and recovery reachable. Do not truncate a permission scope.
- For settings use `pages::header_with` and `rows`. Keep title and cards flush. Stack controls below copy when the available width runs out. In file and review panels reuse `panel_chrome`.
- Lists reserve trailing action space. Hover, focus, selection and pressed states must remain distinguishable. Disabled actions explain unmet prerequisites. Empty lists offer a next action when possible. Keep loading indicators within their final slot and respect reduced motion.
- Use symbolic icons with accessible names and tooltips. Avoid duplicate labels, decorative arrows, stacked outlines and status conveyed only by color.

## Review a change

Run the app with its existing offline fixture. Check a wide dark Russian window and a narrow light English window, then reverse for longer translations. Inspect mouse, keyboard, focus return, zoom, wrapping, scroll limits, empty, busy, error, retry and success where available. Record what you actually saw and any states that require live services. Follow the [desktop rules](packages/desktop/AGENTS.md).
