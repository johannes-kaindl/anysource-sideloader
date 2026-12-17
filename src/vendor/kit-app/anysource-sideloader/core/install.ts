// vendored from obsidian-kit@0.159.2, src/apps/anysource-sideloader/core/install.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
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
