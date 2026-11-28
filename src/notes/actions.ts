// Changes to the library asked for by the Library screen or a note's menu; App carries them out.
import type { Cloth } from "./library";

export type LibraryAction =
  | { kind: "createCourse"; name: string }
  | { kind: "renameCourse"; id: string; name: string }
  | { kind: "moveCourse"; id: string; toIndex: number }
  | { kind: "deleteCourse"; id: string }
  | { kind: "setCloth"; id: string; cloth: Cloth }
  | { kind: "createPage"; courseId: string; title: string }
  | { kind: "renamePage"; id: string; title: string }
  | { kind: "duplicatePage"; id: string }
  | { kind: "movePage"; id: string; toIndex: number }
  | { kind: "movePageTo"; id: string; courseId: string }
  | { kind: "deletePage"; id: string }
  | { kind: "importPdf"; courseId: string };

/** From a note's "…" menu: some need a question first (rename, delete), which App asks. */
export type NoteMenuAction =
  | { kind: "rename" }
  | { kind: "duplicate" }
  | { kind: "moveTo"; courseId: string }
  | { kind: "reveal" }
  | { kind: "exportPdf" }
  | { kind: "delete" };
