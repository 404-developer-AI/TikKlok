# Branding

Shared look for new applications: colors, type, shapes and tone.
Only the look is fixed here; how an app is built is up to that app.

## Principles

- Light mode only. Solid surfaces: no gradients, no glass or blur, no purple.
- One accent color (teal) on warm stone neutrals.
- Color carries meaning (state); never use it as decoration.
- Calm and compact: little shadow, thin borders, plenty of whitespace.

## Colors

### Base

| Token | Hex | Use |
|---|---|---|
| `primary` | `#0F766E` | Primary buttons, links, active navigation, focus |
| `primary-hover` | `#115E59` | Hover/pressed state of primary |
| `primary-light` | `#14B8A6` | Accents on a dark background |
| `secondary` | `#0D9488` | Secondary accent (sparingly) |
| `primary-tint` | `#F0FDFA` | Selected row, OK chip background |
| `primary-tint-strong` | `#CCFBF1` | Active/running chip background |
| `bg` | `#FAFAF9` | Page background |
| `surface` | `#FFFFFF` | Cards, sidebar, dialogs, inputs |
| `surface-subtle` | `#F5F5F4` | Hover, table lines, inline code background |
| `text` | `#1C1917` | Body text, headings |
| `text-nav` | `#44403C` | Navigation text |
| `text-secondary` | `#78716C` | Labels, captions, icons |
| `text-muted` | `#A8A29E` | Placeholders, disabled |
| `border` | `#E7E5E4` | Dividers, card borders |
| `border-strong` | `#D6D3D1` | Input borders, secondary buttons |

### Status

| State | Color | Chip |
|---|---|---|
| OK / success | `#0F766E` | bg `#F0FDFA`, text `#0F766E` |
| Running / busy | `#0F766E` | bg `#CCFBF1` |
| Info | `#2563EB` | bg `#DBEAFE`, text `#1E40AF` |
| Warning | `#B45309` (icons `#D97706`) | amber |
| Error / failed | `#DC2626` | red, only for real failures |
| Handled / in maintenance | `#16A34A` | green |
| Unknown / paused / n.a. | `#A8A29E` | neutral gray |

## Typography

- Font: **Inter** (variable, weights 300–700), self-hosted (no Google Fonts).
  Fallback: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`.
- Mono: `ui-monospace, SFMono-Regular, Consolas, 'Liberation Mono', monospace`.
- Base size: 14px in apps, 16px on websites.
- Headings: weight 600, no italics, no colored or gradient words.
- Buttons: weight 600, no uppercase, no extra letter spacing.

| Style | Size | Weight | Letter spacing |
|---|---|---|---|
| H1 | 2.25rem | 600 | -0.02em |
| H2 | 1.875rem | 600 | -0.02em |
| H3 | 1.5rem | 600 | -0.01em |
| H4 | 1.25rem | 600 | -0.01em |
| H5 | 1.125rem | 600 | — |
| H6 | 1rem | 600 | — |
| Body | 0.875rem / line-height 1.6 | 400 | — |
| Small | 0.8125rem / line-height 1.5 | 400 | — |
| Caption | 0.75rem | 500 | — |
| Overline | 0.6875rem | 600 | 0.08em |

## Shape and depth

- Radius: **8px** default (buttons, inputs, chips, small cards), **12px** for large cards and dialogs.
- Chips/tags: radius 10px, 0.6875rem, weight 600.
- Shadows are tinted with the text color, never pure black:
  - sm `0 1px 2px rgba(28,25,23,.05)`
  - md `0 1px 3px rgba(28,25,23,.06), 0 4px 12px rgba(28,25,23,.05)`
  - lg `0 2px 6px rgba(28,25,23,.06), 0 12px 32px rgba(28,25,23,.12)`
- Borders: 1px `border`; inputs 1px `border-strong`.

## Components

- **Primary button**: `primary` background, white text, radius 8px, never pill-shaped.
- **Secondary button**: `surface` background, `text` color, 1px `border-strong`.
- **Input**: `surface` background, 1px `border-strong`, radius 8px, focus in `primary`.
- **Code / terminal block**: background `#1C1917`, text `#F5F5F4`, radius 8px, mono 0.8125rem.
- **Layout**: no top app bar; full-height white sidebar (260px, 76px collapsed) with a 1px right border; content padding 28px × 36px.
- **Empty value** in a table: "—" in `text-secondary`.

## Logo and icons

- No wordmark: the app name in Inter 600 next to a 32×32 rounded square (radius 7–8px) in `primary` holding a white outlined icon.
- The mark is always teal on white or white on teal. Below 24px, show only the name.
- Icons: Material Icons, **Outlined** variant only.

## Tone

- UI text in English and Dutch (each user picks one on their profile; English is the default): direct, calm, second person, honest about limits. Dutch is Belgian Dutch with "je".
- No emoji, no exclamation marks, no superlatives, no fear-based wording.
- Errors state the cause and the next step.
- Relative times ("2 min ago") switch to an absolute date after 24 hours.
- Screenshots and examples use fictitious names only.

## CSS starter

```css
:root {
  --color-primary: #0F766E;
  --color-primary-hover: #115E59;
  --color-primary-tint: #F0FDFA;
  --color-primary-tint-strong: #CCFBF1;
  --color-bg: #FAFAF9;
  --color-surface: #FFFFFF;
  --color-surface-subtle: #F5F5F4;
  --color-text: #1C1917;
  --color-text-secondary: #78716C;
  --color-text-muted: #A8A29E;
  --color-border: #E7E5E4;
  --color-border-strong: #D6D3D1;
  --color-info: #2563EB;
  --color-warning: #B45309;
  --color-error: #DC2626;
  --color-success: #16A34A;
  --radius: 8px;
  --radius-lg: 12px;
  --shadow-sm: 0 1px 2px rgba(28, 25, 23, 0.05);
  --shadow-md: 0 1px 3px rgba(28, 25, 23, 0.06), 0 4px 12px rgba(28, 25, 23, 0.05);
  --shadow-lg: 0 2px 6px rgba(28, 25, 23, 0.06), 0 12px 32px rgba(28, 25, 23, 0.12);
  --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Consolas, 'Liberation Mono', monospace;
}

html, body {
  font-family: var(--font-sans);
  font-size: 14px;
  color: var(--color-text);
  background: var(--color-bg);
  -webkit-font-smoothing: antialiased;
}
```
