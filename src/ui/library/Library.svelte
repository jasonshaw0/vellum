<script lang="ts">
  // The Library: courses as notebooks on the desk, the chosen one's notes beside them.
  // Opens over the notebook (Esc goes back to the open note). Notes and notebooks reorder
  // by dragging (pointer events, so the pen works too).
  import { onMount, tick, untrack } from "svelte";
  import { localDateKey } from "../../doc/date";
  import type { LibraryAction } from "../../notes/actions";
  import { CLOTHS, type Cloth, type Course, type PageEntry } from "../../notes/library";
  import WindowControls from "../app/WindowControls.svelte";
  import { dragFromBar } from "../app/window";
  import Button from "../kit/Button.svelte";
  import Dialog, { type DialogSpec } from "../kit/Dialog.svelte";
  import Icon from "../kit/Icon.svelte";
  import IconButton from "../kit/IconButton.svelte";
  import Menu, { type MenuItem } from "../kit/Menu.svelte";
  import NotebookCover from "../kit/NotebookCover.svelte";
  import { anchorOf, type Anchor } from "../kit/Popover.svelte";
  import Wordmark from "../kit/Wordmark.svelte";
  import { overlays } from "../overlay/stack.svelte";

  interface Props {
    courses: Course[];
    openPageId: string;
    notices: string[];
    /** The last action's failure, if any. */
    error: string | null;
    onopen(pageId: string): void;
    onaction(a: LibraryAction): void;
    onclose(): void;
  }
  let { courses, openPageId, notices, error, onopen, onaction, onclose }: Props = $props();

  const courseOf = (pageId: string) => courses.find((c) => c.pages.some((p) => p.id === pageId));
  let selectedId = $state(untrack(() => courseOf(openPageId)?.id ?? courses[0]?.id ?? ""));
  const selected: Course | undefined = $derived(courses.find((c) => c.id === selectedId) ?? courseOf(openPageId) ?? courses[0]);
  const clothOf = (c: Course, i: number): Cloth => c.cloth ?? CLOTHS[i % CLOTHS.length]!;

  type Editing = { kind: "newCourse" } | { kind: "newPage" } | { kind: "renameCourse"; id: string } | { kind: "renamePage"; id: string };
  let editing: Editing | null = $state(null);
  let editText = $state("");
  let input: HTMLInputElement | undefined = $state();
  let menu: { anchor: Anchor; items: MenuItem[]; label: string } | null = $state(null);
  let confirm: DialogSpec | null = $state.raw(null);
  let drag: { kind: "course" | "page"; id: string; from: number; over: number } | null = $state(null);

  onMount(() => overlays.push(() => (editing ? (editing = null) : onclose())));

  /** Courses before "New notebook": the one that appears after it gets selected. */
  let known: Set<string> | null = null;
  $effect(() => {
    const fresh = known && courses.find((c) => !known!.has(c.id));
    if (fresh) {
      known = null;
      selectedId = fresh.id;
    }
  });

  async function startEdit(e: Editing, text: string) {
    menu = null;
    editing = e;
    editText = text;
    await tick();
    input?.focus();
    input?.select();
  }

  function commitEdit() {
    const e = editing;
    const text = editText.trim();
    editing = null;
    if (!e || !text) return;
    if (e.kind === "newCourse") {
      known = new Set(courses.map((c) => c.id));
      onaction({ kind: "createCourse", name: text });
    }
    else if (e.kind === "newPage" && selected) onaction({ kind: "createPage", courseId: selected.id, title: text });
    else if (e.kind === "renameCourse") onaction({ kind: "renameCourse", id: e.id, name: text });
    else if (e.kind === "renamePage") onaction({ kind: "renamePage", id: e.id, title: text });
  }

  function onInputKey(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      commitEdit();
    }
  }

  function askDeleteCourse(c: Course) {
    const n = c.pages.length;
    confirm = {
      title: `Delete “${c.name}”?`,
      message: n
        ? `The notebook and its ${n} note${n === 1 ? "" : "s"} go to the trash folder inside your notes folder.`
        : "This deletes the empty notebook.",
      buttons: [
        { label: "Cancel", onclick: () => (confirm = null) },
        { label: "Delete notebook", danger: true, onclick: () => ((confirm = null), onaction({ kind: "deleteCourse", id: c.id })) },
      ],
    };
  }

  function askDeletePage(p: PageEntry) {
    confirm = {
      title: `Delete “${p.title}”?`,
      message: "The note and its ink go to the trash folder inside your notes folder.",
      buttons: [
        { label: "Cancel", onclick: () => (confirm = null) },
        { label: "Delete note", danger: true, onclick: () => ((confirm = null), onaction({ kind: "deletePage", id: p.id })) },
      ],
    };
  }

  function courseMenu(c: Course, el: HTMLElement) {
    menu = {
      label: c.name,
      anchor: anchorOf(el),
      items: [
        { label: "Rename notebook", icon: "rename", onselect: () => void startEdit({ kind: "renameCourse", id: c.id }, c.name) },
        {
          label: "Cover",
          icon: "book",
          submenu: CLOTHS.map((cl) => ({ label: cl[0]!.toUpperCase() + cl.slice(1), icon: c.cloth === cl ? ("check" as const) : undefined, onselect: () => onaction({ kind: "setCloth", id: c.id, cloth: cl }) })),
        },
        { label: "Delete notebook…", icon: "trash", danger: true, divider: true, onselect: () => askDeleteCourse(c) },
      ],
    };
  }

  function pageMenu(p: PageEntry, el: HTMLElement) {
    const others = courses.filter((c) => c.id !== selected?.id && !c.readonly);
    menu = {
      label: p.title,
      anchor: anchorOf(el),
      items: [
        { label: "Rename note", icon: "rename", onselect: () => void startEdit({ kind: "renamePage", id: p.id }, p.title) },
        { label: "Duplicate note", icon: "copy", onselect: () => onaction({ kind: "duplicatePage", id: p.id }) },
        {
          label: "Move to notebook",
          icon: "move",
          disabled: others.length === 0,
          submenu: others.map((c) => ({ label: c.name, icon: "book" as const, onselect: () => onaction({ kind: "movePageTo", id: p.id, courseId: c.id }) })),
        },
        { label: "Delete note…", icon: "trash", danger: true, divider: true, onselect: () => askDeletePage(p) },
      ],
    };
  }

  // ---------- drag to reorder ----------
  function dragStart(kind: "course" | "page", id: string, index: number, e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { kind, id, from: index, over: index };
  }
  function dragMove(e: PointerEvent) {
    if (!drag) return;
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(`[data-${drag.kind}-index]`);
    const i = el ? Number(el.dataset[`${drag.kind}Index`]) : NaN;
    if (Number.isFinite(i)) drag.over = i;
  }
  function dragEnd() {
    const d = drag;
    drag = null;
    if (!d || d.over === d.from) return;
    onaction(d.kind === "course" ? { kind: "moveCourse", id: d.id, toIndex: d.over } : { kind: "movePage", id: d.id, toIndex: d.over });
  }

  const today = localDateKey(new Date());
  function when(ms: number): string {
    if (!ms) return "";
    const d = new Date(ms);
    if (localDateKey(d) === today) return "Today";
    const y = new Date();
    y.setDate(y.getDate() - 1);
    if (localDateKey(d) === localDateKey(y)) return "Yesterday";
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString("en-GB", sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
  }
  const lastEdit = (c: Course) => c.pages.reduce((m, p) => Math.max(m, p.edited), 0);
  const metaOf = (c: Course) => [`${c.pages.length} note${c.pages.length === 1 ? "" : "s"}`, when(lastEdit(c))].filter(Boolean).join(" · ");
</script>

<div class="library" role="dialog" aria-modal="true" aria-label="Library">
  <!-- The bar's empty space drags the window (mouse or pen); keyboard users have the OS shortcuts. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<header class="bar" onpointerdown={dragFromBar}>
    <Wordmark />
    <span class="vl-divider-v" aria-hidden="true"></span>
    <h1>Library</h1>
    <span class="grow"></span>
    {#if editing?.kind !== "newCourse"}
      <Button icon="book-plus" onclick={() => startEdit({ kind: "newCourse" }, "")}>New notebook</Button>
    {/if}
    <IconButton icon="close" label="Back to your note (Esc)" onclick={onclose} />
    <WindowControls />
  </header>

  <div class="body">
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <section class="shelf" aria-label="Notebooks" onpointermove={dragMove} onpointerup={dragEnd} onpointercancel={() => (drag = null)}>
      {#each notices as n, i (i)}<p class="notice"><Icon name="info" size={16} />{n}</p>{/each}
      <div class="covers">
        {#each courses as c, i (c.id)}
          <div class="slot" data-course-index={i} class:over={drag?.kind === "course" && drag.over === i && drag.from !== i}>
            {#if editing?.kind === "renameCourse" && editing.id === c.id}
              <input class="name-edit" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} aria-label="Notebook name" />
            {:else}
              <NotebookCover title={c.name} cloth={clothOf(c, i)} meta={metaOf(c)} selected={c.id === selected?.id} onopen={() => (selectedId = c.id)} />
              <div class="cover-actions">
                <span class="handle" title="Drag to reorder" role="presentation" onpointerdown={(e) => dragStart("course", c.id, i, e)}><Icon name="grip" size={16} /></span>
                {#if !c.readonly}<IconButton icon="more" label="Notebook menu" tone="bare" size={28} onclick={(e) => courseMenu(c, e.currentTarget)} />{/if}
              </div>
            {/if}
          </div>
        {/each}
        {#if editing?.kind === "newCourse"}
          <div class="slot new">
            <div class="blank-cover"><Icon name="book-plus" size={28} /></div>
            <input class="name-edit" placeholder="Notebook name" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} aria-label="New notebook name" />
          </div>
        {/if}
      </div>
      {#if courses.length === 0 && editing?.kind !== "newCourse"}
        <p class="empty">No notebooks yet. Start one for each course or subject.</p>
      {/if}
    </section>

    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <section class="notes" aria-label="Notes" onpointermove={dragMove} onpointerup={dragEnd} onpointercancel={() => (drag = null)}>
      {#if error}<p class="error" role="alert"><Icon name="alert" size={16} />{error}</p>{/if}
      {#if selected}
        <div class="head">
          <div>
            <p class="eyebrow">NOTEBOOK</p>
            <h2>{selected.name}</h2>
            <p class="meta">{metaOf(selected)}{selected.readonly ? " · read-only (made by a newer Vellum)" : ""}</p>
          </div>
          {#if !selected.readonly && editing?.kind !== "newPage"}
            <Button variant="primary" icon="page-plus" onclick={() => startEdit({ kind: "newPage" }, "")}>New note</Button>
          {/if}
        </div>
        {#if editing?.kind === "newPage"}
          <input class="name-edit row-edit" placeholder="Note title, e.g. Lecture 14 · Aldol condensation" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} aria-label="New note title" />
        {/if}
        <ol>
          {#each selected.pages as p, i (p.id)}
            <li data-page-index={i} class:open={p.id === openPageId} class:over={drag?.kind === "page" && drag.over === i && drag.from !== i}>
              {#if !selected.readonly}
                <span class="handle" title="Drag to reorder" role="presentation" onpointerdown={(e) => dragStart("page", p.id, i, e)}><Icon name="grip" size={16} /></span>
              {/if}
              {#if editing?.kind === "renamePage" && editing.id === p.id}
                <input class="name-edit row-edit" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} aria-label="Note title" />
              {:else}
                <button type="button" class="note" onclick={() => onopen(p.id)}>
                  <span class="title">{p.title}</span>
                  <span class="when">{p.id === openPageId ? "Open now" : when(p.edited)}</span>
                </button>
                {#if !selected.readonly}
                  <IconButton icon="more" label="Note menu" tone="bare" size={32} onclick={(e) => pageMenu(p, e.currentTarget)} />
                {/if}
              {/if}
            </li>
          {:else}
            <li class="empty">No notes yet.</li>
          {/each}
        </ol>
      {:else}
        <p class="empty">Make a notebook to start writing.</p>
      {/if}
    </section>
  </div>
</div>

{#if menu}
  <Menu items={menu.items} anchor={menu.anchor} label={menu.label} onclose={() => (menu = null)} />
{/if}
{#if confirm}
  <Dialog {...confirm} />
{/if}

<style>
  .library {
    position: fixed;
    inset: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    background: var(--desk);
    animation: fade 0.16s ease-out;
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    height: 58px;
    padding: 0 var(--space-3) 0 32px;
  }
  h1 {
    margin: 0;
    font: 500 16px/22px var(--font-ui);
  }
  .grow {
    flex: 1;
  }
  .body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(360px, 460px);
    gap: var(--space-5);
    padding: var(--space-3) var(--space-5) var(--space-5);
  }
  .shelf {
    overflow-y: auto;
    padding: var(--space-5) var(--space-4);
  }
  .covers {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-7);
  }
  .slot {
    position: relative;
    display: grid;
    gap: var(--space-2);
    border-radius: var(--radius-md);
  }
  .slot.over {
    outline: 2px dashed var(--oxblood);
    outline-offset: 8px;
  }
  .cover-actions {
    position: absolute;
    top: 6px;
    right: 6px;
    display: flex;
    gap: 2px;
    opacity: 0;
    transition: opacity 0.16s ease;
  }
  .slot:hover .cover-actions,
  .slot:focus-within .cover-actions {
    opacity: 1;
  }
  .cover-actions :global(.vl-iconbtn) {
    background: var(--paper);
  }
  .handle {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    color: var(--ui-muted);
    cursor: grab;
    touch-action: none;
  }
  .cover-actions .handle {
    background: var(--paper);
  }
  .blank-cover {
    width: 168px;
    height: 218px;
    display: grid;
    place-items: center;
    border: 2px dashed var(--line-strong);
    border-radius: 4px var(--radius-md) var(--radius-md) 4px;
    color: var(--ui-muted);
  }
  .name-edit {
    width: 168px;
    height: 34px;
    padding: 0 var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ui-ink);
    font: 400 14px/20px var(--font-ui);
    outline: none;
  }
  .name-edit:focus {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  .row-edit {
    width: 100%;
    margin-bottom: var(--space-2);
  }
  .notes {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: var(--space-6);
    background: var(--paper);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-page);
    overflow-y: auto;
  }
  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-4);
    margin-bottom: var(--space-4);
  }
  .eyebrow {
    margin: 0;
    font: 600 12px/16px var(--font-ui);
    letter-spacing: 0.14em;
    color: var(--oxblood);
  }
  h2 {
    margin: var(--space-1) 0 0;
    font: 400 36px/42px var(--font-serif);
    letter-spacing: -0.015em;
  }
  .meta {
    margin: var(--space-1) 0 0;
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--line);
  }
  li {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-height: 52px;
    border-bottom: 1px solid var(--line);
  }
  li.over {
    box-shadow: inset 0 2px 0 var(--oxblood);
  }
  li.open .title {
    font-weight: 600;
  }
  li.open {
    background: color-mix(in srgb, var(--oxblood-soft) 60%, transparent);
  }
  .note {
    appearance: none;
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-4);
    padding: var(--space-3) var(--space-2);
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--ui-ink);
    text-align: left;
  }
  .note:hover {
    background: var(--paper-shade);
  }
  .title {
    font: 400 16px/22px var(--font-ui);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .when {
    flex: none;
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
  }
  .empty {
    padding: var(--space-4) var(--space-2);
    color: var(--ui-muted);
    font: 400 14px/20px var(--font-ui);
  }
  .notice,
  .error {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin: 0 0 var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    font: 400 13px/18px var(--font-ui);
  }
  .notice {
    background: var(--paper-shade);
    color: var(--ui-muted);
  }
  .error {
    background: var(--oxblood-soft);
    color: var(--oxblood);
  }
</style>
