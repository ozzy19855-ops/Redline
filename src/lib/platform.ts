export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

export const desktop = {
  saveBackup: (json: string) => invoke<void>("save_backup", { json }),
  loadBackup: () => invoke<string | null>("load_backup"),
  exportProgress: (json: string, fileName: string) => invoke<string>("export_progress", { json, fileName }),
};

export function downloadFile(contents: string, fileName: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
