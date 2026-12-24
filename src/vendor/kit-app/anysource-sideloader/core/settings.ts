// vendored from obsidian-kit@0.164.3, src/apps/anysource-sideloader/core/settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { RepoRef } from "../../../code-kit/forge";
import { parseInsecureHosts } from "../../../kit/insecure-hosts";
import { isValidPluginId } from "./install";
import { arrayOf, validateSettings } from "../../../code-kit/settings_schema";
import { isRecord } from "../../../code-kit/is-record";

export interface ManagedPlugin {
  id: string;
  repoUrl: string;
  ref: RepoRef;
  installedVersion: string;
  /** Version des installierten Release laut Tag, nur wenn sein `manifest.json` eine andere nennt. Neue Releases werden dann gegen den Tag
   *  verglichen (`releaseBaseline`), sonst meldete die Prüfung dasselbe Release nach jedem Update wieder. */
  releaseTag?: string;
  availableVersion: string | null; // letzter Check-Befund, null = unbekannt/aktuell
  addedFrom: "url" | "catalog";
  /** Was beim letzten Installieren oder Aktualisieren geschrieben wurde: Version und SHA-256 der `main.js`.
   *  Kommt dieselbe Version später mit anderen Bytes wieder, wurde das Release ausgetauscht (Pinning). */
  pin?: ReleasePin;
}

export interface ReleasePin { version: string; mainSha256: string }

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

export function isReleasePin(v: unknown): v is ReleasePin {
  return isRecord(v) && typeof v.version === "string" && typeof v.mainSha256 === "string" && SHA256_HEX_RE.test(v.mainSha256);
}

export interface SideloaderSettings {
  plugins: ManagedPlugin[];
  catalogs: string[];
  hostSecrets: Record<string, string>; // host ("git.jkaindl.de") -> secretId im Schluesselbund
  /** host -> fruehere Kennung (vom Nutzer gewaehlter Eintrag), damit ein weiteres Geraet den Wert nachziehen kann. Kein Geheimnis. */
  hostSecretsBefore: Record<string, string>;
  /** Hosts, deren Konflikt zwischen alter Verknüpfung und eigenem Eintrag schon gemeldet ist; der Hinweis kommt einmal. */
  secretConflictsNotified: string[];
  checkOnStartup: boolean; // Default true
  /** Hosts, an die der Token auch über unverschlüsseltes http gehen darf (Heimnetz); Vorgabe: keiner. */
  insecureHttpHosts: string[];
  /** Salz der Schlüsselbund-Kennungen (`ensureVaultSalt`, beim Laden gefüllt); kein Geheimnis, wandert mit dem Vault. */
  vaultSalt: string;
}

/** Vorabonnierter Katalog des Plugin-Autors — in den Settings jederzeit entfernbar.
 *  Ein leerer Browse-Tab beim ersten Start waere ein Empty-State ohne Ausweg fuer
 *  genau die Nutzer, fuer die dieses Plugin gebaut ist. */
export const DEFAULT_CATALOG_URL =
  "https://git.jkaindl.de/jkaindl/obsidian-catalog/raw/branch/main/catalog.json";

export const DEFAULT_SETTINGS: SideloaderSettings = {
  plugins: [],
  catalogs: [DEFAULT_CATALOG_URL],
  hostSecrets: {},
  hostSecretsBefore: {},
  secretConflictsNotified: [],
  checkOnStartup: true,
  insecureHttpHosts: [],
  vaultSalt: "",
};

function isRepoRef(v: unknown): v is RepoRef {
  if (!isRecord(v)) return false;
  return (
    (v.kind === "github" || v.kind === "gitea" || v.kind === "gitlab" || v.kind === "raw") &&
    typeof v.baseUrl === "string" &&
    typeof v.owner === "string" &&
    typeof v.repo === "string"
  );
}

function isManagedPlugin(v: unknown): v is ManagedPlugin {
  if (!isRecord(v)) return false;
  return (
    typeof v.id === "string" &&
    isValidPluginId(v.id) &&
    typeof v.repoUrl === "string" &&
    isRepoRef(v.ref) &&
    typeof v.installedVersion === "string" &&
    (v.availableVersion === null || typeof v.availableVersion === "string") &&
    (v.addedFrom === "url" || v.addedFrom === "catalog")
  );
}

const stringMap = (value: unknown, fallback: Record<string, string>): Record<string, string> =>
  isRecord(value) ? Object.fromEntries(Object.entries(value).filter((e): e is [string, string] => typeof e[1] === "string")) : fallback;

export function loadSettings(raw: unknown): SideloaderSettings {
  return validateSettings(DEFAULT_SETTINGS, raw, {
    // Ein kaputter Pin oder Release-Tag verwirft nur das Feld, nicht das Plugin: ohne Pin greift die Prüfung "Release ausgetauscht" einfach
    // nicht, ohne Tag wird gegen die Manifest-Version verglichen.
    plugins: (value, fallback) =>
      Array.isArray(value)
        ? value.filter(isManagedPlugin).map(({ pin, releaseTag, ...rest }) => ({
          ...rest,
          ...(isReleasePin(pin) ? { pin } : {}),
          ...(typeof releaseTag === "string" && releaseTag.trim() !== "" ? { releaseTag } : {}),
        }))
        : fallback,
    catalogs: arrayOf<string>((c) => typeof c === "string"),
    hostSecrets: stringMap,
    hostSecretsBefore: stringMap,
    secretConflictsNotified: arrayOf<string>((h) => typeof h === "string"),
    insecureHttpHosts: parseInsecureHosts,
    vaultSalt: (value, fallback) => typeof value === "string" ? value : fallback,
  });
}
