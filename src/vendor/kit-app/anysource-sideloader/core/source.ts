// vendored from obsidian-kit@0.157.0, src/apps/anysource-sideloader/core/source.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { parseRepoUrl, giteaProbeUrl } from "./forge/detect";
import type { AssetRef, HttpPort, HttpRequest, ReleaseInfo, RepoRef } from "./forge/types";
import * as gh from "./forge/github";
import * as gitea from "./forge/gitea";
import { rawFileUrl, type RawSource } from "./forge/raw";
import { releasesSince } from "./plan";
import {
  parseChecksums,
  installError,
  verifyChecksum,
  type ChecksumVerdict,
  type PluginManifestData,
} from "./install";
import { parsePluginManifest } from "../../../kit/plugin-manifest";
import { appError } from "../strings";

export async function detectForge(http: HttpPort, url: string): Promise<RepoRef | null> {
  const parsed = parseRepoUrl(url);
  if (!parsed) return null;
  const { baseUrl, owner, repo } = parsed;
  if (new URL(baseUrl).host === "github.com") {
    return { kind: "github", baseUrl, owner, repo };
  }
  const probeRes = await http({ url: giteaProbeUrl(baseUrl) });
  if (probeRes.status === 200) {
    try {
      const body = JSON.parse(probeRes.text) as { version?: unknown };
      if (typeof body.version !== "undefined") {
        return { kind: "gitea", baseUrl, owner, repo };
      }
    } catch {
      // kein JSON -> keine Gitea-API, faellt durch zu raw
    }
  }
  return { kind: "raw", baseUrl, owner, repo };
}

export async function fetchLatestRelease(
  http: HttpPort,
  ref: RepoRef,
  token: string | null,
): Promise<ReleaseInfo> {
  if (ref.kind === "github") {
    const releaseUrl = gh.latestReleaseUrl(ref);
    const res = await http({ url: releaseUrl, headers: gh.apiHeaders(token) });
    if (res.status !== 200) {
      throw appError("errors.downloadFailedAt", { key: "errors.what.githubRelease" }, releaseUrl, res.status);
    }
    return gh.parseGithubRelease(res.text);
  }
  if (ref.kind === "gitea") {
    const releaseUrl = gitea.latestReleaseUrl(ref);
    const res = await http({ url: releaseUrl, headers: gitea.authHeaders(token) });
    if (res.status !== 200) {
      throw appError("errors.downloadFailedAt", { key: "errors.what.giteaRelease" }, releaseUrl, res.status);
    }
    return gitea.parseGiteaRelease(res.text);
  }
  // raw: kein Release-Endpunkt — Manifest direkt vom Default-Branch laden und ein
  // synthetisches ReleaseInfo daraus bauen.
  //
  // Der Default-Branch ist nicht abfragbar (dafuer braeuchte es die API, die hier gerade
  // fehlt), also wird geraten — und zwar in beide Richtungen: `main` zuerst, `master` als
  // Rueckfall. Ohne den zweiten Versuch war jedes aeltere Repo unerreichbar, obwohl die
  // Quelle gueltig ist. Gemeldet wird der Fehler des ERSTEN Versuchs: `main` ist der
  // erwartete Name, und eine Meldung ueber `master` schickt die Fehlersuche in die Irre.
  const zweige = ["main", "master"] as const;
  let src: RawSource = { ref, gitRef: zweige[0] };
  let manifestRes = await http({ url: rawFileUrl(src, "manifest.json"), headers: {} });
  const ersterFehler = manifestRes.status;
  for (const zweig of zweige.slice(1)) {
    if (manifestRes.status === 200) break;
    src = { ref, gitRef: zweig };
    manifestRes = await http({ url: rawFileUrl(src, "manifest.json"), headers: {} });
  }
  if (manifestRes.status !== 200) {
    throw appError("errors.downloadFailedAt", "manifest.json", rawFileUrl({ ref, gitRef: zweige[0] }, "manifest.json"), ersterFehler);
  }
  const manifest = JSON.parse(manifestRes.text) as { version?: unknown };
  const version = typeof manifest.version === "string" ? manifest.version : "0.0.0";
  return {
    tagName: version,
    version,
    notes: "",
    htmlUrl: `${ref.baseUrl}/${ref.owner}/${ref.repo}`,
    assets: ["main.js", "manifest.json", "styles.css"].map((f) => ({
      name: f,
      downloadUrl: rawFileUrl(src, f),
    })),
  };
}

/** Alle Releases seit `installedVersion`, neueste zuerst — fuer die Update-Notes-Anzeige
 *  (Quicktask 2026-09-12: vorher zeigte ein Update nur die Notes des zuletzt gefetchten
 *  Release, nicht das ganze Versions-Delta). `raw` hat keinen Release-Endpunkt; dort bleibt
 *  es beim synthetischen Einzel-Release aus `fetchLatestRelease` (Notes ohnehin leer). */
export async function fetchReleasesSince(
  http: HttpPort,
  ref: RepoRef,
  installedVersion: string,
  token: string | null,
): Promise<ReleaseInfo[]> {
  if (ref.kind === "github") {
    const url = gh.releasesListUrl(ref);
    const res = await http({ url, headers: gh.apiHeaders(token) });
    if (res.status !== 200) {
      throw appError("errors.downloadFailedAt", { key: "errors.what.githubReleaseList" }, url, res.status);
    }
    return releasesSince(installedVersion, gh.parseGithubReleaseList(res.text));
  }
  if (ref.kind === "gitea") {
    const url = gitea.releasesListUrl(ref);
    const res = await http({ url, headers: gitea.authHeaders(token) });
    if (res.status !== 200) {
      throw appError("errors.downloadFailedAt", { key: "errors.what.giteaReleaseList" }, url, res.status);
    }
    return releasesSince(installedVersion, gitea.parseGiteaReleaseList(res.text));
  }
  const latest = await fetchLatestRelease(http, ref, token);
  return releasesSince(installedVersion, [latest]);
}

export interface FetchedPlugin {
  manifest: PluginManifestData;
  files: Array<{ name: string; data: ArrayBuffer }>;
  /** Aggregiertes Checksummen-Verdikt ueber alle geladenen `files` (worst-of:
   *  mismatch > absent > ok). "mismatch" heisst: die Bytes in `files` sind NICHT geprueft
   *  vertrauenswuerdig — ein Aufrufer, der sie auf Platte schreibt, MUSS bei "mismatch"
   *  vor jedem Schreibvorgang abbrechen. Diese Funktion selbst schreibt nichts und
   *  erzwingt das nicht; die Durchsetzung ist Aufgabe einer spaeteren Task. */
  checksums: ChecksumVerdict;
  release: ReleaseInfo;
}

/** Task I5: Auth-Header duerfen nur an den Host gehen, den `ref.baseUrl` (also der
 *  Token-Scope aus den Settings) tatsaechlich meint. Bei github ist das bereits durch
 *  `gh.assetRequest` sichergestellt (api.github.com-Paar, Redirect auf S3 bekommt nie den
 *  Header). Bei gitea/raw kann `asset.downloadUrl` aber auf einen VOELLIG anderen Host
 *  zeigen (z.B. ein CDN oder Mirror in den Release-Metadaten) — ein Token wuerde dann an
 *  eine fremde Antwort-Body-URL geschickt, nicht an die Forge, die es ausgestellt hat. */
function buildAssetRequest(ref: RepoRef, asset: AssetRef, token: string | null): HttpRequest {
  if (ref.kind === "github") return gh.assetRequest(asset, token);
  const sameHost = new URL(asset.downloadUrl).host === new URL(ref.baseUrl).host;
  return { url: asset.downloadUrl, headers: sameHost ? gitea.authHeaders(token) : {} };
}

const VERDICT_RANK: Record<ChecksumVerdict, number> = { ok: 0, absent: 1, mismatch: 2 };

function worstVerdict(verdicts: ChecksumVerdict[]): ChecksumVerdict {
  let worst: ChecksumVerdict = "ok";
  for (const v of verdicts) if (VERDICT_RANK[v] > VERDICT_RANK[worst]) worst = v;
  return worst;
}

export async function fetchPluginFiles(
  http: HttpPort,
  ref: RepoRef,
  release: ReleaseInfo,
  token: string | null,
): Promise<FetchedPlugin> {
  const findAsset = (name: string): AssetRef | undefined =>
    release.assets.find((a) => a.name === name);

  let checksums: Map<string, string> | null = null;
  const checksumsAsset = findAsset("checksums.sha256");
  if (checksumsAsset) {
    const res = await http(buildAssetRequest(ref, checksumsAsset, token));
    if (res.status === 200) checksums = parseChecksums(res.text);
  }

  const files: Array<{ name: string; data: ArrayBuffer }> = [];
  const verdicts: ChecksumVerdict[] = [];

  for (const name of ["main.js", "manifest.json"]) {
    const asset = findAsset(name);
    if (!asset) throw appError("errors.requiredAssetMissing", name);
    const res = await http(buildAssetRequest(ref, asset, token));
    if (res.status !== 200) {
      throw appError("errors.downloadFailed", name, res.status);
    }
    const data = new Uint8Array(res.arrayBuffer);
    files.push({ name, data: res.arrayBuffer });
    verdicts.push(verifyChecksum(checksums, name, data));
  }

  const stylesAsset = findAsset("styles.css");
  if (stylesAsset) {
    const res = await http(buildAssetRequest(ref, stylesAsset, token));
    if (res.status === 200) {
      const data = new Uint8Array(res.arrayBuffer);
      files.push({ name: "styles.css", data: res.arrayBuffer });
      verdicts.push(verifyChecksum(checksums, "styles.css", data));
    } else if (res.status !== 404) {
      throw appError("errors.downloadFailed", "styles.css", res.status);
    }
  }

  const manifestFile = files.find((f) => f.name === "manifest.json");
  if (!manifestFile) throw appError("errors.manifestNotLoaded");
  const manifestText = new TextDecoder().decode(manifestFile.data);
  const manifest = parsePluginManifest(manifestText, installError);

  return {
    manifest,
    files,
    checksums: worstVerdict(verdicts),
    release,
  };
}
