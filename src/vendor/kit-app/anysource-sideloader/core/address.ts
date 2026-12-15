// vendored from obsidian-kit@0.155.0, src/apps/anysource-sideloader/core/address.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { RepoRef } from "./forge/types";

/** Die Adresse eines Repositorys ohne alles, was Zugangsdaten tragen könnte (Benutzer, Passwort, Abfrage). `null`, wenn `baseUrl` keine
 *  Adresse ist (von Hand geänderte `data.json`). Für Antworten, die das Plugin verlassen: nie `repoUrl` roh weitergeben. */
export function repositoryUrl(ref: RepoRef): string | null {
  try {
    const url = new URL(ref.baseUrl);
    return `${url.protocol}//${url.host}/${ref.owner}/${ref.repo}`;
  } catch {
    return null;
  }
}
