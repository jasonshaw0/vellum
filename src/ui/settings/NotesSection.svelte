<script lang="ts">
  import Button from "../kit/Button.svelte";
  import Icon from "../kit/Icon.svelte";
  import Row from "../kit/Row.svelte";

  let { folder, onchange }: { folder: string; onchange: () => void } = $props();
</script>

<h3 class="section-label">Notes folder</h3>
<div class="folder">
  <Icon name="folder" size={22} />
  <code title={folder}>{folder}</code>
  <Button onclick={onchange}>Change…</Button>
</div>
<Row label="What's in it" hint="vellum.json lists your courses; each course is a folder with its notes inside. Deleted notes go to its trash folder." />
<Row label="Switching folders" hint="Choosing another folder opens it as it is; nothing is copied or moved." />

<style>
  .folder {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-4) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--paper-shade);
    color: var(--ui-muted);
  }
  code {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: 500 13px/20px var(--font-mono);
    color: var(--ui-ink);
  }
</style>
