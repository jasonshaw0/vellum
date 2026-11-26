<script lang="ts">
  import type { StabiliserMethod } from "../../engine/stabilise";
  import { DEFAULT_METHODS } from "../../pens/parse";
  import { PEN_LOOKS, lookOf, type PenLook } from "../../pens/look";
  import type { PenPreset, RendererKind } from "../../pens/types";
  import CurveEditor from "./CurveEditor.svelte";
  import Slider from "./Slider.svelte";

  interface Props {
    pen: PenPreset;
    livePressure: number | null;
    onchange: (p: PenPreset) => void;
    onduplicate: () => void;
  }
  let { pen, livePressure, onchange, onduplicate }: Props = $props();

  const locked = $derived(pen.builtin);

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
      Built-in pen — <button onclick={onduplicate}>Duplicate to edit</button>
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
    <label class="row">
      <span>Colour</span>
      <input type="color" value={pen.color} oninput={(e) => edit((p) => (p.color = (e.currentTarget as HTMLInputElement).value))} />
    </label>
    <Slider label="Size" value={pen.size} min={0.5} max={40} step={0.1} disabled={locked} onchange={(v) => edit((p) => (p.size = v))} />
    <Slider label="Opacity" value={pen.opacity} min={0.05} max={1} step={0.01} disabled={locked} onchange={(v) => edit((p) => (p.opacity = v))} />
  </fieldset>

  <fieldset disabled={locked}>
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
      <Slider label="Min cutoff" value={method.minCutoff} min={0.05} max={10} step={0.05} unit=" Hz" disabled={locked}
        onchange={(v) => edit((p) => { if (p.stabiliser.method.kind === "oneEuro") p.stabiliser.method.minCutoff = v; })} />
      <Slider label="Speed response" value={method.beta} min={0} max={0.2} step={0.001} disabled={locked}
        onchange={(v) => edit((p) => { if (p.stabiliser.method.kind === "oneEuro") p.stabiliser.method.beta = v; })} />
    {:else if method.kind === "gaussian"}
      <Slider label="Window" value={method.sigma} min={0.5} max={10} step={0.1} disabled={locked}
        onchange={(v) => edit((p) => { if (p.stabiliser.method.kind === "gaussian") p.stabiliser.method.sigma = v; })} />
    {:else if method.kind === "pulledString"}
      <Slider label="String length" value={method.length} min={0} max={30} step={0.5} disabled={locked}
        onchange={(v) => edit((p) => { if (p.stabiliser.method.kind === "pulledString") p.stabiliser.method.length = v; })} />
    {:else if method.kind === "spring"}
      <Slider label="Mass" value={method.mass} min={1} max={20} step={0.5} disabled={locked}
        onchange={(v) => edit((p) => { if (p.stabiliser.method.kind === "spring") p.stabiliser.method.mass = v; })} />
      <Slider label="Drag" value={method.drag} min={0.05} max={1} step={0.01} disabled={locked}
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

  <fieldset disabled={locked}>
    <legend>Ends and tidy-up</legend>
    <Slider label="Taper start" value={pen.taper.start} min={0} max={60} step={0.5} disabled={locked} onchange={(v) => edit((p) => (p.taper.start = v))} />
    <Slider label="Taper end" value={pen.taper.end} min={0} max={60} step={0.5} disabled={locked} onchange={(v) => edit((p) => (p.taper.end = v))} />
    <Slider label="Tidy on lift" value={pen.cleanup.strength} min={0} max={1} step={0.01} disabled={locked} onchange={(v) => edit((p) => (p.cleanup.strength = v))} />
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
    <legend>Blend</legend>
    <label class="row">
      <span>Mode</span>
      <select value={pen.blend} onchange={(e) => edit((p) => (p.blend = (e.currentTarget as HTMLSelectElement).value as PenPreset["blend"]))}>
        <option value="source-over">Normal</option>
        <option value="multiply">Multiply (highlighter)</option>
      </select>
    </label>
  </fieldset>
</div>

<style>
  .controls {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 0.75rem;
  }
  .banner {
    font-size: 0.8rem;
    background: var(--selected);
    padding: 0.5rem;
    border-radius: 6px;
  }
  fieldset {
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 0.5rem 0.75rem 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin: 0;
  }
  fieldset:disabled {
    opacity: 0.6;
  }
  legend {
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
    padding: 0 0.25rem;
  }
  .row {
    display: grid;
    grid-template-columns: 7.5rem 1fr;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.8rem;
  }
  .row span {
    color: var(--muted);
  }
  .check {
    font-size: 0.8rem;
    display: flex;
    gap: 0.4rem;
    align-items: center;
  }
  .hint {
    font-size: 0.75rem;
    color: var(--muted);
    margin: 0;
  }
</style>
