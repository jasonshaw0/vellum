<script lang="ts">
  import { ACTIONS, ACTION_IDS, MAX_BINDINGS, type ActionId } from "../../keys/actions";
  import { CAPTURE_START, captureStep, findConflict, formatBinding, matches, sameBinding, type Binding, type CaptureState } from "../../keys/binding";
  import { addBinding, removeBinding, resetAction } from "../../keys/edit";
  import type { SettingsStore } from "./store.svelte";

  interface Props {
    settings: SettingsStore;
  }
  let { settings }: Props = $props();

  const keys = $derived(settings.current.keys);
  const GROUPS = ["Writing", "Tools", "Box", "App"] as const;
  const label = (id: ActionId) => ACTIONS.find((a) => a.id === id)?.label ?? id;

  /** Which chip is being rebound: an existing one (index) or the "+" chip (null). */
  let capturing: { action: ActionId; index: number | null } | null = $state(null);
  let step: CaptureState = $state(CAPTURE_START);
  /** A captured binding that another action already uses, waiting for Move / Cancel. */
  let conflict: { action: ActionId; index: number | null; binding: Binding; other: ActionId } | null = $state(null);

  function start(action: ActionId, index: number | null) {
    conflict = null;
    step = CAPTURE_START;
    capturing = { action, index };
  }

  function apply(action: ActionId, index: number | null, binding: Binding) {
    settings.update((s) => {
      if (index !== null) removeBinding(s.keys, action, index);
      addBinding(s.keys, action, binding);
    });
  }

  function finish(cap: { action: ActionId; index: number | null }, binding: Binding) {
    capturing = null;
    const current = settings.current.keys;
    const other = findConflict(current, binding, cap.action);
    if (other) {
      conflict = { ...cap, binding, other };
      return;
    }
    if (cap.index !== null && current[cap.action].some((x, i) => i === cap.index && sameBinding(x, binding))) return;
    apply(cap.action, cap.index, binding);
  }

  // While capturing, every key event is ours: nothing reaches the notebook, and Esc only cancels the capture.
  $effect(() => {
    const cap = capturing;
    if (!cap) return;
    const feed = (e: KeyboardEvent, type: "down" | "up") => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (type === "down" && e.repeat) return;
      step = captureStep(step, { key: e.key, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, type });
      if (step.status === "done") finish(cap, step.binding);
      else if (step.status === "cancelled") capturing = null;
    };
    const down = (e: KeyboardEvent) => feed(e, "down");
    const up = (e: KeyboardEvent) => feed(e, "up");
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
    };
  });

  // Row flash, so tablet and pen buttons can be tried out. Passive: the notebook handler still runs.
  let flashing: Partial<Record<ActionId, true>> = $state({});
  const timers = new Map<ActionId, ReturnType<typeof setTimeout>>();
  $effect(() => {
    if (capturing) return;
    const onKey = (e: KeyboardEvent) => {
      for (const id of ACTION_IDS) {
        if (!settings.current.keys[id].some((b) => matches(b, e))) continue;
        flashing[id] = true;
        clearTimeout(timers.get(id));
        timers.set(
          id,
          setTimeout(() => {
            delete flashing[id];
            timers.delete(id);
          }, 400),
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  $effect(() => () => timers.forEach((t) => clearTimeout(t)));

  function moveHere() {
    if (!conflict) return;
    const c = conflict;
    conflict = null;
    apply(c.action, c.index, c.binding);
  }

  function resetRow(id: ActionId) {
    capturing = null;
    conflict = null;
    settings.update((s) => resetAction(s.keys, id));
  }

  function resetAll() {
    capturing = null;
    conflict = null;
    settings.reset("keys");
  }
</script>

<div class="set-head">
  <h2>Keys &amp; buttons</h2>
  <button type="button" class="set-reset" onclick={resetAll}>Reset all</button>
</div>
<p class="intro">Tablet keys and pen buttons arrive as key presses. Click a key to change it, or + to add another. Press one while this is open to see which row it triggers.</p>

{#each GROUPS as group (group)}
  <h3>{group}</h3>
  {#each ACTIONS.filter((a) => a.group === group) as a (a.id)}
    <div class="set-row" class:flash={flashing[a.id]}>
      <span class="set-label">{a.label}</span>
      <div class="chips">
        {#if conflict?.action === a.id}
          <span class="conflict" role="alert">
            <b>{formatBinding(conflict.binding)}</b> used by {label(conflict.other)}
            <button type="button" class="act" onclick={moveHere}>Move it here</button>
            <button type="button" class="act" onclick={() => (conflict = null)}>Cancel</button>
          </span>
        {/if}
        {#each keys[a.id] as bind, i (i)}
          {#if capturing?.action === a.id && capturing.index === i}
            <span class="chip cap">press a key…</span>
          {:else}
            <span class="chip">
              <button type="button" class="face" title="Change this key" onclick={() => start(a.id, i)}>{formatBinding(bind)}</button>
              <button type="button" class="x" title="Remove" aria-label="Remove {formatBinding(bind)} from {a.label}" onclick={() => settings.update((s) => removeBinding(s.keys, a.id, i))}>×</button>
            </span>
          {/if}
        {/each}
        {#if capturing?.action === a.id && capturing.index === null}
          <span class="chip cap">press a key…</span>
        {:else if keys[a.id].length < MAX_BINDINGS}
          <button type="button" class="chip plus" title="Add a key" aria-label="Add a key to {a.label}" onclick={() => start(a.id, null)}>+</button>
        {/if}
        <button type="button" class="set-reset row-reset" onclick={() => resetRow(a.id)}>Reset</button>
      </div>
    </div>
  {/each}
{/each}

<div class="set-row fixed">
  <span class="set-label">Esc</span>
  <span class="set-hint">Esc — cancel / close, fixed</span>
</div>

<style>
  .intro {
    margin: 0 44px 8px 0;
    color: var(--muted);
    font-size: 0.8rem;
  }
  h3 {
    margin: 18px 0 2px;
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .set-row {
    transition: background 0.4s;
  }
  .set-row.flash {
    background: var(--hover);
    box-shadow: inset 3px 0 0 var(--accent);
    transition: none;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    box-sizing: border-box;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    color: var(--ink);
    font-size: 0.8rem;
  }
  .chip button {
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    height: 26px;
  }
  .face {
    padding: 0 8px;
    border-radius: 6px 0 0 6px;
  }
  .x {
    width: 22px;
    padding: 0;
    color: var(--muted);
    border-radius: 0 6px 6px 0;
  }
  .face:hover,
  .x:hover {
    background: var(--hover);
  }
  .plus {
    justify-content: center;
    width: 28px;
    padding: 0;
    border-style: dashed;
    color: var(--muted);
  }
  .plus:hover {
    color: var(--ink);
    background: var(--hover);
  }
  .cap {
    padding: 0 10px;
    border-color: var(--accent);
    color: var(--accent);
  }
  .conflict {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 0.78rem;
    color: var(--muted);
  }
  .conflict b {
    color: var(--ink);
    font-weight: 600;
  }
  .act {
    padding: 3px 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: none;
    color: var(--ink);
    font-size: 0.78rem;
  }
  .act:hover {
    background: var(--hover);
  }
  .row-reset {
    margin-left: 6px;
  }
  .fixed {
    margin-top: 8px;
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
