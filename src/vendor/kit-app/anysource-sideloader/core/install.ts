// vendored from obsidian-kit@0.157.0, src/apps/anysource-sideloader/core/install.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { sha256Hex } from "../../../code-kit/sha256";
import type { PluginFileErrorCode } from "../../../kit/plugin-manifest";
import { type SideloaderError, appError } from "../strings";

/** Pfadsicherheit einer Plugin-ID: die Prüfung des Kits (`obsidian-kit` `pure/plugin-id`). Wer IDs vergleicht, nimmt `samePluginId`. */
export { isValidPluginId, samePluginId } from "../../../kit/plugin-id";

export type { PluginManifestData } from "../../../kit/plugin-manifest";

const ERROR_KEYS = {
  "manifest-id": "errors.manifestInvalidId",
  "manifest-fields": "errors.manifestMissingFields",
  "plugin-id": "errors.invalidPluginId",
  checksum: "errors.checksumVerificationFailed",
  "file-name": "errors.unexpectedFileName",
  "manifest-mismatch": "errors.manifestMismatch",
  write: "errors.pluginWriteFailed",
} as const;

/** Die Fehler des Kits in der Sprache der App. */
export function installError(code: PluginFileErrorCode, detail: string): SideloaderError {
  return appError(ERROR_KEYS[code], detail);
}

export function parseChecksums(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line.trim());
    if (m?.[1] && m[2]) map.set(m[2], m[1]);
  }
  return map;
}

export type ChecksumVerdict = "ok" | "mismatch" | "absent";

export function verifyChecksum(checksums: Map<string, string> | null, name: string, data: Uint8Array): ChecksumVerdict {
  const expected = checksums?.get(name);
  if (!expected) return "absent";
  return sha256Hex(data) === expected ? "ok" : "mismatch";
}
