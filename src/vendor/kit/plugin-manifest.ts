// vendored from obsidian-kit@0.168.0, src/pure/plugin-manifest.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Manifest und Ordnerpfad eines fremden Plugins prüfen, bevor etwas geschrieben wird (Welle 48, D32). Vorlage: anysource-sideloader `core/install.ts`.
// Die ID kommt aus fremdem JSON und wird Ordnername: ohne `isValidPluginId` kein Pfad.
import { isValidPluginId } from "./plugin-id";

export interface PluginManifestData { id: string; name: string; version: string; minAppVersion?: string; /** Nur gesetzt, wenn das Manifest wörtlich `true` sagt. */ isDesktopOnly?: true }

export type PluginFileErrorCode = "manifest-id" | "manifest-fields" | "plugin-id" | "checksum" | "file-name" | "manifest-mismatch" | "write";

/** Eigener Code außerhalb von `PluginFileErrorCode` (ein `toError`-Aufrufer mit vollständiger Code-Tabelle bleibt gültig): Schreiben scheiterte UND das Rückschreiben auch, die vorige Fassung steht NICHT sicher wieder. */
export type PluginPartialErrorCode = "write-partial";

export class PluginFileError extends Error {
  constructor(readonly code: PluginFileErrorCode | PluginPartialErrorCode, readonly detail = "") {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "PluginFileError";
  }
}

/** Baut den Fehler, den ein Aufrufer sehen will (eigene Sprache). */
export type ToPluginError = (code: PluginFileErrorCode, detail: string) => Error;

export const pluginFileError: ToPluginError = (code, detail) => new PluginFileError(code, detail);

/** Liest `manifest.json`. Wirft bei unbrauchbarer ID oder fehlendem Namen/Version (bei kaputtem JSON `manifest-fields`, ebenfalls über `toError`). */
export function parsePluginManifest(jsonText: string, toError: ToPluginError = pluginFileError): PluginManifestData {
  let parsed: unknown;
  try { parsed = JSON.parse(jsonText); } catch { throw toError("manifest-fields", ""); }
  const m = (parsed ?? {}) as { id?: unknown; name?: unknown; version?: unknown; minAppVersion?: unknown; isDesktopOnly?: unknown };
  if (typeof m.id !== "string" || !isValidPluginId(m.id)) throw toError("manifest-id", "");
  if (typeof m.name !== "string" || typeof m.version !== "string") throw toError("manifest-fields", "");
  return { id: m.id, name: m.name, version: m.version, minAppVersion: typeof m.minAppVersion === "string" ? m.minAppVersion : undefined, ...(m.isDesktopOnly === true ? { isDesktopOnly: true } : {}) };
}

/** `<configDir>/plugins/<id>`, nur für eine gültige ID. */
export function pluginFolderPath(configDir: string, id: string, toError: ToPluginError = pluginFileError): string {
  if (!isValidPluginId(id)) throw toError("plugin-id", id);
  return `${configDir}/plugins/${id}`;
}
