<script lang="ts">
  // Dot plus words: the dot never appears alone.
  let {
    state = "saved",
    time,
    error,
    onretry,
  }: { state?: "saved" | "saving" | "error"; time?: string; error?: string; onretry?: () => void } = $props();
</script>

<span class="vl-save {state}" role="status" aria-live="polite">
  <span class="dot" aria-hidden="true"></span>
  {#if state === "saved"}Saved{time ? ` · ${time}` : ""}{:else if state === "saving"}Saving…{:else}Not saved{error ? ` · ${error}` : ""}{#if onretry}
      · <button type="button" onclick={onretry}>Retry</button>{/if}{/if}
</span>
