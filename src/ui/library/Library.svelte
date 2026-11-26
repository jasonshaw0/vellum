<script module lang="ts">
  export type LibraryAction =
    | { kind: "createCourse"; name: string }
    | { kind: "renameCourse"; id: string; name: string }
    | { kind: "moveCourse"; id: string; toIndex: number }
    | { kind: "deleteCourse"; id: string }
    | { kind: "createPage"; courseId: string; title: string }
    | { kind: "renamePage"; id: string; title: string }
    | { kind: "movePage"; id: string; toIndex: number }
    | { kind: "movePageTo"; id: string; courseId: string }
    | { kind: "deletePage"; id: string };
</script>

<script lang="ts">
  // Courses on the left, the selected course's pages on the right. Opens over the
  // notebook like Settings; Esc closes it. Rows reorder by dragging their handle.
  import { tick, untrack } from "svelte";
  import { localDateKey } from "../../doc/date";
  import type { Course, PageEntry } from "../../notes/library";
  import Dialog, { type DialogSpec } from "../app/Dialog.svelte";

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

  type Editing = { kind: "newCourse" } | { kind: "newPage" } | { kind: "renameCourse"; id: string } | { kind: "renamePage"; id: string };
  let editing: Editing | null = $state(null);
  let editText = $state("");
  let input: HTMLInputElement | undefined = $state();
  let menu: { kind: "course" | "page"; id: string; x: number; y: number; moving: boolean } | null = $state(null);
  let confirm: DialogSpec | null = $state.raw(null);
  let drag: { kind: "course" | "page"; id: string; from: number; over: number } | null = $state(null);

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
    if (e.kind === "newCourse") onaction({ kind: "createCourse", name: text });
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

  // Esc backs out one level: dialog, menu, name field, then the Library itself.
  function onKey(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    if (confirm) confirm = null;
    else if (menu) menu = null;
    else if (editing) editing = null;
    else onclose();
  }

  function openMenu(kind: "course" | "page", id: string, ev: MouseEvent) {
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    menu = { kind, id, x: Math.min(r.left, window.innerWidth - 220), y: Math.min(r.bottom + 4, window.innerHeight - 260), moving: false };
  }

  function move(kind: "course" | "page", id: string, by: number) {
    menu = null;
    const list = kind === "course" ? courses : (selected?.pages ?? []);
    const i = list.findIndex((x) => x.id === id);
    const to = i + by;
    if (i < 0 || to < 0 || to >= list.length) return;
    onaction(kind === "course" ? { kind: "moveCourse", id, toIndex: to } : { kind: "movePage", id, toIndex: to });
  }

  function askDeleteCourse(c: Course) {
    menu = null;
    const n = c.pages.length;
    confirm = {
      title: `Delete "${c.name}"?`,
      message: n
        ? `This deletes the course and its ${n} page${n === 1 ? "" : "s"}. They are moved to the trash folder inside your notes folder.`
        : "This deletes the empty course.",
      buttons: [
        { label: "Cancel", onclick: () => (confirm = null) },
        { label: "Delete", danger: true, onclick: () => ((confirm = null), onaction({ kind: "deleteCourse", id: c.id })) },
      ],
    };
  }

  function askDeletePage(p: PageEntry) {
    menu = null;
    confirm = {
      title: `Delete "${p.title}"?`,
      message: "The page and its ink are moved to the trash folder inside your notes folder.",
      buttons: [
        { label: "Cancel", onclick: () => (confirm = null) },
        { label: "Delete", danger: true, onclick: () => ((confirm = null), onaction({ kind: "deletePage", id: p.id })) },
      ],
    };
  }

  function moveTo(pageId: string, courseId: string) {
    menu = null;
    onaction({ kind: "movePageTo", id: pageId, courseId });
  }

  // ---------- drag to reorder (pointer events, so the pen works) ----------
  function dragStart(kind: "course" | "page", id: string, index: number, e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { kind, id, from: index, over: index };
  }

  function dragMove(e: PointerEvent) {
    if (!drag) return;
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(`[data-${drag.kind}-index]`);
    const i = row ? Number(row.dataset[`${drag.kind}Index`]) : NaN;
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
    if (localDateKey(d) === today) return "today";
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString(undefined, sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
  }

  const menuCourse = $derived.by(() => {
    const m = menu;
    return m?.kind === "course" ? courses.find((c) => c.id === m.id) : undefined;
  });
  const menuPage = $derived.by(() => {
    const m = menu;
    return m?.kind === "page" ? selected?.pages.find((p) => p.id === m.id) : undefined;
  });
</script>

<svelte:window onkeydown={onKey} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="library" role="dialog" aria-modal="true" aria-label="Library">
    <header>
      <h1>Library</h1>
      <button type="button" class="close" aria-label="Close" title="Close (Esc)" onclick={onclose}>✕</button>
    </header>

    {#if error}<div class="error">{error}</div>{/if}
    {#each notices as n, i (i)}<div class="notice">{n}</div>{/each}

    <div class="columns">
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <section class="courses" onpointermove={dragMove} onpointerup={dragEnd} onpointercancel={() => (drag = null)}>
        <div class="col-head">Courses</div>
        <ul>
          {#each courses as c, i (c.id)}
            <li data-course-index={i} class:on={c.id === selected?.id} class:over={drag?.kind === "course" && drag.over === i && drag.from !== i}>
              <span class="handle" title="Drag to reorder" onpointerdown={(e) => dragStart("course", c.id, i, e)}>⋮⋮</span>
              {#if editing?.kind === "renameCourse" && editing.id === c.id}
                <input type="text" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} />
              {:else}
                <button type="button" class="name" onclick={() => (selectedId = c.id)}>
                  {c.name}
                  {#if c.readonly}<span class="tag">read-only</span>{/if}
                </button>
                <button type="button" class="more" aria-label="Course menu" onclick={(e) => openMenu("course", c.id, e)}>⋯</button>
              {/if}
            </li>
          {/each}
        </ul>
        {#if editing?.kind === "newCourse"}
          <input type="text" class="new" placeholder="Course name" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} />
        {:else}
          <button type="button" class="add" onclick={() => startEdit({ kind: "newCourse" }, "")}>+ Course</button>
        {/if}
      </section>

      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <section class="pages" onpointermove={dragMove} onpointerup={dragEnd} onpointercancel={() => (drag = null)}>
        {#if selected}
          <div class="col-head">
            <span class="course-name">{selected.name}</span>
            {#if !selected.readonly}
              <button type="button" class="add" onclick={() => startEdit({ kind: "newPage" }, today)}>+ Page</button>
            {/if}
          </div>
          {#if editing?.kind === "newPage"}
            <input type="text" class="new" placeholder="Page title" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} />
          {/if}
          <ul>
            {#each selected.pages as p, i (p.id)}
              <li data-page-index={i} class:open={p.id === openPageId} class:over={drag?.kind === "page" && drag.over === i && drag.from !== i}>
                {#if !selected.readonly}
                  <span class="handle" title="Drag to reorder" onpointerdown={(e) => dragStart("page", p.id, i, e)}>⋮⋮</span>
                {/if}
                {#if editing?.kind === "renamePage" && editing.id === p.id}
                  <input type="text" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} />
                {:else}
                  <button type="button" class="name" onclick={() => onopen(p.id)}>
                    {p.title}
                    <span class="when">{when(p.edited)}</span>
                  </button>
                  {#if !selected.readonly}
                    <button type="button" class="more" aria-label="Page menu" onclick={(e) => openMenu("page", p.id, e)}>⋯</button>
                  {/if}
                {/if}
              </li>
            {:else}
              <li class="empty">No pages yet.</li>
            {/each}
          </ul>
        {:else}
          <p class="empty">No courses yet. Add one on the left.</p>
        {/if}
      </section>
    </div>
  </div>

  {#if menu}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="menu-catch" onclick={() => (menu = null)}></div>
    <div class="menu" role="menu" style:left="{menu.x}px" style:top="{menu.y}px">
      {#if menuCourse}
        <button type="button" role="menuitem" onclick={() => startEdit({ kind: "renameCourse", id: menuCourse.id }, menuCourse.name)}>Rename</button>
        <button type="button" role="menuitem" onclick={() => move("course", menuCourse.id, -1)}>Move up</button>
        <button type="button" role="menuitem" onclick={() => move("course", menuCourse.id, 1)}>Move down</button>
        <button type="button" role="menuitem" class="danger" onclick={() => askDeleteCourse(menuCourse)}>Delete…</button>
      {:else if menuPage}
        {#if menu.moving}
          <div class="menu-head">Move to</div>
          {#each courses.filter((c) => c.id !== selected?.id && !c.readonly) as c (c.id)}
            <button type="button" role="menuitem" onclick={() => moveTo(menuPage.id, c.id)}>{c.name}</button>
          {:else}
            <div class="menu-head">No other course</div>
          {/each}
        {:else}
          <button type="button" role="menuitem" onclick={() => startEdit({ kind: "renamePage", id: menuPage.id }, menuPage.title)}>Rename</button>
          <button type="button" role="menuitem" onclick={() => menu && (menu.moving = true)}>Move to course…</button>
          <button type="button" role="menuitem" onclick={() => move("page", menuPage.id, -1)}>Move up</button>
          <button type="button" role="menuitem" onclick={() => move("page", menuPage.id, 1)}>Move down</button>
          <button type="button" role="menuitem" class="danger" onclick={() => askDeletePage(menuPage)}>Delete…</button>
        {/if}
      {/if}
    </div>
  {/if}
</div>

{#if confirm}
  <Dialog {...confirm} />
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.4);
  }
  .library {
    width: min(900px, calc(100vw - 32px));
    height: min(640px, calc(100vh - 32px));
    display: flex;
    flex-direction: column;
    border-radius: 14px;
    background: var(--panel);
    border: 1px solid var(--line);
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.45);
    overflow: hidden;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.8rem 1rem;
    border-bottom: 1px solid var(--line);
  }
  h1 {
    margin: 0;
    font-size: 1.05rem;
  }
  .close {
    border: none;
    background: none;
    font-size: 1rem;
  }
  .error,
  .notice {
    margin: 0.5rem 1rem 0;
    padding: 0.45rem 0.7rem;
    border-radius: 8px;
    font-size: 0.82rem;
  }
  .error {
    background: #d93a30;
    color: #fff;
    font-weight: 600;
  }
  .notice {
    background: var(--hover);
    color: var(--ink);
  }
  .columns {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(180px, 30%) 1fr;
  }
  section {
    min-height: 0;
    overflow-y: auto;
    padding: 0.6rem 0.6rem 1rem;
  }
  .courses {
    border-right: 1px solid var(--line);
  }
  .col-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-height: 2rem;
    padding: 0 0.4rem 0.4rem;
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  .course-name {
    font-size: 0.95rem;
    text-transform: none;
    letter-spacing: 0;
    color: var(--ink);
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    border-radius: 8px;
    border-top: 2px solid transparent;
  }
  li.on,
  li.open {
    background: var(--selected);
  }
  li.over {
    border-top-color: var(--accent);
  }
  li:hover:not(.empty) {
    background: var(--hover);
  }
  li.on:hover,
  li.open:hover {
    background: var(--selected);
  }
  .handle {
    flex: none;
    width: 1.4rem;
    text-align: center;
    color: var(--muted);
    cursor: grab;
    touch-action: none;
    user-select: none;
    font-size: 0.8rem;
    letter-spacing: -0.15em;
  }
  .name {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.6rem;
    border: none;
    background: none;
    text-align: left;
    font-size: 0.9rem;
    padding: 0.55rem 0.4rem;
    overflow-wrap: anywhere;
  }
  .when,
  .tag {
    flex: none;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .more {
    flex: none;
    border: none;
    background: none;
    font-size: 1rem;
    padding: 0.3rem 0.5rem;
    color: var(--muted);
  }
  .add {
    font-size: 0.8rem;
    text-transform: none;
    letter-spacing: 0;
  }
  .courses > .add {
    margin: 0.5rem 0.4rem;
  }
  input {
    flex: 1;
    font-size: 0.9rem !important;
    padding: 0.45rem 0.5rem !important;
  }
  input.new {
    display: block;
    width: calc(100% - 0.8rem);
    margin: 0.4rem;
    box-sizing: border-box;
  }
  .empty {
    color: var(--muted);
    font-size: 0.85rem;
    padding: 0.6rem 0.4rem;
  }
  .menu-catch {
    position: fixed;
    inset: 0;
    z-index: 21;
  }
  .menu {
    position: fixed;
    z-index: 22;
    min-width: 200px;
    display: flex;
    flex-direction: column;
    padding: 0.3rem;
    border-radius: 10px;
    background: var(--panel);
    border: 1px solid var(--line);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
  }
  .menu button {
    border: none;
    background: none;
    text-align: left;
    font-size: 0.85rem;
    padding: 0.5rem 0.7rem;
  }
  .menu button:hover {
    background: var(--hover);
  }
  .menu .danger {
    color: #d93a30;
  }
  .menu-head {
    font-size: 0.72rem;
    color: var(--muted);
    padding: 0.4rem 0.7rem;
  }
</style>
