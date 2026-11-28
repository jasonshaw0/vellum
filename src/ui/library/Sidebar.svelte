<script lang="ts">
  // The notebooks sidebar, on the left of the desk: each course is a notebook (a cloth chip
  // in its colour) that opens to show its notes. Pick a note to open it. Notebooks and notes
  // reorder by their grips (pointer events, so the pen works too), and have menus for
  // renaming, covers, moving and deleting.
  import { tick } from "svelte";
  import { localDateKey } from "../../doc/date";
  import type { LibraryAction } from "../../notes/actions";
  import { CLOTHS, type Cloth, type Course, type PageEntry } from "../../notes/library";
  import Dialog, { type DialogSpec } from "../kit/Dialog.svelte";
  import Icon from "../kit/Icon.svelte";
  import IconButton from "../kit/IconButton.svelte";
  import Menu, { type MenuItem } from "../kit/Menu.svelte";
  import { anchorOf, type Anchor } from "../kit/Popover.svelte";
  import { load, save } from "../storage";

  interface Props {
    courses: Course[];
    openPageId: string;
    notices: string[];
    /** The last action's failure, if any. */
    error: string | null;
    onopen(pageId: string): void;
    onaction(a: LibraryAction): void;
  }
  let { courses, openPageId, notices, error, onopen, onaction }: Props = $props();

  const OPEN_KEY = "vellum.sidebar.open";
  const CLOTH_VAR: Record<Cloth, string> = {
    midnight: "var(--midnight)",
    slate: "var(--slate)",
    oxblood: "var(--ink-oxblood)",
    fir: "var(--ink-fir)",
    vellum: "var(--vellum)",
  };
  const clothOf = (c: Course, i: number): Cloth => c.cloth ?? CLOTHS[i % CLOTHS.length]!;
  const courseOf = (pageId: string) => courses.find((c) => c.pages.some((p) => p.id === pageId));

  // Which notebooks are open: remembered, and always the one holding the open note.
  function readOpen(): Set<string> {
    try {
      const v = JSON.parse(load(OPEN_KEY) ?? "[]");
      return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  }
  let expanded: Set<string> = $state(readOpen());
  $effect(() => {
    const c = courseOf(openPageId);
    if (c && !expanded.has(c.id)) expanded = new Set([...expanded, c.id]);
  });
  function toggle(id: string) {
    const next = new Set(expanded);
    if (!next.delete(id)) next.add(id);
    expanded = next;
    save(OPEN_KEY, JSON.stringify([...next]));
  }

  type Editing = { kind: "newCourse" } | { kind: "newPage"; courseId: string } | { kind: "renameCourse"; id: string } | { kind: "renamePage"; id: string };
  let editing: Editing | null = $state(null);
  let editText = $state("");
  let input: HTMLInputElement | undefined = $state();
  let menu: { anchor: Anchor; items: MenuItem[]; label: string } | null = $state(null);
  let confirm: DialogSpec | null = $state.raw(null);
  let drag: { kind: "course" | "page"; id: string; from: number; over: number } | null = $state(null);

  /** A new notebook opens once it appears. */
  let known: Set<string> | null = null;
  $effect(() => {
    const fresh = known && courses.find((c) => !known!.has(c.id));
    if (fresh) {
      known = null;
      if (!expanded.has(fresh.id)) toggle(fresh.id);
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
    } else if (e.kind === "newPage") onaction({ kind: "createPage", courseId: e.courseId, title: text });
    else if (e.kind === "renameCourse") onaction({ kind: "renameCourse", id: e.id, name: text });
    else onaction({ kind: "renamePage", id: e.id, title: text });
  }

  function onInputKey(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      commitEdit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      editing = null;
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
        { label: "New note", icon: "page-plus", onselect: () => newNote(c) },
        { label: "Import PDF…", icon: "page-in", onselect: () => onaction({ kind: "importPdf", courseId: c.id }) },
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

  function pageMenu(c: Course, p: PageEntry, el: HTMLElement) {
    const others = courses.filter((o) => o.id !== c.id && !o.readonly);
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
          submenu: others.map((o) => ({ label: o.name, icon: "book" as const, onselect: () => onaction({ kind: "movePageTo", id: p.id, courseId: o.id }) })),
        },
        { label: "Delete note…", icon: "trash", danger: true, divider: true, onselect: () => askDeletePage(p) },
      ],
    };
  }

  function newNote(c: Course) {
    if (!expanded.has(c.id)) toggle(c.id);
    void startEdit({ kind: "newPage", courseId: c.id }, "");
  }

  // ---------- drag to reorder ----------
  function dragStart(kind: "course" | "page", id: string, index: number, e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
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

  // The open note in view when the sidebar appears.
  let list: HTMLElement | undefined = $state();
  $effect(() => {
    void openPageId;
    void tick().then(() => list?.querySelector(".note.open")?.scrollIntoView({ block: "nearest" }));
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<nav class="sidebar" aria-label="Notebooks" onpointermove={dragMove} onpointerup={dragEnd} onpointercancel={() => (drag = null)}>
  <header>
    <span class="eyebrow">NOTEBOOKS</span>
    <IconButton icon="book-plus" label="New notebook" tone="bare" size={28} onclick={() => startEdit({ kind: "newCourse" }, "")} />
  </header>

  {#each notices as n, i (i)}<p class="notice"><Icon name="info" size={14} />{n}</p>{/each}
  {#if error}<p class="error" role="alert"><Icon name="alert" size={14} />{error}</p>{/if}

  <div class="list" bind:this={list}>
    {#each courses as c, i (c.id)}
      {@const open = expanded.has(c.id)}
      <section class="course" data-course-index={i} class:over={drag?.kind === "course" && drag.over === i && drag.from !== i}>
        {#if editing?.kind === "renameCourse" && editing.id === c.id}
          <input class="edit" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} aria-label="Notebook name" />
        {:else}
          <div class="row book">
            <span class="grip" title="Drag to reorder" role="presentation" onpointerdown={(e) => dragStart("course", c.id, i, e)}><Icon name="grip" size={14} /></span>
            <button type="button" class="name" aria-expanded={open} onclick={() => toggle(c.id)}>
              <i class="cloth" class:pale={clothOf(c, i) === "vellum"} style:background={CLOTH_VAR[clothOf(c, i)]}></i>
              <span class="label">{c.name}</span>
              <span class="count tabular">{c.pages.length}</span>
              <span class="chev" class:open><Icon name="chevron-right" size={14} /></span>
            </button>
            {#if !c.readonly}
              <span class="acts"><IconButton icon="more" label="Notebook menu" tone="bare" size={26} onclick={(e) => courseMenu(c, e.currentTarget)} /></span>
            {/if}
          </div>
        {/if}

        {#if open}
          <ol>
            {#each c.pages as pg, j (pg.id)}
              <li data-page-index={j} class:over={drag?.kind === "page" && drag.over === j && drag.from !== j && courseOf(drag.id)?.id === c.id}>
                {#if editing?.kind === "renamePage" && editing.id === pg.id}
                  <input class="edit" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} aria-label="Note title" />
                {:else}
                  <div class="row note" class:open={pg.id === openPageId}>
                    {#if !c.readonly}
                      <span class="grip" title="Drag to reorder" role="presentation" onpointerdown={(e) => dragStart("page", pg.id, j, e)}><Icon name="grip" size={14} /></span>
                    {/if}
                    <button type="button" class="name" aria-current={pg.id === openPageId ? "page" : undefined} onclick={() => onopen(pg.id)}>
                      <span class="label">{pg.title}</span>
                      <span class="when">{when(pg.edited)}</span>
                    </button>
                    {#if !c.readonly}
                      <span class="acts"><IconButton icon="more" label="Note menu" tone="bare" size={26} onclick={(e) => pageMenu(c, pg, e.currentTarget)} /></span>
                    {/if}
                  </div>
                {/if}
              </li>
            {:else}
              <li class="empty">No notes yet.</li>
            {/each}
            {#if editing?.kind === "newPage" && editing.courseId === c.id}
              <li><input class="edit" placeholder="Note title" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} aria-label="New note title" /></li>
            {:else if !c.readonly}
              <li>
                <button type="button" class="add" onclick={() => newNote(c)}><Icon name="plus" size={14} />New note</button>
              </li>
            {/if}
          </ol>
        {/if}
      </section>
    {/each}

    {#if editing?.kind === "newCourse"}
      <input class="edit" placeholder="Notebook name" bind:this={input} bind:value={editText} onkeydown={onInputKey} onblur={commitEdit} aria-label="New notebook name" />
    {:else if courses.length === 0}
      <p class="empty">No notebooks yet. Start one for each course or subject.</p>
    {/if}
  </div>
</nav>

{#if menu}
  <Menu items={menu.items} anchor={menu.anchor} label={menu.label} onclose={() => (menu = null)} />
{/if}
{#if confirm}
  <Dialog {...confirm} />
{/if}

<style>
  .sidebar {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    border-right: 1px solid var(--line);
    background: color-mix(in srgb, var(--paper-shade) 55%, var(--desk));
    color: var(--ui-ink);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 10px 6px 20px;
  }
  .eyebrow {
    font: 600 11px/16px var(--font-ui);
    letter-spacing: 0.14em;
    color: var(--ui-muted);
  }
  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 2px 8px 24px;
  }
  .course {
    border-radius: var(--radius-sm);
  }
  .course.over {
    box-shadow: inset 0 2px 0 var(--oxblood);
  }
  .row {
    position: relative;
    display: flex;
    align-items: center;
    border-radius: var(--radius-sm);
  }
  .row:hover {
    background: color-mix(in srgb, var(--ui-ink) 5%, transparent);
  }
  .grip {
    flex: none;
    display: grid;
    place-items: center;
    width: 14px;
    height: 28px;
    margin-left: -2px;
    color: var(--ui-muted);
    cursor: grab;
    touch-action: none;
    opacity: 0;
  }
  .row:hover .grip {
    opacity: 0.7;
  }
  .name {
    appearance: none;
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px 6px;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;
    border-radius: var(--radius-sm);
  }
  .cloth {
    flex: none;
    width: 12px;
    height: 16px;
    border-radius: 2px 3px 3px 2px;
    box-shadow: inset 2px 0 0 rgba(0, 0, 0, 0.18);
  }
  .cloth.pale {
    box-shadow:
      inset 2px 0 0 rgba(0, 0, 0, 0.08),
      inset 0 0 0 1px var(--line-strong);
  }
  .label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .book .label {
    font: 500 15px/20px var(--font-serif);
  }
  .count,
  .when {
    flex: none;
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  .chev {
    flex: none;
    display: grid;
    color: var(--ui-muted);
    transition: transform 0.16s ease;
  }
  .chev.open {
    transform: rotate(90deg);
  }
  .acts {
    flex: none;
    opacity: 0;
  }
  .row:hover .acts,
  .row:focus-within .acts {
    opacity: 1;
  }
  ol {
    list-style: none;
    margin: 0 0 6px;
    padding: 0 0 0 18px;
  }
  li.over {
    box-shadow: inset 0 2px 0 var(--oxblood);
  }
  .note .name {
    padding: 6px 6px 6px 8px;
  }
  .note .label {
    font: 400 13.5px/18px var(--font-ui);
  }
  .note.open {
    background: color-mix(in srgb, var(--oxblood-soft) 70%, transparent);
  }
  .note.open::before {
    content: "";
    position: absolute;
    left: -6px;
    top: 7px;
    bottom: 7px;
    width: 2px;
    border-radius: 2px;
    background: var(--oxblood);
  }
  .note.open .label {
    font-weight: 600;
  }
  .add {
    appearance: none;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 8px 6px 12px;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--ui-muted);
    font: 400 13px/18px var(--font-ui);
    text-align: left;
  }
  .add:hover {
    color: var(--ui-ink);
    background: color-mix(in srgb, var(--ui-ink) 5%, transparent);
  }
  .edit {
    width: 100%;
    height: 32px;
    margin: 2px 0;
    padding: 0 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ui-ink);
    font: 400 13.5px/18px var(--font-ui);
    outline: none;
  }
  .edit:focus {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  .empty {
    padding: 6px 12px;
    color: var(--ui-muted);
    font: 400 13px/18px var(--font-ui);
  }
  .notice,
  .error {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin: 4px 12px 8px;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    font: 400 12px/16px var(--font-ui);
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
