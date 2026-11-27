<script lang="ts" generics="T extends string">
  // Pill track for mutually exclusive choices (two to four).
  let {
    options,
    value,
    onchange,
    label,
    size = "md",
  }: { options: { value: T; label: string }[]; value: T; onchange: (v: T) => void; label: string; size?: "md" | "sm" } = $props();
</script>

<div class="vl-seg" class:sm={size === "sm"} role="group" aria-label={label}>
  {#each options as o (o.value)}
    <button type="button" aria-pressed={value === o.value} onclick={() => onchange(o.value)}>{o.label}</button>
  {/each}
</div>

<style>
  .sm :global(button) {
    padding: 4px var(--space-4);
    font-size: 13px;
  }
</style>
