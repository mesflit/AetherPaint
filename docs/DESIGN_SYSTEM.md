# AetherPaint Design System ("Atelier Instrument")

AetherPaint rejects generic AI-slop templates (default indigo/pink gradients, floating glassmorphic rounded-card soup, generic Inter-only hierarchy, decorative sparkles and emojis). Every surface is built from a single token source in [`frontend/src/design-system/tokens.ts`](../frontend/src/design-system/tokens.ts).

## Core Principles

1. **Physical Art-Material Palettes**
   - Default palette: **Atelier Graphite** — warm drafting charcoal (`#121110` / `#181715`), archival warm bone typography (`#f2ede4`), and a single deliberate **Cadmium Vermilion** ink seal (`#e04f26`).
   - Companion themes drawn from real studio materials: **Washi Paper**, **Drafting Slate**, **Sumi Brass**, **Botanical Ink**, **Terracotta Clay**.
2. **Architectural Geometry, Not Card-Soup**
   - Flush `1px` hairline divisions between inspector sections instead of nested floating gray boxes.
   - Crisp `2px–4px` precision corners inspired by Japanese drafting tools and studio hardware.
   - Recessed linear slider tracks with live active fill and exact monospace numeric readouts.
3. **Dual-Voice Typography**
   - **UI & Headings**: `Space Grotesk` / `IBM Plex Sans` — tight, sculptural, unmistakable character.
   - **Precision Telemetry**: `IBM Plex Mono` / `JetBrains Mono` with `tabular-nums` for coordinates, canvas dimensions, DPI, brush size, opacity, zoom, and seeds.
4. **Tactile Artist Craft**
   - Live calligraphic brush stroke preview rendered directly in the Brush Studio as you tune dynamics.
   - True 2D Saturation/Value + Hue canvas color picker instead of generic OS color inputs.
   - Direct, human, terse studio copy — zero generic AI hype or filler slogans.
