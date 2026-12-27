---
name: "Krikbuzz Live"
description: "Dark-mode, sports-broadcast design system for Krikbuzz Live with vibrant cricket green, sixes gold, and high-contrast live match telemetry."
---

## Overview

Krikbuzz Live is a mobile-first, dark-themed live cricket match centre designed for fans who keep the app open ball after ball throughout a match. The aesthetic is minimal sports-broadcast: deep navy-black surfaces keep glare low in evening viewing, while high-contrast white numerals, vibrant cricket green (`#00E676`) for boundaries and live indicators, gold (`#FEC300`) for sixes, and crisp red (`#FF5353`) for wickets make every delivery readable in a single glance.

## Colors

Built on a deep navy-black canvas (`#0B0F1A` / `#0F131E`) with tonal surface layers (`#171B27`, `#1B1F2B`, `#262A36`) so cards separate cleanly without heavy borders.

- **Pitch Navy (`#0B0F1A`) & Surface Tiers:** Deep neutral navy-black ground and elevated card containers that prevent halation on bright white scores.
- **Cricket Green (`#00E676`):** Primary accent for live status, boundary (4) highlights, active navigation, and primary actions.
- **Sixes Gold (`#FEC300`):** Dedicated highlight for sixes, leaderboard podiums, and high-value prediction wins.
- **Wicket Red (`#FF5353` / `#930015`):** Reserved exclusively for wicket events and urgent lock countdowns.

```yaml
colors:
  pitch-navy: "#0B0F1A"
  cricket-green: "#00E676"
  six-gold: "#FEC300"
  wicket-red: "#FF5353"
  primary: "#75FF9E"
  on-primary: "#003918"
  primary-container: "#00E676"
  on-primary-container: "#003918"
  secondary: "#FFE5B1"
  on-secondary: "#3F2E00"
  secondary-container: "#FEC300"
  on-secondary-container: "#3F2E00"
  tertiary: "#FFDEC4"
  on-tertiary: "#4B2800"
  tertiary-container: "#FFBA79"
  on-tertiary-container: "#4B2800"
  error: "#FFB3AE"
  on-error: "#68000C"
  error-container: "#930015"
  on-error-container: "#FFDAD7"
  background: "#0B0F1A"
  on-background: "#DFE2F2"
  surface: "#0F131E"
  surface-dim: "#0B0F1A"
  surface-bright: "#353945"
  surface-container-lowest: "#0A0E19"
  surface-container-low: "#171B27"
  surface-container: "#1B1F2B"
  surface-container-high: "#262A36"
  surface-container-highest: "#313441"
  on-surface: "#FFFFFF"
  on-surface-muted: "#A7ABBA"
  surface-variant: "#3B4A3D"
  on-surface-variant: "#BACBB9"
  outline: "#859585"
  outline-variant: "#2C303C"
  inverse-surface: "#DFE2F2"
  inverse-on-surface: "#171B27"
  shadow: "#000000"
  scrim: "#000000"
```

## Typography

**Alatsi** brings geometric broadcast punch to match scores, team codes, and section headers. **Instrument Sans** handles ball-by-ball commentary, chat bubbles, and AI match answers with clean legibility on small viewports. **Red Hat Mono** anchors overs, run rates, ball numbers, and countdown timers with `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Alatsi"
    fontSize: 40px
    fontWeight: 400
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Alatsi"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Alatsi"
    fontSize: 28px
    fontWeight: 400
    lineHeight: 32px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Alatsi"
    fontSize: 22px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Instrument Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.4px
  mono-lg:
    fontFamily: "Red Hat Mono"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  mono-md:
    fontFamily: "Red Hat Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Red Hat Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.2px
```

## Layout & Spacing

Mobile-first single-column fluid layout (`390px` base, expanding cleanly to `768px` tablet centered container `max-w-2xl`) on a strict `4px` / `8px` spacing rhythm. Sticky scoreboard anchors at the top (`z-30`), scrollable feed occupies the main column with generous bottom clearance for the floating bottom navigation pill (`z-40`).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 24px
  page-margin: 16px
```

## Elevation & Depth

Tonal surface stacking (`surface-dim` → `surface-container-low` → `surface-container` → `surface-container-high`) creates depth without visual noise. Sticky scoreboard and floating bottom navigation use soft ambient elevation (`shadow-lg shadow-black/40`) and subtle `outline-variant` (`1px`) hairlines to separate from scrolling commentary beneath.

## Shapes

Rounded sports-broadcast cards with soft corners (`16px` for primary cards, `12px` for ball-by-ball rows and chat bubbles, `9999px` for floating navigation pills, over-progress balls, and prediction chips).

```yaml
rounded:
  sm: 6px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Fast, crisp micro-interactions keep the live feed feeling responsive without distracting from commentary. The latest delivery card carries a subtle live pulse indicator; tap states on prediction buckets, quick actions, and navigation pills resolve within `120ms`. Honour `prefers-reduced-motion` and animate only `transform` and `opacity`.

```yaml
motion:
  tap-feedback:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  card-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  live-pulse:
    duration: 1800ms
    delay: 0ms
    timingFunction: ease-in-out
```

## Voice & Content Strategy

- **Tone:** Energetic, concise, broadcast-authentic. Short punchy commentary lines, clear cricket shorthand (`CRR`, `RRR`, `P'ship`, `ov`), zero filler.
- **Capitalisation:** Sentence case for commentary and chat; uppercase `label-sm` for team codes (`IND`, `AUS`) and live status tags (`LIVE`).
- **Numbers:** Always `tabular-nums` on scores (`187/4`), overs (`28.3`), run rates (`6.56`), timers (`00:18`), and leaderboard points (`2,480 pts`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
