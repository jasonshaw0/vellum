<script lang="ts">
  interface Props {
    value: boolean;
    onchange(v: boolean): void;
    /** Names the switch for screen readers (the row's label). */
    label?: string;
  }
  let { value, onchange, label }: Props = $props();
</script>

<button type="button" class="toggle" class:on={value} role="switch" aria-checked={value} aria-label={label} onclick={() => onchange(!value)}>
  <span class="knob"></span>
</button>

<style>
  .toggle {
    position: relative;
    width: 38px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 11px;
    background: var(--line);
    flex: none;
    transition: background 0.15s;
  }
  .toggle.on {
    background: var(--accent);
  }
  .knob {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
    transition: transform 0.15s;
  }
  .on .knob {
    transform: translateX(16px);
  }
  .toggle:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
