<script lang="ts">
  interface Props {
    date: string;
    unsaved: boolean;
    show: boolean;
  }
  let { date, unsaved, show }: Props = $props();
</script>

<!-- Status only: the input surface covers the window, so nothing here takes input. -->
{#if show || unsaved}
  <div class="status">
    {#if show}<span class="date">{date}</span>{/if}
    {#if unsaved}<span class="unsaved">Not saved: storage is full</span>{/if}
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
  .date {
    opacity: 0.8;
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
