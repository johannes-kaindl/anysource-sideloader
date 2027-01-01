// vendored from obsidian-kit@0.178.0, src/apps/anysource-sideloader/core/source.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import {
  ForgeError,
  detectForge as kitDetectForge,
  fetchLatestRelease as kitFetchLatestRelease,
  fetchReleaseFiles,
  fetchReleasesSince as kitFetchReleasesSince,
  type DetectOptions,
  type ForgeErrorCode,
  type HttpPort,
  type ReleaseInfo,
  type RepoRef,
} from "../../../code-kit/forge";
import type { ChecksumVerdict } from "../../../code-kit/checksum-file";
import { installError, type PluginManifestData } from "./install";
import { parsePluginManifest } from "../../../kit/plugin-manifest";
import { appError, type SideloaderError } from "../strings";

/** Die Fehler der Forge-Bausteine des Kits (Englisch, mit `code` und `args`) in der Sprache der App. */
function localized(e: unknown): unknown {
  if (!(e instanceof ForgeError)) return e;
  const [a, b] = e.args;
  const at = (what: "githubRelease" | "githubReleaseList" | "gitlabRelease" | "gitlabReleaseList" | "giteaRelease" | "giteaReleaseList"): SideloaderError =>
    appError("errors.downloadFailedAt", { key: `errors.what.${what}` }, String(a), Number(b));
  const byCode: Record<ForgeErrorCode, () => SideloaderError> = {
    "not-json": () => appError("errors.notJson"),
    "not-a-release": () => appError("errors.notARelease"),
    "not-a-release-list": () => appError("errors.notAReleaseList"),
    "github-release-failed": () => at("githubRelease"),
    "github-list-failed": () => at("githubReleaseList"),
    "gitlab-release-failed": () => at("gitlabRelease"),
    "gitlab-list-failed": () => at("gitlabReleaseList"),
    "gitea-release-failed": () => at("giteaRelease"),
    "gitea-list-failed": () => at("giteaReleaseList"),
    "manifest-failed": () => appError("errors.downloadFailedAt", "manifest.json", String(a), Number(b)),
    "insecure-http": () => appError("errors.insecureToken", (() => { try { return new URL(String(a)).host; } catch { return String(a); } })()),
    "asset-missing": () => appError("errors.requiredAssetMissing", String(a)),
    "asset-failed": () => appError("errors.downloadFailed", String(a), Number(b)),
  };
  return byCode[e.code]();
}

/** Ob ein Token über unverschlüsseltes http gehen darf, entscheidet die eine Stelle in `obsidian/http.ts` (Hosts aus den Einstellungen,
 *  Fehlertext der App); der Kit-Baustein bekommt die Freigabe daher immer und fragt nicht ein zweites Mal. */
const open = (ref: RepoRef): RepoRef => ({ ...ref, allowInsecureHttp: true });

async function guarded<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    throw localized(e);
  }
}

/** `token` braucht nur die GitLab-Probe (ein privates Projekt einer eigenen Instanz ist ohne ihn unsichtbar). Die http-Freigabe des Kits
 *  ist hier wie in `open` immer gesetzt und wandert nicht in die gespeicherte Quelle. */
export const detectForge = (http: HttpPort, url: string, token: DetectOptions["token"] = null): Promise<RepoRef | null> =>
  guarded(async () => {
    const ref = await kitDetectForge(http, url, { token, allowInsecureHttp: true });
    if (!ref) return null;
    const { allowInsecureHttp: _allowed, ...source } = ref;
    return source;
  });

export const fetchLatestRelease = (http: HttpPort, ref: RepoRef, token: string | null): Promise<ReleaseInfo> =>
  guarded(() => kitFetchLatestRelease(http, open(ref), token));

/** Alle Releases seit `installedVersion`, neueste zuerst — für die Update-Notes. `raw` hat nur das eine ausgedachte Release. */
export const fetchReleasesSince = (http: HttpPort, ref: RepoRef, installedVersion: string, token: string | null): Promise<ReleaseInfo[]> =>
  guarded(() => kitFetchReleasesSince(http, open(ref), installedVersion, token));

export interface FetchedPlugin {
  manifest: PluginManifestData;
  files: Array<{ name: string; data: ArrayBuffer }>;
  /** Schlechtestes Prüfsummen-Urteil über alle geladenen `files` (mismatch > absent > ok). Bei "mismatch" MUSS der Aufrufer vor jedem
   *  Schreiben abbrechen; diese Funktion schreibt nichts und erzwingt es nicht. */
  checksums: ChecksumVerdict;
  /** Geladene Dateien, die die Prüfsummen-Datei des Release nicht nennt. Leer bei `checksums: "absent"` heißt: das Release hat keine Prüfsummen-Datei. */
  unlisted: string[];
  release: ReleaseInfo;
}

export async function fetchPluginFiles(http: HttpPort, ref: RepoRef, release: ReleaseInfo, token: string | null): Promise<FetchedPlugin> {
  const { files, checksums, unlisted } = await guarded(() =>
    fetchReleaseFiles(http, open(ref), release, token, { required: ["main.js", "manifest.json"], optional: ["styles.css"] }),
  );
  const manifestFile = files.find((f) => f.name === "manifest.json");
  if (!manifestFile) throw appError("errors.manifestNotLoaded");
  const manifest = parsePluginManifest(new TextDecoder().decode(manifestFile.data), installError);
  return { manifest, files, checksums, unlisted, release };
}
