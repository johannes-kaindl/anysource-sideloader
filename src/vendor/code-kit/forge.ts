// vendored from code-kit@0.129.2, src/ts/pure/forge.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Reading the releases of a code forge (GitHub, Gitea/Forgejo, or bare raw files): take a repository address apart, tell the
 *  forge apart, fetch the latest release or those newer than a version, and load the files of a release with their checksum
 *  verdict. All traffic goes through the injected {@link HttpPort}; this module opens no connection and writes nothing.
 *
 *  **Where a token goes:** release and list requests go to the API of the forge; a file request carries the token only when it
 *  points at that forge (GitHub: `https://api.github.com` or `https://github.com`; else the same scheme, host and port as
 *  `baseUrl`). A release can name any download address, and there the token stays home. The probe of {@link detectForge} and the
 *  raw manifest request carry none. Two limits: a token never goes unencrypted beyond this machine unless the source sets
 *  `allowInsecureHttp`, and a redirect can carry the token away: Obsidian's `requestUrl` hands `Authorization`
 *  on to a redirect target on another host (measured in 1.15.1). Both download ways this module picks can redirect: GitHub
 *  private assets (`api.github.com/…/assets/<id>` to object storage) and Gitea with object storage (`SERVE_DIRECT`). See the
 *  task „Token-Kopf bei Weiterleitung auf fremden Ursprung in requestWithTimeout abfangen“ (obsidian-kit cockpit).
 *
 *  **What a checksum is worth:** see `checksum-file`. `"mismatch"` means: do not write these bytes. Nothing here enforces it.
 *
 *  Errors are {@link ForgeError}s: `code` names the case, `args` what the text mentions (address and HTTP status, or the file
 *  name). Addresses in them carry no credentials.
 *
 *  Origin: obsidian-kit `apps/anysource-sideloader/core/forge/{types,detect,github,gitea,raw}.ts`, `core/source.ts`,
 *  `core/address.ts` (`repositoryUrl`) and `releasesSince` of `core/plan.ts` (Welle 48). Pure, no I/O, linear. */
import { parseChecksums, verifyChecksum, type ChecksumVerdict } from "./checksum-file";
import { CodedError, type CodedErrorArg } from "./coded-error";
import { isRecord } from "./is-record";
import { mayCarryCredentials } from "./loopback";
import { redactUrlCredentials } from "./redact";
import { compareVersions, isNewer, normalizeVersion } from "./version-compare";

export type ForgeKind = "github" | "gitea" | "raw";
export interface RepoRef {
  kind: ForgeKind;
  baseUrl: string;
  owner: string;
  repo: string;
  /** The user allowed this source to send its token unencrypted (`http` in the home network). Default no. */
  allowInsecureHttp?: boolean;
}
export interface AssetRef { name: string; downloadUrl: string; apiUrl?: string }
export interface ReleaseInfo {
  tagName: string;
  /** `tagName` without a leading `v`. */
  version: string;
  /** The body of the release (Markdown, may be empty). Foreign text: sanitize before rendering. */
  notes: string;
  htmlUrl: string;
  assets: AssetRef[];
}
export interface HttpRequest { url: string; method?: string; headers?: Record<string, string> }
export interface HttpResponse { status: number; text: string; arrayBuffer: ArrayBuffer }
/** A status outside 2xx is an answer; a network failure or a timeout throws. */
export type HttpPort = (req: HttpRequest) => Promise<HttpResponse>;

export type ForgeErrorCode =
  | "not-json"
  | "not-a-release"
  | "not-a-release-list"
  | "github-release-failed"
  | "github-list-failed"
  | "gitea-release-failed"
  | "gitea-list-failed"
  | "manifest-failed"
  | "insecure-http"
  | "asset-missing"
  | "asset-failed";

const MESSAGES: Record<ForgeErrorCode, (args: readonly CodedErrorArg[]) => string> = {
  "not-json": () => "Response is not JSON",
  "not-a-release": () => "Response is not a release (tag_name missing)",
  "not-a-release-list": () => "Response is not a release list",
  "github-release-failed": ([url, status]) => `Download failed for GitHub release (${url}): HTTP ${status}`,
  "github-list-failed": ([url, status]) => `Download failed for GitHub release list (${url}): HTTP ${status}`,
  "gitea-release-failed": ([url, status]) => `Download failed for Gitea release (${url}): HTTP ${status}`,
  "gitea-list-failed": ([url, status]) => `Download failed for Gitea release list (${url}): HTTP ${status}`,
  "manifest-failed": ([url, status]) => `Download failed for the manifest (${url}): HTTP ${status}`,
  "insecure-http": ([url]) => `Refusing to send the token unencrypted to ${url}`,
  "asset-missing": ([name]) => `Required asset missing from the release: ${name}`,
  "asset-failed": ([name, status]) => `Download failed for ${name}: HTTP ${status}`,
};

export class ForgeError extends CodedError<ForgeErrorCode> {
  constructor(code: ForgeErrorCode, ...args: CodedErrorArg[]) {
    super(code, MESSAGES[code](args), args);
    this.name = "ForgeError";
  }
}

const requestError = (code: ForgeErrorCode, url: string, status: number): ForgeError =>
  new ForgeError(code, redactUrlCredentials(url, { mode: "strip" }), status);

/** Owner and repository of an `http(s)` address; deeper paths, `.git`, query and credentials are dropped. */
export function parseRepoUrl(input: string): { baseUrl: string; owner: string; repo: string } | null {
  const text = input.trim();
  let end = text.length;
  while (end > 0 && text[end - 1] === "/") end--; // a loop: `/\/+$/` is quadratic on a long run of slashes
  let url: URL;
  try {
    url = new URL(text.slice(0, end));
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const segments = url.pathname.split("/").filter((s) => s.length > 0);
  const owner = segments[0];
  const repo = (segments[1] ?? "").replace(/\.git$/, "");
  if (!owner || !repo) return null;
  return { baseUrl: `${url.protocol}//${url.host}`, owner, repo };
}

/** The address of a repository without anything that could carry credentials; `null` when `baseUrl` is no address (a
 *  hand-edited settings file). For answers that leave the app. */
export function repositoryUrl(ref: RepoRef): string | null {
  try {
    const url = new URL(ref.baseUrl);
    return `${url.protocol}//${url.host}/${ref.owner}/${ref.repo}`;
  } catch {
    return null;
  }
}

function apiRepo(ref: RepoRef): string {
  return ref.kind === "github"
    ? `https://api.github.com/repos/${ref.owner}/${ref.repo}`
    : `${ref.baseUrl}/api/v1/repos/${ref.owner}/${ref.repo}`;
}

export function latestReleaseUrl(ref: RepoRef): string {
  return `${apiRepo(ref)}/releases/latest`;
}

/** One page, newest first: 100 releases on GitHub, 50 on Gitea. Older ones are not fetched. */
export function releasesListUrl(ref: RepoRef): string {
  return `${apiRepo(ref)}/releases?${ref.kind === "github" ? "per_page=100" : "limit=50"}`;
}

export function issuesUrl(ref: RepoRef): string {
  return `${ref.baseUrl}/${ref.owner}/${ref.repo}/issues/new`;
}

/** A file of a repository in the Gitea/Forgejo raw form; `gitRef` is a branch or tag. */
export function rawFileUrl(ref: RepoRef, gitRef: string, file: string): string {
  return `${ref.baseUrl}/${ref.owner}/${ref.repo}/raw/${gitRef}/${file}`;
}

/** `url` is where the request goes: a token over unencrypted `http` beyond this machine throws `insecure-http` unless the source allows it. */
export function forgeAuthHeaders(ref: RepoRef, token: string | null, url: string): Record<string, string> {
  if (!token) return {};
  if (!mayCarryCredentials(url, ref.allowInsecureHttp)) throw new ForgeError("insecure-http", redactUrlCredentials(url, { mode: "strip" }));
  return { Authorization: `${ref.kind === "github" ? "Bearer" : "token"} ${token}` };
}

function toReleaseInfo(kind: ForgeKind, rel: unknown): ReleaseInfo | null {
  if (!isRecord(rel) || typeof rel.tag_name !== "string" || rel.tag_name === "") return null;
  const assets: AssetRef[] = [];
  for (const a of Array.isArray(rel.assets) ? (rel.assets as unknown[]) : []) {
    if (!isRecord(a) || typeof a.name !== "string" || typeof a.browser_download_url !== "string") continue;
    const asset: AssetRef = { name: a.name, downloadUrl: a.browser_download_url };
    if (kind === "github") {
      if (typeof a.url !== "string") continue;
      asset.apiUrl = a.url;
    }
    assets.push(asset);
  }
  return {
    tagName: rel.tag_name,
    version: normalizeVersion(rel.tag_name),
    notes: typeof rel.body === "string" ? rel.body : "",
    htmlUrl: typeof rel.html_url === "string" ? rel.html_url : "",
    assets,
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ForgeError("not-json");
  }
}

/** The API answer for one release. `kind` decides whether assets need the API address (`github`). */
export function parseRelease(kind: ForgeKind, jsonText: string): ReleaseInfo {
  const info = toReleaseInfo(kind, parseJson(jsonText));
  if (!info) throw new ForgeError("not-a-release");
  return info;
}

/** The API answer for a release list. Entries that are no release are skipped, not the whole list. */
export function parseReleaseList(kind: ForgeKind, jsonText: string): ReleaseInfo[] {
  const data = parseJson(jsonText);
  if (!Array.isArray(data)) throw new ForgeError("not-a-release-list");
  const out: ReleaseInfo[] = [];
  for (const item of data as unknown[]) {
    const info = toReleaseInfo(kind, item);
    if (info) out.push(info);
  }
  return out;
}

/** The releases newer than `installed`, newest first. */
export function releasesSince(installed: string, releases: readonly ReleaseInfo[]): ReleaseInfo[] {
  return releases.filter((r) => isNewer(r.version, installed)).sort((a, b) => compareVersions(b.version, a.version));
}

/** `github.com` is GitHub; elsewhere an answer to `/api/v1/version` with a `version` means Gitea/Forgejo; the rest is raw.
 *  `null` when the address is no repository. A network failure of the probe throws. */
export async function detectForge(http: HttpPort, url: string): Promise<RepoRef | null> {
  const parsed = parseRepoUrl(url);
  if (!parsed) return null;
  if (new URL(parsed.baseUrl).host === "github.com") return { kind: "github", ...parsed };
  const probe = await http({ url: `${parsed.baseUrl}/api/v1/version` });
  if (probe.status === 200) {
    try {
      const body = JSON.parse(probe.text) as unknown;
      if (isRecord(body) && body.version !== undefined) return { kind: "gitea", ...parsed };
    } catch {
      // no JSON: no Gitea API, falls through to raw
    }
  }
  return { kind: "raw", ...parsed };
}

/** What a raw source (no release API) offers: the manifest that carries `version`, and the files of the made-up release. */
export interface RawLayout { rawManifest?: string; rawFiles?: readonly string[] }

/** The default branch cannot be asked without an API, so it is guessed: `main`, then `master`. */
const RAW_BRANCHES = ["main", "master"] as const;

async function latestRawRelease(http: HttpPort, ref: RepoRef, layout: RawLayout): Promise<ReleaseInfo> {
  const manifestName = layout.rawManifest ?? "manifest.json";
  let branch: string = RAW_BRANCHES[0];
  let res = await http({ url: rawFileUrl(ref, branch, manifestName), headers: {} });
  const firstStatus = res.status;
  for (const next of RAW_BRANCHES.slice(1)) {
    if (res.status === 200) break;
    branch = next;
    res = await http({ url: rawFileUrl(ref, branch, manifestName), headers: {} });
  }
  // The first failure is reported: `main` is the expected name, a message about `master` misleads the search.
  if (res.status !== 200) throw requestError("manifest-failed", rawFileUrl(ref, RAW_BRANCHES[0], manifestName), firstStatus);
  const manifest = parseJson(res.text);
  const version = isRecord(manifest) && typeof manifest.version === "string" ? manifest.version : "0.0.0";
  return {
    tagName: version,
    version,
    notes: "",
    htmlUrl: `${ref.baseUrl}/${ref.owner}/${ref.repo}`,
    assets: (layout.rawFiles ?? ["main.js", "manifest.json", "styles.css"]).map((name) => ({
      name,
      downloadUrl: rawFileUrl(ref, branch, name),
    })),
  };
}

export async function fetchLatestRelease(http: HttpPort, ref: RepoRef, token: string | null, layout: RawLayout = {}): Promise<ReleaseInfo> {
  if (ref.kind === "raw") return latestRawRelease(http, ref, layout);
  const url = latestReleaseUrl(ref);
  const res = await http({ url, headers: forgeAuthHeaders(ref, token, url) });
  if (res.status !== 200) throw requestError(`${ref.kind}-release-failed`, url, res.status);
  return parseRelease(ref.kind, res.text);
}

/** All releases newer than `installed`, newest first. A raw source has only the one made-up release. */
export async function fetchReleasesSince(
  http: HttpPort,
  ref: RepoRef,
  installed: string,
  token: string | null,
  layout: RawLayout = {},
): Promise<ReleaseInfo[]> {
  if (ref.kind === "raw") return releasesSince(installed, [await latestRawRelease(http, ref, layout)]);
  const url = releasesListUrl(ref);
  const res = await http({ url, headers: forgeAuthHeaders(ref, token, url) });
  if (res.status !== 200) throw requestError(`${ref.kind}-list-failed`, url, res.status);
  return releasesSince(installed, parseReleaseList(ref.kind, res.text));
}

function originOf(url: string): string | null {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

/** The request for a file of a release (see the module header for where the token goes). Private GitHub files load through the
 *  API address with `Accept: application/octet-stream`. */
export function assetRequest(ref: RepoRef, asset: AssetRef, token: string | null): HttpRequest {
  const plain = { url: asset.downloadUrl, headers: {} };
  if (!token) return plain;
  if (ref.kind === "github") {
    const url = asset.apiUrl ?? asset.downloadUrl;
    const origin = originOf(url);
    if (origin !== "https://api.github.com" && origin !== "https://github.com") return plain;
    return { url, headers: { ...forgeAuthHeaders(ref, token, url), Accept: "application/octet-stream" } };
  }
  const origin = originOf(asset.downloadUrl);
  if (origin === null || origin !== originOf(ref.baseUrl)) return plain;
  return { url: asset.downloadUrl, headers: forgeAuthHeaders(ref, token, asset.downloadUrl) };
}

export interface ReleaseFilesOptions {
  /** Each must be listed and load. */
  required: readonly string[];
  /** Loaded when listed; a 404 skips the file. */
  optional?: readonly string[];
  /** The `sha256sum` file of the release; default `checksums.sha256`. */
  checksumFile?: string;
}

export interface ReleaseFiles {
  files: Array<{ name: string; data: ArrayBuffer }>;
  /** Worst verdict over all loaded `files` (mismatch > absent > ok). */
  checksums: ChecksumVerdict;
}

const VERDICT_RANK: Record<ChecksumVerdict, number> = { ok: 0, absent: 1, mismatch: 2 };

/** Loads the files of a release and checks them. A checksum file that the release lists but that does not load is an error: the
 *  files would otherwise pass as merely unchecked. */
export async function fetchReleaseFiles(
  http: HttpPort,
  ref: RepoRef,
  release: ReleaseInfo,
  token: string | null,
  options: ReleaseFilesOptions,
): Promise<ReleaseFiles> {
  const find = (name: string): AssetRef | undefined => release.assets.find((a) => a.name === name);
  const load = (asset: AssetRef): Promise<HttpResponse> => http(assetRequest(ref, asset, token));

  let sums: Map<string, string> | null = null;
  const sumsName = options.checksumFile ?? "checksums.sha256";
  const sumsAsset = find(sumsName);
  if (sumsAsset) {
    const res = await load(sumsAsset);
    if (res.status !== 200) throw new ForgeError("asset-failed", sumsName, res.status);
    sums = parseChecksums(res.text);
  }

  const files: ReleaseFiles["files"] = [];
  let checksums: ChecksumVerdict = "ok";
  const keep = (name: string, data: ArrayBuffer): void => {
    files.push({ name, data });
    const verdict = verifyChecksum(sums, name, new Uint8Array(data));
    if (VERDICT_RANK[verdict] > VERDICT_RANK[checksums]) checksums = verdict;
  };

  for (const name of options.required) {
    const asset = find(name);
    if (!asset) throw new ForgeError("asset-missing", name);
    const res = await load(asset);
    if (res.status !== 200) throw new ForgeError("asset-failed", name, res.status);
    keep(name, res.arrayBuffer);
  }
  for (const name of options.optional ?? []) {
    const asset = find(name);
    if (!asset) continue;
    const res = await load(asset);
    if (res.status === 200) keep(name, res.arrayBuffer);
    else if (res.status !== 404) throw new ForgeError("asset-failed", name, res.status);
  }
  return { files, checksums };
}
