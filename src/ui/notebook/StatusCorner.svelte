<script lang="ts">
  interface Props {
    /** "Course · Page". */
    title: string;
    /** Why saving fails, while it does. */
    error: string | null;
    readonly: boolean;
    show: boolean;
  }
  let { title, error, readonly, show }: Props = $props();
</script>

<!-- Status only: the input surface covers the window, so nothing here takes input. -->
{#if show || error || readonly}
  <div class="status">
    {#if show}<span class="title">{title}</span>{/if}
    {#if readonly}<span class="readonly">Read-only: made by a newer pcnotes</span>{/if}
    {#if error}<span class="unsaved">Not saved: {error}</span>{/if}
  </div>
{/if}

<style>
  .status {
    position: absolute;
    right: 8px;
    top: 8px;
    /* Stays inside the right margin (see MARGIN_MIN / 8% in view/strip.ts) so it never covers the page. */
    max-width: calc(max(140px, 8vw) - 16px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    align-items: flex-end;
    text-align: right;
    font-size: 0.75rem;
    color: var(--muted);
    pointer-events: none;
    z-index: 3;
  }
  .title {
    opacity: 0.8;
    overflow-wrap: anywhere;
  }
  .readonly {
    color: var(--ink);
    font-weight: 600;
  }
  /* Never dimmed: a red pill, so a failed save cannot go unnoticed. */
  .unsaved {
    padding: 5px 10px;
    border-radius: 12px;
    background: #d93a30;
    color: #fff;
    font-size: 0.9rem;
    font-weight: 600;
    line-height: 1.25;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  }
</style>
