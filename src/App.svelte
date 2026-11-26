<script lang="ts">
  import Notebook from "./ui/notebook/Notebook.svelte";
</script>

<Notebook />

<style>
  :global(:root) {
    --bg: #f4f2ee;
    --panel: #fbfaf7;
    --paper: #fffdf7;
    --ink: #1f2430;
    --muted: #6b7280;
    --line: #dcd8d0;
    --hover: #efece6;
    --selected: #e3e9f5;
    --accent: #3b5bab;
    font-family: system-ui, "Segoe UI", sans-serif;
    font-size: 15px;
  }
  :global(body) {
    margin: 0;
    background: var(--bg);
  }
  :global(button) {
    font: inherit;
    font-size: 0.8rem;
    padding: 0.3rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: white;
    color: inherit;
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
    background: white;
    min-width: 0;
  }
</style>
