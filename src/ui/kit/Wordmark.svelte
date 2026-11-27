<script lang="ts">
  let { size = "md" }: { size?: "md" | "sm" } = $props();
</script>

<span class="vl-wordmark" class:sm={size === "sm"}>Vellum</span>
