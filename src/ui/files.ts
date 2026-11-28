// Asks for files with the system's file picker (a file input works in the app's webview and
// in the browser alike, and needs no extra file access on the Rust side).

/** The chosen files; [] when the picker is cancelled. */
export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.oncancel = () => resolve([]);
    input.click();
  });
}
