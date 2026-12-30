# Design System — Sketch Under iOS Liquid Glass

## Visual Thesis

Real graphite-on-vellum pencil texture sits behind optical iOS Liquid Glass chrome (`backdrop-filter: blur(24px) saturate(165%)` with `1px` specular rim highlights), while every commissioned drawing, shop artwork, COA thumbnail, and sketchbook spread renders on opaque archival paper surfaces with zero blur distortion.

## Modes

- **Light Vellum Studio (Default):** `#F4F1EA` vellum ground, `#FAF8F4` archival paper, `#141416` charcoal ink, `#9A7420` antique seal gold.
- **Dark Charcoal Atelier (Toggleable):** `#0E0F12` charcoal ground, `#17181D` dark archival mat, `#F5F3EE` chalk ink, `#D4AF37` gold seal.

## Typography

- **UI & Headings:** `-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Archivo", system-ui, sans-serif`
- **Certificate Display:** `"Bodoni Moda", Georgia, serif` (exclusively on official Certificate of Authenticity surfaces)
- **Numerals:** `font-variant-numeric: tabular-nums` on all PHP prices, bid ladders, countdowns, reaction metrics, and COA numbers.

## Craft Rules

- No eyebrows/kickers above headings, no `01/02/03` numbering, no gradient text, no one-sided border bars, no emojis as structural icons (`@phosphor-icons/react` exclusively).
- Minimum `44×44px` interactive targets, visible `:focus-visible` outlines, `prefers-reduced-motion` and `prefers-reduced-transparency` fallbacks.
