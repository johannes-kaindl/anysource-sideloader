// vendored from obsidian-kit@0.168.0, src/apps/anysource-sideloader/obsidian/tokens.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Gemeinsamer Host->Token-Lookup fuer flows.ts (RepoRef-Quellen: Installs/Updates) und
// settings-tab.ts (Katalog-URLs, Task I3) — beide Seiten fragen denselben Schluesselbund
// nach demselben Host ab, dieser Helfer verhindert eine zweite, driftende Kopie.
import type { SideloaderSettings } from "../core/settings";
import type { SecretStore } from "../../../code-kit/secrets";

/** Präfix der festen Schlüsselbund-Kennung je Forge-Host (`secretIdForHost`); die Geheimnis-Zeile schreibt dorthin. */
export const HOST_SECRET_PREFIX = "anysource-sideloader";

/** host -> hostSecrets-Eintrag -> Schluesselbund. Kein Eintrag oder kein gespeicherter
 *  Wert heisst: unauthentifiziert anfragen (oeffentliche Repos/Kataloge). */
export function resolveHostToken(settings: SideloaderSettings, secretStore: SecretStore, host: string): string | null {
  const secretId = settings.hostSecrets[host];
  return secretId ? secretStore.get(secretId) : null;
}
