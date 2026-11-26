<script lang="ts">
  interface Props {
    /** The notes folder in use. */
    folder: string;
    /** Picks another folder; the open page is saved first. */
    onchange(): void;
  }
  let { folder, onchange }: Props = $props();
</script>

<div class="set-head">
  <h2>Notes</h2>
</div>

<div class="set-row">
  <span class="set-label">Notes folder <span class="set-hint">· {folder}</span></span>
  <button type="button" onclick={onchange}>Change…</button>
</div>
<p class="set-note">
  Courses, pages, pens and settings are all kept in this folder; back it up to back up everything. Changing it saves the open page, then
  opens the other folder as it is (or sets it up if it is new). Nothing is copied, and this folder is left as it is.
</p>

<style>
  .set-hint {
    overflow-wrap: anywhere;
  }
</style>
