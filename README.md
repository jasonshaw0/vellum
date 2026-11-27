<img src="public/vellum.svg" alt="Vellum icon: a stack of notebooks with a fountain pen" width="96" height="96">

# Vellum

A personal handwriting notebook for Windows, built around a small screenless pen tablet (Gaomon S620). You write into a magnified strip while the page stays at normal size above it, or on the whole page, or on the page alone in Focus. Notebooks hold notes; a note is a stack of A4, Letter or endless sheets, saved as plain files in a folder you pick. Every stroke keeps its raw pen samples, so it can be redrawn with a different pen later.

This is a personal project. It isn't set up for anyone else to use, and things change without notice.

## Running it

Needs Node 24+, Rust (stable) and WebView2.

```sh
npm install
npm run tauri dev    # run the app
npm test             # Vitest
npm run check        # svelte-check
```

The look comes from the Vellum design system: `node scripts/tokens.mjs` turns `design/ds/tokens.json` into `src/styles/tokens.css` and `tokens.ts` (a test fails when they are out of date). In development, `?kit` shows the component kit.

The icon is `public/vellum.svg` (`public/favicon.svg` is the simplified small-size version). `npx tauri icon public/vellum.svg` regenerates `src-tauri/icons`; the 16–32 px frames of `icon.ico` are then swapped for the simplified version by hand.
