<script lang="ts">
  // On/off switch. Off has a line-strong outline so its boundary holds 3:1; on fills oxblood.
  let { checked, onchange, label }: { checked: boolean; onchange: (v: boolean) => void; label: string } = $props();
</script>

<button type="button" role="switch" class="toggle" aria-checked={checked} aria-label={label} title={label} onclick={() => onchange(!checked)}>
  <i></i>
</button>

<style>
  .toggle {
    appearance: none;
    flex: none;
    width: 40px;
    height: 24px;
    padding: 0;
    border-radius: var(--radius-pill);
    border: 1.5px solid var(--line-strong);
    background: var(--paper);
    position: relative;
    transition: background-color 0.16s ease, border-color 0.16s ease;
  }
  i {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 15px;
    height: 15px;
    border-radius: var(--radius-pill);
    background: var(--line-strong);
    transition: transform 0.2s cubic-bezier(0.2, 0.7, 0.2, 1), background-color 0.16s ease;
  }
  .toggle[aria-checked="true"] {
    background: var(--oxblood);
    border-color: var(--oxblood);
  }
  .toggle[aria-checked="true"] i {
    transform: translateX(16px);
    background: var(--on-oxblood);
  }
</style>
