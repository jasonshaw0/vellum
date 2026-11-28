<script lang="ts">
  import type { StabiliserMethod } from "../../engine/stabilise";
  import { FEELS, type Feel } from "../../pens/feel";
  import { DEFAULT_METHODS } from "../../pens/parse";
  import { PEN_LOOKS, lookOf, type PenLook } from "../../pens/look";
  import type { PenPreset, RendererKind } from "../../pens/types";
  import CurveEditor from "./CurveEditor.svelte";
  import Slider from "./Slider.svelte";

  interface Props {
    pen: PenPreset;
    livePressure: number | null;
    /** The tool's feel: while one is set it decides smoothing and tidy, so those are greyed out. */
    feel: Feel | undefined;
    onchange: (p: PenPreset) => void;
    onduplicate: () => void;
  }
  let { pen, livePressure, feel, onchange, onduplicate }: Props = $props();

  const locked = $derived(pen.builtin);
  const ruled = $derived(locked || !!feel);

  // Whether Advanced is open, remembered on this computer.
  const OPEN_KEY = "vellum.penlab.advanced";
  let advanced = $state(readOpen());
  function readOpen(): boolean {
    try {
      return localStorage.getItem(OPEN_KEY) === "1";
    } catch {
      return false;
    }
  }
  function toggled(e: Event) {
    advanced = (e.currentTarget as HTMLDetailsElement).open;
    try {
      localStorage.setItem(OPEN_KEY, advanced ? "1" : "0");
    } catch {
      // Not remembered; fine.
    }
  }

  const RENDERERS: { kind: RendererKind; label: string }[] = [
    { kind: "outline", label: "Solid ink" },
    { kind: "nib", label: "Fountain nib" },
    { kind: "stamp", label: "Pencil grain" },
    { kind: "marker", label: "Marker" },
  ];
  const LOOK_LABELS: Record<PenLook, string> = {
    ballpoint: "Ballpoint",
    fineliner: "Fineliner",
    fountain: "Fountain pen",
    brush: "Brush pen",
    pencil: "Pencil",
    marker: "Marker",
    highlighter: "Highlighter",
  };
  const METHODS: { kind: StabiliserMethod["kind"]; label: string; hint: string }[] = [
    { kind: "none", label: "None", hint: "Ink follows the pen exactly." },
    { kind: "oneEuro", label: "Adaptive (One Euro)", hint: "Smooths slow movement a lot, fast movement a little." },
    { kind: "gaussian", label: "Moving average", hint: "Averages each point with its neighbours." },
    { kind: "pulledString", label: "Pulled string", hint: "Ink only moves once the pen is a set distance away." },
    { kind: "spring", label: "Spring", hint: "Ink trails the pen like a weight on a spring." },
  ];

  /** Copy the pen, apply a change, and report it. */
  function edit(change: (p: PenPreset) => void) {
    const next = structuredClone(pen);
    change(next);
    onchange(next);
  }

  const method = $derived(pen.stabiliser.method);
  const hint = $derived(METHODS.find((m) => m.kind === method.kind)?.hint ?? "");
</script>

<div class="controls">
  {#if locked}
    <div class="banner">
      Built-in pens are read-only <button onclick={onduplicate}>Duplicate to edit</button>
    </div>
  {/if}

  <fieldset disabled={locked}>
    <legend>Basics</legend>
    <label class="row">
      <span>Name</span>
      <input type="text" value={pen.name} onchange={(e) => edit((p) => (p.name = (e.currentTarget as HTMLInputElement).value.trim() || p.name))} />
    </label>
    <label class="row">
      <span>Type</span>
      <select value={pen.renderer} onchange={(e) => edit((p) => (p.renderer = (e.currentTarget as HTMLSelectElement).value as RendererKind))}>
        {#each RENDERERS as r (r.kind)}<option value={r.kind}>{r.label}</option>{/each}
      </select>
    </label>
    <label class="row">
      <span>Looks like</span>
      <select value={lookOf(pen)} onchange={(e) => edit((p) => (p.look = (e.currentTarget as HTMLSelectElement).value as PenLook))}>
        {#each PEN_LOOKS as l (l)}<option value={l}>{LOOK_LABELS[l]}</option>{/each}
      </select>
    </label>
    <p class="hint">Ink and width come from the tool case; these settings shape how the pen behaves.</p>
    <Slider label="Opacity" value={pen.opacity} min={0.05} max={1} step={0.01} disabled={locked} onchange={(v) => edit((p) => (p.opacity = v))} />
  </fieldset>

  <details class="advanced" open={advanced} ontoggle={toggled}>
  <summary>Advanced</summary>
  {#if feel}
    <p class="ruled">{FEELS[feel].label} is setting smoothing and tidy for this tool. Choose Own to use these.</p>
  {/if}
  <fieldset disabled={ruled}>
    <legend>Smoothing while writing</legend>
    <label class="row">
      <span>Method</span>
      <select
        value={method.kind}
        onchange={(e) => edit((p) => (p.stabiliser.method = structuredClone(DEFAULT_METHODS[(e.currentTarget as HTMLSelectElement).value as StabiliserMethod["kind"]])))}
      >
        {#each METHODS as m (m.kind)}<option value={m.kind}>{m.label}</option>{/each}
      </select>
    </label>
    <p class="hint">{hint}</p>
    {#if method.kind === "oneEuro"}
      <Slider label="Min cutoff" value={method.minCutoff} min={0.05} max={10} step={0.05} unit=" Hz" disabled={ruled}
        onchange={(v) => edit((p) => { if (p.stabiliser.method.kind === "oneEuro") p.stabiliser.method.minCutoff = v; })} />
      <Slider label="Speed response" value={method.beta} min={0} max={0.2} step={0.001} disabled={ruled}
        onchange={(v) => edit((p) => { if (p.stabiliser.method.kind === "oneEuro") p.stabiliser.method.beta = v; })} />
    {:else if method.kind === "gaussian"}
      <Slider label="Window" value={method.sigma} min={0.5} max={10} step={0.1} disabled={ruled}
        onchange={(v) => edit((p) => { if (p.stabiliser.method.kind === "gaussian") p.stabiliser.method.sigma = v; })} />
    {:else if method.kind === "pulledString"}
      <Slider label="String length" value={method.length} min={0} max={30} step={0.5} disabled={ruled}
        onchange={(v) => edit((p) => { if (p.stabiliser.method.kind === "pulledString") p.stabiliser.method.length = v; })} />
    {:else if method.kind === "spring"}
      <Slider label="Mass" value={method.mass} min={1} max={20} step={0.5} disabled={ruled}
        onchange={(v) => edit((p) => { if (p.stabiliser.method.kind === "spring") p.stabiliser.method.mass = v; })} />
      <Slider label="Drag" value={method.drag} min={0.05} max={1} step={0.01} disabled={ruled}
        onchange={(v) => edit((p) => { if (p.stabiliser.method.kind === "spring") p.stabiliser.method.drag = v; })} />
    {/if}
    <label class="check">
      <input type="checkbox" checked={pen.stabiliser.catchUp} onchange={(e) => edit((p) => (p.stabiliser.catchUp = (e.currentTarget as HTMLInputElement).checked))} />
      Catch up on lift (stroke ends where the pen did)
    </label>
  </fieldset>

  <fieldset disabled={locked}>
    <legend>Pressure</legend>
    <CurveEditor curve={pen.pressure.curve} disabled={locked} {livePressure} onchange={(c) => edit((p) => (p.pressure.curve = c))} />
    <Slider label="Min width" value={pen.pressure.minWidthRatio} min={0} max={1} step={0.01} disabled={locked} onchange={(v) => edit((p) => (p.pressure.minWidthRatio = v))} />
    <Slider label="Speed → width" value={pen.pressure.speedInfluence} min={-1} max={1} step={0.01} disabled={locked} onchange={(v) => edit((p) => (p.pressure.speedInfluence = v))} />
    <Slider label="Smoothing" value={pen.pressure.smoothing} min={0} max={1} step={0.01} disabled={locked} onchange={(v) => edit((p) => (p.pressure.smoothing = v))} />
  </fieldset>

  <fieldset disabled={ruled}>
    <legend>Tidy on lift</legend>
    <Slider label="Strength" value={pen.cleanup.strength} min={0} max={1} step={0.01} disabled={ruled} onchange={(v) => edit((p) => (p.cleanup.strength = v))} />
    <label class="check">
      <input type="checkbox" checked={!!pen.cleanup.hooks} onchange={(e) => edit((p) => (p.cleanup.hooks = (e.currentTarget as HTMLInputElement).checked))} />
      Trim hooks (where the pen lands and lifts)
    </label>
    <label class="check">
      <input type="checkbox" checked={!!pen.cleanup.loops} onchange={(e) => edit((p) => (p.cleanup.loops = (e.currentTarget as HTMLInputElement).checked))} />
      Close loops that nearly meet
    </label>
    <p class="hint">Keeps small writing and sharp corners; removes only the wobble a stroke has.</p>
  </fieldset>

  <fieldset disabled={locked}>
    <legend>Ends</legend>
    <Slider label="Taper start" value={pen.taper.start} min={0} max={60} step={0.5} disabled={locked} onchange={(v) => edit((p) => (p.taper.start = v))} />
    <Slider label="Taper end" value={pen.taper.end} min={0} max={60} step={0.5} disabled={locked} onchange={(v) => edit((p) => (p.taper.end = v))} />
  </fieldset>

  {#if pen.renderer === "nib"}
    <fieldset disabled={locked}>
      <legend>Nib</legend>
      <Slider label="Nib angle" value={pen.nib.angle} min={-90} max={90} step={1} unit="°" disabled={locked} onchange={(v) => edit((p) => (p.nib.angle = v))} />
      <Slider label="Thin/thick" value={pen.nib.ratio} min={0.05} max={1} step={0.01} disabled={locked} onchange={(v) => edit((p) => (p.nib.ratio = v))} />
    </fieldset>
  {:else if pen.renderer === "stamp"}
    <fieldset disabled={locked}>
      <legend>Pencil</legend>
      <Slider label="Grain" value={pen.stamp.grain} min={0} max={1} step={0.01} disabled={locked} onchange={(v) => edit((p) => (p.stamp.grain = v))} />
      <Slider label="Jitter" value={pen.stamp.jitter} min={0} max={1} step={0.01} disabled={locked} onchange={(v) => edit((p) => (p.stamp.jitter = v))} />
      <Slider label="Spacing" value={pen.stamp.spacing} min={0.05} max={2} step={0.01} disabled={locked} onchange={(v) => edit((p) => (p.stamp.spacing = v))} />
    </fieldset>
  {/if}

  <fieldset disabled={locked}>
    <legend>Layer</legend>
    <label class="row">
      <span>Paint</span>
      <select value={pen.layer} onchange={(e) => edit((p) => (p.layer = (e.currentTarget as HTMLSelectElement).value as PenPreset["layer"]))}>
        <option value="ink">On top, like ink</option>
        <option value="under">Under the ink (highlighter)</option>
      </select>
    </label>
  </fieldset>
  </details>
</div>

<style>
  .controls {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-5) var(--space-4);
    min-width: 0;
  }
  .banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--oxblood-soft);
    color: var(--oxblood);
    font: 500 13px/18px var(--font-ui);
  }
  .banner button {
    appearance: none;
    padding: 4px 10px;
    border: 1px solid var(--oxblood);
    border-radius: var(--radius-pill);
    background: none;
    color: var(--oxblood);
    font: 500 12px/16px var(--font-ui);
  }
  fieldset {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
    margin: 0;
    padding: var(--space-2) 0 var(--space-3);
    border: 0;
    border-bottom: 1px solid var(--line);
  }
  fieldset:disabled {
    opacity: 0.6;
  }
  legend {
    padding: 0;
    margin-bottom: var(--space-2);
    font: 600 11px/14px var(--font-ui);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--ui-muted);
  }
  .row {
    display: grid;
    grid-template-columns: 108px minmax(0, 1fr);
    align-items: center;
    gap: var(--space-2);
    min-height: 34px;
    font: 400 13px/18px var(--font-ui);
  }
  .row span {
    color: var(--ui-muted);
  }
  .row input,
  .row select {
    width: 100%;
    min-width: 0;
    height: 30px;
    padding: 0 var(--space-2);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ui-ink);
    font: 400 13px/18px var(--font-ui);
  }
  .check {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    font: 400 13px/18px var(--font-ui);
  }
  .check input {
    accent-color: var(--oxblood);
  }
  .advanced {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .advanced summary {
    cursor: pointer;
    padding: var(--space-2) 0;
    font: 600 13px/18px var(--font-ui);
    color: var(--ui-ink);
  }
  .advanced[open] summary {
    margin-bottom: var(--space-2);
  }
  .ruled {
    margin: 0 0 var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--paper-shade);
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  .hint {
    margin: 0;
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
</style>
