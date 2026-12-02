// vendored from obsidian-kit@0.116.0, src/apps/anysource-sideloader/core/install.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { sha256Hex } from "../../../code-kit/sha256";
import { isValidPluginId } from "../../../kit/plugin-id";
import { t } from "../strings";

/** Pfadsicherheit einer Plugin-ID: die Prüfung des Kits (`obsidian-kit` `pure/plugin-id`). Wer IDs vergleicht, nimmt `samePluginId`. */
export { isValidPluginId, samePluginId } from "../../../kit/plugin-id";

export interface PluginManifestData { id: string; name: string; version: string; minAppVersion?: string; }

export function parsePluginManifest(jsonText: string): PluginManifestData {
  const m = JSON.parse(jsonText) as { id?: unknown; name?: unknown; version?: unknown; minAppVersion?: unknown };
  if (typeof m.id !== "string" || !isValidPluginId(m.id)) throw new Error(t("errors.manifestInvalidId"));
  if (typeof m.name !== "string" || typeof m.version !== "string") throw new Error(t("errors.manifestMissingFields"));
  return { id: m.id, name: m.name, version: m.version,
    minAppVersion: typeof m.minAppVersion === "string" ? m.minAppVersion : undefined };
}

export function pluginDir(configDir: string, id: string): string {
  if (!isValidPluginId(id)) throw new Error(t("errors.invalidPluginId", id));
  return `${configDir}/plugins/${id}`;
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
