<script lang="ts">
  // A modal sheet over a blurred scrim (Settings, Library dialogs). Registers with the overlay
  // stack, traps focus while open and gives it back to whatever had it before.
  import { onMount, type Snippet } from "svelte";
  import { overlays, trapFocus } from "../overlay/stack.svelte";

  let {
    onclose,
    label,
    width = 920,
    height,
    children,
    scrim = "blur",
  }: { onclose: () => void; label: string; width?: number; height?: number; children: Snippet; scrim?: "blur" | "plain" } = $props();

  let panel: HTMLElement;

  onMount(() => {
    const before = document.activeElement as HTMLElement | null;
    const remove = overlays.push(() => onclose());
    // Focus the first control unless something inside already asked for focus.
    queueMicrotask(() => {
      if (!panel.contains(document.activeElement)) (panel.querySelector<HTMLElement>("[data-autofocus]") ?? panel.querySelector<HTMLElement>("input, button"))?.focus();
    });
    return () => {
      remove();
      before?.focus?.();
    };
  });
</script>

<div class="scrim {scrim}" role="presentation" onpointerdown={(e) => e.target === e.currentTarget && onclose()}>
  <div
    bind:this={panel}
    class="sheet"
    role="dialog"
    aria-modal="true"
    aria-label={label}
    tabindex="-1"
    style="width:min({width}px, calc(100vw - 48px));{height ? `height:min(${height}px, calc(100vh - 48px))` : 'max-height:calc(100vh - 48px)'}"
    onkeydown={(e) => trapFocus(panel, e)}
  >
    {@render children()}
  </div>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--desk) 55%, transparent);
    animation: fade 0.16s ease-out;
  }
  .scrim.blur {
    backdrop-filter: blur(6px) saturate(0.9);
  }
  .sheet {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--paper);
    color: var(--ui-ink);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-leather);
    outline: none;
    animation: rise 0.2s cubic-bezier(0.2, 0.7, 0.2, 1);
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  @keyframes rise {
    from {
      transform: translateY(8px);
      opacity: 0;
    }
  }
</style>
