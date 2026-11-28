<script lang="ts" module>
  export type SectionId = "tools" | "paper" | "writing" | "keys" | "appearance" | "calculator" | "notes";
</script>

<script lang="ts">
  // Settings: a two-pane sheet over the blurred notebook. Every change applies (and is
  // saved) as it is made; the pen is a pointer while this is open.
  import type { PresetStore } from "../../pens/store";
  import { ACTIONS } from "../../keys/actions";
  import Icon, { type IconName } from "../kit/Icon.svelte";
  import IconButton from "../kit/IconButton.svelte";
  import Sheet from "../kit/Sheet.svelte";
  import TextField from "../kit/TextField.svelte";
  import { load, save } from "../storage";
  import AppearanceSection from "./AppearanceSection.svelte";
  import CalculatorSection from "./CalculatorSection.svelte";
  import KeysSection from "./KeysSection.svelte";
  import NotesSection from "./NotesSection.svelte";
  import PaperSection from "./PaperSection.svelte";
  import type { SettingsStore } from "./store.svelte";
  import ToolsSection from "./ToolsSection.svelte";
  import WritingSection from "./WritingSection.svelte";

  interface Props {
    settings: SettingsStore;
    pens: PresetStore;
    pensVersion: number;
    notesFolder: string;
    onchangefolder(): void;
    onopenlab(toolId: string): void;
    onclose(): void;
  }
  let { settings, pens, pensVersion, notesFolder, onchangefolder, onopenlab, onclose }: Props = $props();

  const SECTIONS: { id: SectionId; label: string; icon: IconName; intro: string; terms: string[] }[] = [
    { id: "tools", label: "Tools", icon: "pen", intro: "The tools in the case. Ink and width are set from the case; each pen's feel comes from a preset you can tune.", terms: ["pen", "preset", "fountain", "fineliner", "brush", "pencil", "highlighter", "eraser", "lasso", "ink", "width", "pen lab"] },
    { id: "paper", label: "Paper", icon: "page", intro: "How new and open notes look. Paper and rule colours follow the theme unless you pick one.", terms: ["pattern", "ruled", "grid", "dots", "blank", "colour", "lines", "spacing", "margin", "size", "a4", "letter", "infinite", "pdf", "import", "slides"] },
    { id: "writing", label: "Writing", icon: "writing", intro: "The writing strip: how much it magnifies, how tall it is and when it moves along.", terms: ["strip", "zoom", "magnify", "height", "advance", "lift"] },
    { id: "keys", label: "Keys & buttons", icon: "keyboard", intro: "Every action can be bound to two keys. Tablet keys and pen buttons arrive as key presses, so press one to see what it does.", terms: ACTIONS.map((a) => a.label.toLowerCase()).concat(["shortcut", "tablet", "button", "key"]) },
    { id: "appearance", label: "Appearance", icon: "appearance", intro: "Theme, the pen cursor and the size of buttons and panels.", terms: ["theme", "dark", "light", "cursor", "pen", "dot", "crosshair", "size", "scale"] },
    { id: "calculator", label: "Calculator", icon: "calculator", intro: "The handwriting calculator reads what you write with Gemini and works it out on this computer.", terms: ["calculator", "gemini", "api", "key", "maths", "math", "solve"] },
    { id: "notes", label: "Notes", icon: "folder", intro: "Where your notes are kept. Backing up this folder backs up everything.", terms: ["folder", "backup", "location", "files"] },
  ];

  const SECTION_KEY = "vellum.settings.section";
  let section: SectionId = $state((SECTIONS.find((s) => s.id === load(SECTION_KEY))?.id ?? "tools") as SectionId);
  let query = $state("");
  const q = $derived(query.trim().toLowerCase());
  const visible = $derived(q ? SECTIONS.filter((s) => s.label.toLowerCase().includes(q) || s.terms.some((t) => t.includes(q))) : SECTIONS);
  const current = $derived(SECTIONS.find((s) => s.id === section)!);

  function pick(id: SectionId) {
    section = id;
    save(SECTION_KEY, id);
  }
  $effect(() => {
    if (q && visible.length && !visible.some((s) => s.id === section)) pick(visible[0]!.id);
  });
</script>

<Sheet label="Settings" width={920} height={640} {onclose}>
  <div class="settings">
    <nav class="side" aria-label="Settings sections">
      <h1 class="type-title">Settings</h1>
      <TextField bind:value={query} icon="search" placeholder="Search settings" aria-label="Search settings" />
      <ul>
        {#each visible as s (s.id)}
          <li>
            <button
              type="button"
              class:on={section === s.id}
              aria-current={section === s.id ? "page" : undefined}
              data-autofocus={section === s.id ? "" : undefined}
              onclick={() => pick(s.id)}
            >
              <Icon name={s.icon} size={18} />
              {s.label}
            </button>
          </li>
        {:else}
          <li class="none">Nothing matches “{query}”.</li>
        {/each}
      </ul>
      <p class="foot">Vellum {__APP_VERSION__} · Changes save as you go</p>
    </nav>
    <section class="pane" aria-labelledby="settings-title">
      <header>
        <div>
          <h2 id="settings-title">{current.label}</h2>
          <p>{current.intro}</p>
        </div>
        <IconButton icon="close" label="Close settings (Esc)" onclick={onclose} />
      </header>
      <div class="body">
        {#if section === "tools"}
          <ToolsSection {settings} {pens} {pensVersion} {onopenlab} />
        {:else if section === "paper"}
          <PaperSection {settings} />
        {:else if section === "writing"}
          <WritingSection {settings} />
        {:else if section === "keys"}
          <KeysSection {settings} />
        {:else if section === "appearance"}
          <AppearanceSection {settings} />
        {:else if section === "calculator"}
          <CalculatorSection />
        {:else}
          <NotesSection folder={notesFolder} onchange={onchangefolder} />
        {/if}
      </div>
    </section>
  </div>
</Sheet>

<style>
  .settings {
    display: grid;
    grid-template-columns: 232px minmax(0, 1fr);
    height: 100%;
    min-height: 0;
  }
  .side {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-6) var(--space-3) var(--space-5) var(--space-5);
    background: var(--paper-shade);
    border-right: 1px solid var(--line);
  }
  h1 {
    margin: 0 0 var(--space-1) var(--space-1);
    font-size: 28px;
    line-height: 34px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 2px;
  }
  li button {
    appearance: none;
    width: 100%;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    height: 40px;
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--ui-ink);
    font: 400 15px/22px var(--font-ui);
    text-align: left;
  }
  li button :global(.vl-icon) {
    color: var(--ui-muted);
  }
  li button:hover {
    background: var(--desk-raised);
  }
  li button.on {
    background: var(--paper);
    font-weight: 500;
    box-shadow: var(--shadow-pop);
  }
  li button.on :global(.vl-icon) {
    color: var(--ui-ink);
  }
  .none {
    padding: var(--space-2) var(--space-3);
    color: var(--ui-muted);
    font-size: 13px;
  }
  .foot {
    margin: auto 0 0 var(--space-1);
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  .pane {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-5);
    padding: var(--space-6) var(--space-6) var(--space-4) var(--space-6);
  }
  h2 {
    margin: 0;
    font: 500 30px/36px var(--font-serif);
  }
  header p {
    margin: var(--space-2) 0 0;
    max-width: 520px;
    font: 400 14px/20px var(--font-ui);
    color: var(--ui-muted);
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0 var(--space-6) var(--space-6);
  }
</style>
