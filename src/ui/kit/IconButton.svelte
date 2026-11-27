<script lang="ts">
  // 40px circular button holding one icon. `label` is required: it is the accessible name and tooltip.
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import Icon, { type IconName } from "./Icon.svelte";

  interface Props extends Omit<HTMLButtonAttributes, "children"> {
    icon?: IconName;
    label: string;
    pressed?: boolean;
    tone?: "desk" | "leather" | "bare";
    size?: number;
    children?: Snippet;
  }
  let { icon, label, pressed, tone = "desk", size, class: klass = "", children, ...rest }: Props = $props();
</script>

<button
  type="button"
  class="vl-iconbtn {klass}"
  class:on-leather={tone === "leather"}
  class:bare={tone === "bare"}
  aria-label={label}
  title={label}
  aria-pressed={pressed === undefined ? undefined : pressed}
  style={size ? `width:${size}px;height:${size}px` : undefined}
  {...rest}
>
  {#if children}{@render children()}{:else if icon}<Icon name={icon} />{/if}
</button>
