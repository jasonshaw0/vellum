<script lang="ts">
  // A course as a cloth-bound notebook on the desk: a vellum label with its name, and the
  // count and last edit underneath.
  import type { Cloth } from "../../notes/library";

  interface Props {
    title: string;
    cloth: Cloth;
    meta: string;
    selected?: boolean;
    onopen: () => void;
  }
  let { title, cloth, meta, selected = false, onopen }: Props = $props();
</script>

<button type="button" class="vl-book {cloth}" class:selected aria-pressed={selected} onclick={onopen}>
  <div class="cover" aria-hidden="true">
    <span class="spine"></span>
    <span class="spine r"></span>
    <span class="band"></span>
    <div class="label"><b>{title}</b></div>
  </div>
  <div class="meta">
    <b>{title}</b>
    <span>{meta}</span>
  </div>
</button>

<style>
  .vl-book {
    width: 168px;
  }
  .vl-book :global(.cover) {
    height: 218px;
  }
  .band {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 30px;
    width: 6px;
    background: rgba(0, 0, 0, 0.18);
  }
  .vellum .band {
    background: var(--oxblood);
    opacity: 0.85;
  }
  .label {
    top: 50px !important;
    left: 28px !important;
    right: 42px !important;
  }
  .label b {
    font-size: 16px !important;
    line-height: 20px !important;
    overflow-wrap: break-word;
    hyphens: auto;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
  }
  .selected :global(.cover) {
    transform: translateY(-6px);
    box-shadow: var(--shadow-leather);
  }
  .meta b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
