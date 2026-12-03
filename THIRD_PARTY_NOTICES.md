# Third-party notices — admin UI

The Milkey admin dashboard (`src/components/DashboardLayout.tsx`,
`src/components/admin/*`, `src/components/ui/*`, `src/pages/DashboardPage.tsx`
and the `.admin-ui` section of `src/index.css`) uses or adapts the following
free and open-source projects. No paid, premium or trial-only assets are used.

## BoardUI (MIT)

- Source: https://www.boardui.com — https://github.com/mertcaneser/boardui
- License: MIT (free tier components); the Pro tier is not used.
- Used for: the button component API in `src/components/ui/button.tsx`
  (`variant`, `size`, `leadingIcon`, `trailingIcon`, `iconOnly`), the icon-first
  control language, and the hairline-card surface treatment.
- Note: BoardUI's current registry targets React 19 + Tailwind 4. This project
  runs React 18 + Tailwind 3, so the component API was rebuilt against the local
  design tokens instead of running `npx boardui init`, which would rewrite the
  theme and styles. No BoardUI package is bundled at runtime.

## UI Peak (MIT)

- Source: https://uipeak.io — https://github.com/uipeak/ui
- License: MIT, Copyright (c) 2026 Harshil Acharya.
- Used for: `src/components/ui/segmented.tsx` and the `.ui-seg` rules in
  `src/index.css` (real radio inputs with a CSS marker, adapted to Milkey
  colours, sizes and focus rings). The optional liquid-marker script was left
  out on purpose to keep the dashboard fast.

## Remix Icon (`@remixicon/react`)

- Source: https://remixicon.com
- License: Remix Icon License 1.0 (free for personal and commercial use).
- Used for: sidebar, header, command palette, dashboard, and shared admin
  primitives. It is also the icon set BoardUI documents for its components.

## Radix UI (`@radix-ui/react-dialog`)

- Source: https://www.radix-ui.com
- License: MIT.
- Used for: the accessible dialog primitive behind the admin command palette
  (focus trap, escape handling, portal, screen-reader labelling).

## Lucide (`lucide-react`)

- Source: https://lucide.dev
- License: ISC.
- This set was already in the project and remains in the page-level action
  icons. Both icon sets use 1.5–2px line strokes so they sit together without
  visual conflict; new chrome and dashboard surfaces use Remix Icon.

## Unslop (CC BY 4.0)

- Source: https://github.com/heydamir/unslop, created by Damir Sokolovsky.
- License: CC BY 4.0.
- Used as a design-review method: audit spacing, colour, copy, icons,
  typography, layout, details, visuals and motion; remove generic filler copy,
  decorative badges and non-functional controls. Attribution is kept in the
  header comment of `src/pages/DashboardPage.tsx`.
