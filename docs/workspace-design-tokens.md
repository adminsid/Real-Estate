# Workspace Design Tokens

Internal Workspace views share one lightweight semantic token layer defined in [`src/styles/tokens.css`](../src/styles/tokens.css), imported first in [`src/index.css`](../src/index.css), and mapped to Tailwind utilities in [`tailwind.config.js`](../tailwind.config.js).

> **Scope boundary:** The client-facing Connect portal ([`src/connect/connect.css`](../src/connect/connect.css)) intentionally maintains its own editorial palette (`Lora` + `Public Sans`, warm paper `#f6f4ee`, deep teal `#16343b`) and does not consume `--ws-*` tokens.

## Core Tokens

| Role | CSS Token | Tailwind Utility | Purpose |
| --- | --- | --- | --- |
| Brand primary | `--ws-primary` (`var(--brand-primary)`) | `bg-ws-primary`, `text-ws-primary` | Primary CTAs, active tabs, selected indicators (tenant-themeable) |
| Brand primary hover | `--ws-primary-hover` | `hover:bg-ws-primary-hover` | Hover state for primary actions |
| Primary foreground | `--ws-primary-foreground` | `text-ws-primary-foreground` | Text/icons on primary backgrounds |
| Link / secondary action | `--ws-link` | `text-ws-link` | Inline links, subtle text buttons |
| Focus ring | `--ws-ring` (`var(--brand-accent-dark)`) | `ring-ws-ring` | Keyboard `:focus-visible` outlines (`--ws-focus-outline`) |
| App canvas | `--ws-canvas` | `bg-ws-canvas` | Page background |
| Elevated surface | `--ws-surface` | `bg-ws-surface` | Cards, tables, popovers, dialogs |
| Subtle / muted / hover | `--ws-surface-subtle`, `--ws-surface-muted`, `--ws-surface-hover` | `bg-ws-subtle`, `bg-ws-muted`, `hover:bg-ws-hover` | Table headers, neutral badges, hover states |
| Ink hierarchy | `--ws-ink-strong`, `--ws-ink`, `--ws-ink-secondary`, `--ws-ink-subtle`, `--ws-ink-muted` | `text-ws-ink-strong`, `text-ws-ink`, `text-ws-ink-muted` | Headings, body, captions, metadata |
| Borders | `--ws-border`, `--ws-border-subtle`, `--ws-border-input` | `border-ws-border`, `border-ws-border-input` | Panels, row dividers, form inputs |
| Semantic status | `--ws-success`, `--ws-warning`, `--ws-danger` (+ `-soft`) | `text-ws-success`, `bg-ws-success-soft`, etc. | Health, compliance, alert states |
| Radii | `--ws-radius-xs` (`6px`), `-sm` (`8px`), `-md` (`12px`), `-lg` (`16px`) | `rounded-ws-xs` … `rounded-ws-lg` | Consistent corner geometry across modules |

## Rules for New Workspace UI
1. **Prefer `--ws-*` tokens or `ws-*` Tailwind utilities** instead of introducing new one-off hex colors for primary buttons, ink, borders, surfaces, or focus rings.
2. **Keep tenant theming intact:** `--ws-primary` and `--ws-ring` derive from `--brand-primary` and `--brand-accent` (set at runtime in `src/App.tsx`), so white-label brokerages automatically theme cleanly across all modules.
3. **Preserve accessible targets:** Interactive controls default to `--ws-control-min-h` (`2.75rem` / `44px`) and `:focus-visible` uses `--ws-focus-outline`.
