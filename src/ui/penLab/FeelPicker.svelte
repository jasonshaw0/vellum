<script lang="ts">
  // A tool's feel: the pen's own settings, or one of four ready-made ones (pens/feel.ts).
  import { FEEL_ORDER, FEELS, type Feel } from "../../pens/feel";

  interface Props {
    value: Feel | undefined;
    onchange: (f: Feel | undefined) => void;
  }
  let { value, onchange }: Props = $props();

  const OWN_HINT = "Uses the pen's own smoothing and tidy (Advanced).";
  const options: { value: Feel | undefined; label: string }[] = [{ value: undefined, label: "Own" }, ...FEEL_ORDER.map((f) => ({ value: f, label: FEELS[f].label }))];
  const hint = $derived(value ? FEELS[value].hint : OWN_HINT);
</script>

<section class="feel">
  <h2 id="feel-label">Feel for this tool</h2>
  <div class="vl-seg sm" role="group" aria-labelledby="feel-label">
    {#each options as o (o.label)}
      <button type="button" aria-pressed={value === o.value} title={o.value ? FEELS[o.value].hint : OWN_HINT} onclick={() => onchange(o.value)}>{o.label}</button>
    {/each}
  </div>
  <p>{hint}</p>
</section>

<style>
  .feel {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-5) var(--space-4) var(--space-3);
    border-bottom: 1px solid var(--line);
  }
  h2 {
    margin: 0;
    font: 600 11px/14px var(--font-ui);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--ui-muted);
  }
  .vl-seg {
    align-self: stretch;
  }
  .vl-seg button {
    flex: 1 1 0;
    padding: 4px var(--space-2);
    font-size: 13px;
  }
  p {
    margin: 0;
    min-height: 32px;
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
</style>
