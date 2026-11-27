<script lang="ts">
  import { ACTIONS, ACTION_IDS, MAX_BINDINGS, type ActionId } from "../../keys/actions";
  import { CAPTURE_START, captureStep, findConflict, formatBinding, matches, sameBinding, type Binding, type CaptureState } from "../../keys/binding";
  import { rebind, removeBinding, resetAction } from "../../keys/edit";
  import { overlays } from "../overlay/stack.svelte";
  import Button from "../kit/Button.svelte";
  import Icon from "../kit/Icon.svelte";
  import type { SettingsStore } from "./store.svelte";

  interface Props {
    settings: SettingsStore;
  }
  let { settings }: Props = $props();

  const keys = $derived(settings.current.keys);
  const GROUPS = ["Writing", "Tools", "Box", "App"] as const;
  const GROUP_LABELS: Record<(typeof GROUPS)[number], string> = { Writing: "Writing", Tools: "Tools", Box: "The strip", App: "App" };
  /** "Ctrl+Shift+Z" as separate keycaps. */
  const caps = (b: Binding) => formatBinding(b).split("+");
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
    settings.update((s) => rebind(s.keys, action, index, binding));
  }

  function finish(cap: { action: ActionId; index: number | null }, binding: Binding) {
    capturing = null;
    const current = settings.current.keys;
    const other = findConflict(current, binding, cap.action);
    if (other) {
      conflict = { ...cap, binding, other };
      return;
    }
    // Already on this action (this chip or another one): keep everything as it is.
    if (current[cap.action].some((x) => sameBinding(x, binding))) return;
    apply(cap.action, cap.index, binding);
  }

  // While capturing, every key event is ours: nothing reaches the notebook, and Esc only
  // cancels the capture (it is the top overlay, so Esc doesn't close Settings).
  $effect(() => {
    const cap = capturing;
    if (!cap) return;
    const remove = overlays.push(() => (capturing = null));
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
      remove();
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

<div class="top">
  <Button variant="default" size="sm" icon="reset" onclick={resetAll}>Reset all</Button>
</div>

{#each GROUPS as group (group)}
  <h3 class="section-label">{GROUP_LABELS[group]}</h3>
  {#each ACTIONS.filter((a) => a.group === group) as a (a.id)}
    <div class="row" class:flash={flashing[a.id]}>
      <span class="label">{a.label}{#if flashing[a.id]}<em>just pressed</em>{/if}</span>
      <div class="chips">
        {#if conflict?.action === a.id}
          <span class="conflict" role="alert">
            <b>{formatBinding(conflict.binding)}</b> is on {label(conflict.other)}
            <Button size="sm" onclick={moveHere}>Move it here</Button>
            <Button size="sm" variant="quiet" onclick={() => (conflict = null)}>Cancel</Button>
          </span>
        {/if}
        {#each keys[a.id] as bind, i (i)}
          {#if i > 0}<span class="or">or</span>{/if}
          {#if capturing?.action === a.id && capturing.index === i}
            <span class="cap">Press a key…</span>
          {:else}
            <span class="binding">
              <button type="button" class="face" title="Change this key" aria-label="Change {formatBinding(bind)} for {a.label}" onclick={() => start(a.id, i)}>
                {#each caps(bind) as c, j (j)}<kbd>{c}</kbd>{/each}
              </button>
              <button type="button" class="x" title="Remove" aria-label="Remove {formatBinding(bind)} from {a.label}" onclick={() => settings.update((s) => removeBinding(s.keys, a.id, i))}><Icon name="close" size={12} /></button>
            </span>
          {/if}
        {/each}
        {#if capturing?.action === a.id && capturing.index === null}
          <span class="cap">Press a key…</span>
        {:else if keys[a.id].length < MAX_BINDINGS}
          <button type="button" class="plus" title="Add a key" aria-label="Add a key to {a.label}" onclick={() => start(a.id, null)}><Icon name="plus" size={14} /></button>
        {:else}
          <span class="plus-space"></span>
        {/if}
        <button type="button" class="reset" title="Reset {a.label}" aria-label="Reset {a.label}" onclick={() => resetRow(a.id)}><Icon name="reset" size={14} /></button>
      </div>
    </div>
  {/each}
{/each}

<p class="fixed"><kbd>Esc</kbd> always closes and cancels. It can't be rebound.</p>

<style>
  .top {
    display: flex;
    justify-content: flex-end;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    min-height: 46px;
    padding: var(--space-1) var(--space-3);
    border-bottom: 1px solid var(--line);
    border-radius: var(--radius-sm);
    transition: background-color 0.4s;
  }
  .row.flash {
    background: color-mix(in srgb, var(--brass) 18%, var(--paper));
    transition: none;
  }
  .label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font: 400 15px/22px var(--font-ui);
  }
  .label em {
    font: 600 11px/14px var(--font-ui);
    font-style: normal;
    padding: 2px 8px;
    border-radius: var(--radius-pill);
    background: var(--brass);
    color: var(--leather);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
  }
  .binding {
    display: inline-flex;
    align-items: center;
    border-radius: var(--radius-sm);
  }
  .face {
    appearance: none;
    display: inline-flex;
    gap: 4px;
    padding: 2px;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
  }
  .face:hover {
    background: var(--paper-shade);
  }
  kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 30px;
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--line-strong);
    border-bottom-width: 2px;
    border-radius: 6px;
    background: var(--paper);
    color: var(--ui-ink);
    font: 500 13px/18px var(--font-ui);
  }
  .x,
  .plus,
  .reset {
    appearance: none;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border-radius: 50%;
    border: 0;
    background: none;
    color: var(--ui-muted);
  }
  .x {
    width: 20px;
    height: 20px;
    margin-left: -2px;
    opacity: 0;
  }
  .binding:hover .x,
  .x:focus-visible {
    opacity: 1;
  }
  .plus {
    border: 1px solid var(--line);
  }
  .plus-space {
    width: 26px;
  }
  .x:hover,
  .plus:hover,
  .reset:hover {
    background: var(--paper-shade);
    color: var(--ui-ink);
  }
  .or {
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  .cap {
    display: inline-flex;
    align-items: center;
    height: 30px;
    padding: 0 var(--space-3);
    border: 1.5px dashed var(--oxblood);
    border-radius: 6px;
    color: var(--oxblood);
    font: 500 13px/18px var(--font-ui);
  }
  .conflict {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
  }
  .conflict b {
    color: var(--ui-ink);
    font-weight: 600;
  }
  .fixed {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-5) var(--space-3) 0;
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
  }
</style>
