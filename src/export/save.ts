// Hands an exported file to the user: the save dialog and a Rust write in the app
// (src-tauri/src/export.rs), a download in the browser build.
import { invoke, isTauri } from "@tauri-apps/api/core";

/** false when the user cancelled the dialog. */
export async function savePdfFile(bytes: Uint8Array, name: string): Promise<boolean> {
  if (isTauri()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({ title: "Export PDF", defaultPath: name, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (!path) return false;
    const target = /\.pdf$/i.test(path) ? path : `${path}.pdf`;
    await invoke("export_write", bytes, { headers: { path: encodeURIComponent(target) } });
    return true;
  }
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return true;
}
