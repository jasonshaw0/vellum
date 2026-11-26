<script lang="ts">
  import Notebook from "./ui/notebook/Notebook.svelte";
  import { createSettingsStore } from "./ui/settings/store.svelte";

  const settings = createSettingsStore();
  $effect(() => {
    document.documentElement.dataset.theme = settings.current.appearance.theme;
  });
</script>

<Notebook {settings} />

<style>
  :global(:root[data-theme="dark"]) {
    color-scheme: dark;
    --bg: #26282e;
    --panel: #1f2126;
    --paper: #fffdf7;
    --paper-ink: #1f2430;
    --paper-muted: #6b7280;
    --paper-line: #dcd8d0;
    --ink: #e8e6e1;
    --muted: #9a9ca3;
    --line: #3a3d45;
    --hover: #2c2f36;
    --selected: #2f3a55;
    --accent: #3b5bab;
  }
  :global(:root[data-theme="light"]) {
    --bg: #f4f2ee;
    --panel: #fbfaf7;
    --paper: #fffdf7;
    --paper-ink: #1f2430;
    --paper-muted: #6b7280;
    --paper-line: #dcd8d0;
    --ink: #1f2430;
    --muted: #6b7280;
    --line: #dcd8d0;
    --hover: #efece6;
    --selected: #e3e9f5;
    --accent: #3b5bab;
  }
  :global(:root) {
    font-family: system-ui, "Segoe UI", sans-serif;
    font-size: 15px;
  }
  :global(body) {
    margin: 0;
    background: var(--bg);
    color: var(--ink);
  }
  :global(button) {
    font: inherit;
    font-size: 0.8rem;
    padding: 0.3rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    color: var(--ink);
    cursor: pointer;
  }
  :global(button:disabled) {
    opacity: 0.5;
    cursor: default;
  }
  :global(select, input[type="text"]) {
    font: inherit;
    font-size: 0.8rem;
    padding: 0.2rem 0.3rem;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--panel);
    color: var(--ink);
    min-width: 0;
  }
</style>
