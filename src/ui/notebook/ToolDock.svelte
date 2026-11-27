<script lang="ts">
  // The floating toolbar in Focus: the leather pencil case (pens stand in a pocket, the one
  // in hand rises out) or the minimal paper bar. Both carry the width control and inks.
  import { CASE_INKS, MINI_INKS, inkCss, type InkRef } from "../../ink/inks";
  import { WIDTH_MM } from "../../settings/defaults";
  import type { ToolKind, ToolSettings, WritingKind } from "../../settings/types";
  import { isWriting, SLOT_ORDER, slotWidth, TOOL_LABELS } from "../../tools/slots";
  import CustomSwatch from "../kit/CustomSwatch.svelte";
  import IconButton from "../kit/IconButton.svelte";
  import InkSwatch from "../kit/InkSwatch.svelte";
  import PenGlyph from "../kit/PenGlyph.svelte";
  import StrokeControl from "../kit/StrokeControl.svelte";
  import ToolIcon from "../kit/ToolIcon.svelte";

  interface Props {
    variant: "case" | "minimal";
    tools: ToolSettings;
    active: ToolKind;
    applyKind: WritingKind | null;
    onpick(kind: ToolKind): void;
    onink(ink: InkRef): void;
    onwidth(mm: number): void;
    oncustomink(el: HTMLElement): void;
    onexit(): void;
  }
  let { variant, tools, active, applyKind, onpick, onink, onwidth, oncustomink, onexit }: Props = $props();

  const shown = $derived(applyKind ?? active);
  const target: WritingKind | "eraser" | null = $derived(isWriting(shown) ? shown : shown === "eraser" ? "eraser" : null);
  const range = $derived(target ? WIDTH_MM[target] : WIDTH_MM.fountain);
  const width = $derived(target ? slotWidth(target, tools) : 0.6);
  const ink: InkRef | null = $derived(isWriting(shown) ? tools.slots[shown].ink : null);
  const palette = (list: readonly InkRef[]): InkRef[] => (shown === "highlighter" ? list.map((k) => (k === "yellow" ? "highlight" : k)) : [...list]);
  const label = (k: ToolKind, i: number) => `${TOOL_LABELS[k]} (${i + 1})`;
</script>

{#if variant === "case"}
  <div class="vl-case" role="toolbar" aria-label="Tools">
    <div class="pocket">
      <div class="well" aria-hidden="true"></div>
      <div class="pens">
        {#each SLOT_ORDER as k, i (k)}
          <button type="button" class="pen" aria-pressed={shown === k} aria-label={label(k, i)} title={label(k, i)} onclick={() => onpick(k)}>
            <PenGlyph kind={k} ink={isWriting(k) ? tools.slots[k].ink : undefined} length={140} />
          </button>
        {/each}
      </div>
      <div class="flap" aria-hidden="true"><span class="tab"></span><span class="stamp">Vellum</span></div>
    </div>
    <div class:off={!target}>
      <StrokeControl value={width} min={range.min} max={range.max} step={range.step} ink={ink ?? "grey"} onchange={onwidth} />
    </div>
    <span class="sep" aria-hidden="true"></span>
    <div class="inks" role="radiogroup" aria-label="Ink" class:off={!ink}>
      {#each palette(CASE_INKS) as k (k)}<InkSwatch ink={k} checked={ink === k} onselect={() => ink && onink(k)} />{/each}
      <CustomSwatch onclick={(e) => ink && oncustomink(e.currentTarget as HTMLElement)} />
    </div>
    <span class="sep" aria-hidden="true"></span>
    <IconButton icon="collapse" label="Leave Focus (Esc)" tone="leather" onclick={onexit} />
  </div>
{:else}
  <div class="vl-mini" role="toolbar" aria-label="Tools">
    <div class="tools">
      {#each SLOT_ORDER as k, i (k)}
        <button type="button" class="tool" aria-pressed={shown === k} aria-label={label(k, i)} title={label(k, i)} onclick={() => onpick(k)}>
          <ToolIcon kind={k} />
          {#if isWriting(k)}<i class="badge" style:background={inkCss(tools.slots[k].ink)}></i>{/if}
        </button>
      {/each}
    </div>
    <span class="sep" aria-hidden="true"></span>
    <div class="inks" role="radiogroup" aria-label="Ink" class:off={!ink}>
      {#each palette(MINI_INKS) as k (k)}<InkSwatch ink={k} surface="paper" checked={ink === k} onselect={() => ink && onink(k)} />{/each}
      {#if ink && !palette(MINI_INKS).includes(ink)}<InkSwatch ink={ink} surface="paper" checked onselect={() => {}} />{/if}
      <CustomSwatch onclick={(e) => ink && oncustomink(e.currentTarget as HTMLElement)} />
    </div>
    <span class="sep" aria-hidden="true"></span>
    <div class:off={!target}>
      <StrokeControl orientation="horizontal" value={width} min={range.min} max={range.max} step={range.step} ink={ink ?? "grey"} onchange={onwidth} />
    </div>
    <span class="sep" aria-hidden="true"></span>
    <IconButton icon="collapse" label="Leave Focus (Esc)" tone="bare" onclick={onexit} />
  </div>
{/if}

<style>
  .off {
    opacity: 0.45;
    pointer-events: none;
  }
  .vl-case,
  .vl-mini {
    white-space: nowrap;
  }
  .vl-case :global(.vl-iconbtn) {
    flex: none;
  }
  .vl-mini .inks :global(.vl-swatch) {
    width: 32px;
    height: 32px;
  }
  .vl-mini .inks :global(.vl-swatch i) {
    width: 24px;
    height: 24px;
  }
</style>
