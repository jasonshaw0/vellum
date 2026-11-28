<script lang="ts" module>
  // Vellum's 20px line icons: 20-unit grid, 1.75 stroke, round caps, currentColor.
  // The first block is the design system's set; the rest are drawn to the same construction.
  export const ICON_PATHS = {
    "chevron-right": ["M8 4.5 13.5 10 8 15.5"],
    "chevron-left": ["M12 4.5 6.5 10 12 15.5"],
    "chevron-up": ["M4.5 12.5 10 7l5.5 5.5"],
    "chevron-down": ["M4.5 7.5 10 13l5.5-5.5"],
    undo: ["M7.5 4.5 3.5 8.5l4 4", "M3.5 8.5h8.25a4.75 4.75 0 0 1 0 9.5H9"],
    redo: ["m12.5 4.5 4 4-4 4", "M16.5 8.5H8.25a4.75 4.75 0 0 0 0 9.5H11"],
    grid: ["M3.5 3.5h5v5h-5z", "M11.5 3.5h5v5h-5z", "M3.5 11.5h5v5h-5z", "M11.5 11.5h5v5h-5z"],
    flask: ["M7.5 2.75h5", "M8.5 2.75v5L4 15.6A1.5 1.5 0 0 0 5.3 17.75h9.4a1.5 1.5 0 0 0 1.3-2.15L11.5 7.75v-5", "M6 12.5h8"],
    sliders: ["M3 5.5h8", "M15 5.5h2", "M3 14.5h2", "M9 14.5h8", "M13 3.5v4", "M7 12.5v4"],
    minus: ["M5 10h10"],
    plus: ["M10 5v10", "M5 10h10"],
    collapse: ["M4 16l4.5-4.5", "M8.5 15v-3.5H5", "M16 4l-4.5 4.5", "M11.5 5v3.5H15"],
    expand: ["M8.5 11.5 4 16", "M4 12.5V16h3.5", "M11.5 8.5 16 4", "M12.5 4H16v3.5"],
    search: ["M8.75 15a6.25 6.25 0 1 0 0-12.5 6.25 6.25 0 0 0 0 12.5z", "m13.25 13.25 4 4"],
    star: ["m10 2.75 2.2 4.6 5 .65-3.65 3.5.9 5-4.45-2.4-4.45 2.4.9-5L2.8 8l5-.65z"],
    more: ["M4.5 10h.01", "M10 10h.01", "M15.5 10h.01"],
    // Additions in the same construction.
    close: ["M5 5l10 10", "M15 5 5 15"],
    check: ["M4.5 10.5 8 14l7.5-8"],
    "win-min": ["M5 10.5h10"],
    "win-max": ["M5.5 5.5h9v9h-9z"],
    "win-restore": ["M5 8h7v7H5z", "M8 8V5h7v7h-3"],
    trash: ["M3.5 5.5h13", "M8 5.5V3.75h4V5.5", "M5 5.5l.8 10.6a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L15 5.5", "M8.5 9v5", "M11.5 9v5"],
    copy: ["M7 7h9.5v9.5H7z", "M4 13H3.5V3.5H13V4"],
    rename: ["M12.5 3.5l4 4L8 16H4v-4z", "M10.5 5.5l4 4"],
    move: ["M3 6.5h6l1.5 1.5H17v8.5H3z", "M8.5 12.25h5", "m11.5 10.25 2 2-2 2"],
    folder: ["M3 5.5h5l1.5 1.75H17v9.25H3z"],
    "folder-open": ["M3 15.5V4.5h5l1.5 1.75H15.5V9", "M3 15.5l2.25-6h12.25l-2.25 6z"],
    reset: ["M4 10a6 6 0 1 0 1.8-4.3", "M3.75 3.5v3.25H7"],
    book: ["M4 4.5A1.5 1.5 0 0 1 5.5 3H16v12H5.5A1.5 1.5 0 0 0 4 16.5z", "M4 16.5A1.5 1.5 0 0 0 5.5 18H16v-3"],
    "book-plus": ["M4 4.5A1.5 1.5 0 0 1 5.5 3H16v12H5.5A1.5 1.5 0 0 0 4 16.5z", "M4 16.5A1.5 1.5 0 0 0 5.5 18H16v-3", "M10 6.5v5", "M7.5 9h5"],
    page: ["M5 2.75h6.5L15 6.25v11H5z", "M11.5 2.75v3.5H15", "M7.5 10h5", "M7.5 13h5"],
    "page-plus": ["M5 2.75h6.5L15 6.25v11H5z", "M11.5 2.75v3.5H15", "M10 9v5", "M7.5 11.5h5"],
    /** A sheet with an arrow coming in (import a PDF), and one going out (export). */
    "page-in": ["M5 2.75h6.5L15 6.25v11H5z", "M11.5 2.75v3.5H15", "M10 8.5v5.5", "m7.75 11.75 2.25 2.25 2.25-2.25"],
    "page-out": ["M5 2.75h6.5L15 6.25v11H5z", "M11.5 2.75v3.5H15", "M10 14.5V9", "m7.75 11.25 2.25-2.25 2.25 2.25"],
    keyboard: ["M2.75 5.5h14.5v9H2.75z", "M5.5 8.25h.01", "M8.5 8.25h.01", "M11.5 8.25h.01", "M14.5 8.25h.01", "M6.5 11.5h7"],
    appearance: ["M10 16.75a6.75 6.75 0 1 0 0-13.5 6.75 6.75 0 0 0 0 13.5z", "M10 3.25v13.5", "M10 3.25a6.75 6.75 0 0 1 0 13.5z"],
    writing: ["M3 16.5h4.5", "M13.5 3.5l3 3L8 15l-4 1 1-4z"],
    nib: ["M10 2.75 15.25 8 10 17.25 4.75 8z", "M10 9.5v7.75", "M10 9.5h.01"],
    tune: ["M4 4v12", "M10 4v12", "M16 4v12", "M2.5 7h3", "M8.5 12h3", "M14.5 9h3"],
    info: ["M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M10 9v4.5", "M10 6.5h.01"],
    alert: ["M10 3 17.5 16H2.5z", "M10 8v3.5", "M10 13.75h.01"],
    pen: ["M11.5 3.5 16.5 8.5 10 15 4 16 5 10z", "M5 10l5 5", "M9.25 9.25h.01", "M4 16l5.25-5.25"],
    "arrow-left": ["M16 10H4", "M9 5l-5 5 5 5"],
    space: ["M3 3.5h14", "M3 16.5h14", "M10 6.5v7", "m7.5 8.5 2.5-2.5 2.5 2.5", "m7.5 11.5 2.5 2.5 2.5-2.5"],
    strip: ["M2.75 11.5h14.5v5H2.75z", "M2.75 4h14.5", "M2.75 7.5h9"],
    "shape-line": ["M4.5 15.5 15.5 4.5"],
    "shape-arrow": ["M4.5 15.5 15.5 4.5", "M9 4.5h6.5V11"],
    "shape-rect": ["M3.5 5.5h13v9h-13z"],
    "shape-ellipse": ["M10 15c3.6 0 6.5-2.24 6.5-5S13.6 5 10 5 3.5 7.24 3.5 10s2.9 5 6.5 5z"],
    "shape-axes": ["M6 17V3.5", "M4 5.5l2-2 2 2", "M3 14h13.5", "M14.5 12l2 2-2 2", "M10 13v2", "M5 10h2"],
    calculator: ["M5 2.75h10a1.25 1.25 0 0 1 1.25 1.25v12a1.25 1.25 0 0 1-1.25 1.25H5A1.25 1.25 0 0 1 3.75 16V4A1.25 1.25 0 0 1 5 2.75z", "M6.5 5.5h7v2.5h-7z", "M7 11h.01", "M10 11h.01", "M13 11h.01", "M7 14h.01", "M10 14h.01", "M13 14h.01"],
    eraser: ["M8 16h9", "M3.75 11.75l7.5-7.5a1.5 1.5 0 0 1 2.1 0l2.4 2.4a1.5 1.5 0 0 1 0 2.1L9 15.5a1.5 1.5 0 0 1-1 .5H6.2a1.5 1.5 0 0 1-1-.45l-1.45-1.45a1.5 1.5 0 0 1 0-2.35z", "M7.5 8l4.5 4.5"],
    sidebar: ["M3 4h14v12H3z", "M8 4v12", "M4.75 7h1.5", "M4.75 9.5h1.5"],
    grip: ["M7.5 5h.01", "M12.5 5h.01", "M7.5 10h.01", "M12.5 10h.01", "M7.5 15h.01", "M12.5 15h.01"],
  } as const;
  export type IconName = keyof typeof ICON_PATHS;
</script>

<script lang="ts">
  let { name, size, class: klass = "" }: { name: IconName; size?: number; class?: string } = $props();
</script>

<svg class="vl-icon {klass}" viewBox="0 0 20 20" aria-hidden="true" style={size ? `width:${size}px;height:${size}px` : undefined}>
  {#each ICON_PATHS[name] as d, i (i)}<path {d} />{/each}
</svg>
