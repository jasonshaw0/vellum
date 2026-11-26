<script lang="ts">
  interface Props {
    colors: string[];
    value: string;
    onchange(c: string): void;
    /** Names the group for screen readers (the row's label). */
    label?: string;
  }
  let { colors, value, onchange, label }: Props = $props();

  const current = $derived(value.toLowerCase());
  /** A colour picked with the native picker that is not one of the swatches. */
  const custom = $derived(!colors.some((c) => c.toLowerCase() === current));
</script>

<div class="swatches" role="group" aria-label={label}>
  {#each colors as c (c)}
    <button type="button" class="sw" class:on={c.toLowerCase() === current} style:background={c} title={c} aria-label={c} aria-pressed={c.toLowerCase() === current} onclick={() => onchange(c.toLowerCase())}></button>
  {/each}
  <label class="sw any" class:on={custom} style:background={custom ? current : null} title="Any colour">
    <input type="color" value={current} aria-label="Any colour" oninput={(e) => onchange(e.currentTarget.value.toLowerCase())} />
  </label>
</div>

<style>
  .swatches {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .sw {
    position: relative;
    box-sizing: border-box;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 1px solid rgba(128, 128, 128, 0.55);
    border-radius: 50%;
    cursor: pointer;
    flex: none;
  }
  /* A ring a little outside the swatch, so it reads on light and dark paper alike. */
  .sw.on {
    outline: 2px solid var(--ink);
    outline-offset: 2px;
  }
  .sw:focus-visible,
  .any:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .any {
    overflow: hidden;
    background: conic-gradient(#e44, #ee4, #4e4, #4ee, #44e, #e4e, #e44);
  }
  .any input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    opacity: 0;
    cursor: pointer;
  }
</style>
