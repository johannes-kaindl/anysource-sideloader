// vendored from code-kit@0.153.0, src/ts/pure/forge.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Reading the releases of a code forge (GitHub, Gitea/Forgejo, GitLab, or bare raw files): take a repository address apart, tell the
 *  forge apart, fetch the latest release or those newer than a version, and load the files of a release with their checksum
 *  verdict. All traffic goes through the injected {@link HttpPort}; this module opens no connection and writes nothing.
 *
 *  **Where a token goes:** release and list requests go to the API of the forge; a file request carries the token only when it
 *  points at that forge (GitHub: `https://api.github.com` or `https://github.com`; GitLab: an address below
 *  `baseUrl`, subpath included, also with `%2F` read as `/`; else the same scheme, host and port as `baseUrl`). A release can name any download address, and there the token stays home. The raw manifest request carries none; {@link detectForge} sends it only to a
 *  project address that answered like GitLab. Two limits: a token never goes unencrypted beyond this machine unless the source sets
 *  `allowInsecureHttp`, and a redirect can carry the token away: Obsidian's `requestUrl` hands `Authorization`
 *  on to a redirect target on another host (measured in 1.15.1). Both download ways this module picks can redirect: GitHub
 *  private assets (`api.github.com/…/assets/<id>` to object storage) and Gitea with object storage (`SERVE_DIRECT`). See the
 *  task „Token-Kopf bei Weiterleitung auf fremden Ursprung in requestWithTimeout abfangen“ (obsidian-kit cockpit).
 *
 *  **GitLab** takes the token as `PRIVATE-TOKEN`, not `Authorization` (see {@link TOKEN_HEADERS}: a transport or guard that only
 *  knows `Authorization` misses it). The transport follows redirects, so dropping the token on a redirect to another origin is ITS
 *  job (obsidian-kit: `createSafeRedirectRequest`). For GitLab `owner` is the whole namespace (`group/sub`) and `baseUrl` may carry
 *  the path of an instance below a subpath (`https://host/gitlab`). GitLab has no pre-releases; upcoming releases are skipped.
 *  A release has only its links as assets (the source archives are left out), matched by link name. Not measured: a self-managed
 *  instance, any request with a token.
 *
 *  **What a checksum is worth:** see `checksum-file`. `"mismatch"` means: do not write these bytes. Nothing here enforces it.
 *
 *  Errors are {@link ForgeError}s: `code` names the case, `args` what the text mentions (address and HTTP status, or the file
 *  name). Addresses in them carry no credentials.
 *
 *  Origin: obsidian-kit `apps/anysource-sideloader/core/forge/{types,detect,github,gitea,raw}.ts`, `core/source.ts`,
 *  `core/address.ts` (`repositoryUrl`) and `releasesSince` of `core/plan.ts` (Welle 48); GitLab added in Welle 49. Pure, no I/O, linear. */
import { parseChecksums, verifyChecksum, type ChecksumVerdict } from "./checksum-file";
import { CodedError, type CodedErrorArg } from "./coded-error";
import { isRecord } from "./is-record";
import { mayCarryCredentials } from "./loopback";
import { stringOr, tryParseJson } from "./read-value";
import { redactUrlCredentials } from "./redact";
import { compareVersions, isNewer, normalizeVersion } from "./version-compare";

export type ForgeKind = "github" | "gitea" | "gitlab" | "raw";
export interface RepoRef {
  kind: ForgeKind;
  baseUrl: string;
  /** GitLab: the whole namespace, `group` or `group/sub`. */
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

/** The request headers this module puts a token in. */
export const TOKEN_HEADERS: readonly string[] = ["Authorization", "PRIVATE-TOKEN"];

export type ForgeErrorCode =
  | "not-json"
  | "not-a-release"
  | "not-a-release-list"
  | "github-release-failed"
  | "github-list-failed"
  | "gitea-release-failed"
  | "gitea-list-failed"
  | "gitlab-release-failed"
  | "gitlab-list-failed"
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
  "gitlab-release-failed": ([url, status]) => `Download failed for GitLab release (${url}): HTTP ${status}`,
  "gitlab-list-failed": ([url, status]) => `Download failed for GitLab release list (${url}): HTTP ${status}`,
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

function trimSlashes(text: string): string {
  let end = text.length;
  while (end > 0 && text[end - 1] === "/") end--; // a loop: `/\/+$/` is quadratic on a long run of slashes
  return text.slice(0, end);
}

function splitAddress(input: string): { url: URL; segments: string[] } | null {
  let url: URL;
  try {
    url = new URL(trimSlashes(input.trim()));
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  return { url, segments: url.pathname.split("/").filter((s) => s.length > 0) };
}

/** Owner and repository of an `http(s)` address; deeper paths, `.git`, query and credentials are dropped. */
export function parseRepoUrl(input: string): { baseUrl: string; owner: string; repo: string } | null {
  const address = splitAddress(input);
  if (!address) return null;
  const { url, segments } = address;
  const owner = segments[0];
  const repo = (segments[1] ?? "").replace(/\.git$/, "");
  if (!owner || !repo) return null;
  return { baseUrl: `${url.protocol}//${url.host}`, owner, repo };
}

/** A GitLab project address: every path segment belongs to the project (`group/sub/project`); what follows `/-/`, a `.git`, query
 *  and credentials are dropped. `instanceBase` is the address of an instance below a subpath (`https://host/gitlab`); without it the
 *  instance is the host itself. `null` when the address is not below the instance or names no namespace and project. */
export function parseGitlabUrl(input: string, instanceBase?: string): { baseUrl: string; owner: string; repo: string } | null {
  const address = splitAddress(input);
  if (!address) return null;
  const { url } = address;
  let { segments } = address;
  const page = segments.indexOf("-");
  if (page >= 0) segments = segments.slice(0, page);
  let baseUrl = `${url.protocol}//${url.host}`;
  if (instanceBase !== undefined) {
    const base = splitAddress(instanceBase);
    if (!base || base.url.protocol !== url.protocol || base.url.host !== url.host) return null;
    if (!base.segments.every((s, i) => segments[i] === s)) return null;
    segments = segments.slice(base.segments.length);
    baseUrl = [baseUrl, ...base.segments].join("/");
  }
  const repo = (segments[segments.length - 1] ?? "").replace(/\.git$/, "");
  const owner = segments.slice(0, -1).join("/");
  return owner && repo ? { baseUrl, owner, repo } : null;
}

/** The address of a repository without anything that could carry credentials; `null` when `baseUrl` is no address (a
 *  hand-edited settings file). For answers that leave the app. */
export function repositoryUrl(ref: RepoRef): string | null {
  try {
    const url = new URL(ref.baseUrl);
    const path = ref.kind === "gitlab" ? trimSlashes(url.pathname) : ""; // a GitLab instance may live below a subpath
    return `${url.protocol}//${url.host}${path}/${ref.owner}/${ref.repo}`;
  } catch {
    return null;
  }
}

const gitlabProjectUrl = (baseUrl: string, path: string): string => `${baseUrl}/api/v4/projects/${encodeURIComponent(path)}`;

function apiRepo(ref: RepoRef): string {
  if (ref.kind === "gitlab") return gitlabProjectUrl(ref.baseUrl, `${ref.owner}/${ref.repo}`);
  return ref.kind === "github"
    ? `https://api.github.com/repos/${ref.owner}/${ref.repo}`
    : `${ref.baseUrl}/api/v1/repos/${ref.owner}/${ref.repo}`;
}

/** GitLab: the newest releases by release date; `releases/permalink/latest` would answer with a redirect and may be an upcoming one. */
export function latestReleaseUrl(ref: RepoRef): string {
  return ref.kind === "gitlab" ? `${apiRepo(ref)}/releases?per_page=20` : `${apiRepo(ref)}/releases/latest`;
}

const GITLAB_PAGE_SIZE = 100;
/** Upper bound of the list requests for one GitLab project. */
const GITLAB_MAX_PAGES = 10;

/** Newest first: one page of 100 releases on GitHub, of 50 on Gitea, older ones are not fetched. GitLab: page `page` (from 1) of
 *  100; {@link fetchReleasesSince} reads the following pages. */
export function releasesListUrl(ref: RepoRef, page = 1): string {
  if (ref.kind === "gitlab") return `${apiRepo(ref)}/releases?per_page=${GITLAB_PAGE_SIZE}&page=${page}`;
  return `${apiRepo(ref)}/releases?${ref.kind === "github" ? "per_page=100" : "limit=50"}`;
}

export function issuesUrl(ref: RepoRef): string {
  return `${ref.baseUrl}/${ref.owner}/${ref.repo}${ref.kind === "gitlab" ? "/-" : ""}/issues/new`;
}

/** A file of a repository in the raw form of Gitea/Forgejo or GitLab; `gitRef` is a branch or tag. */
export function rawFileUrl(ref: RepoRef, gitRef: string, file: string): string {
  return `${ref.baseUrl}/${ref.owner}/${ref.repo}${ref.kind === "gitlab" ? "/-" : ""}/raw/${gitRef}/${file}`;
}

/** `url` is where the request goes: a token over unencrypted `http` beyond this machine throws `insecure-http` unless the source allows it. */
export function forgeAuthHeaders(ref: RepoRef, token: string | null, url: string): Record<string, string> {
  if (!token) return {};
  if (!mayCarryCredentials(url, ref.allowInsecureHttp)) throw new ForgeError("insecure-http", redactUrlCredentials(url, { mode: "strip" }));
  if (ref.kind === "gitlab") return { "PRIVATE-TOKEN": token };
  return { Authorization: `${ref.kind === "github" ? "Bearer" : "token"} ${token}` };
}

/** A GitLab release: assets are its links. `url` is the target itself (for a generic package the API address, which takes the
 *  token); `direct_asset_url` is the permanent web address, which redirects there. */
function toGitlabReleaseInfo(rel: unknown): ReleaseInfo | null {
  if (!isRecord(rel) || typeof rel.tag_name !== "string" || rel.tag_name === "" || rel.upcoming_release === true) return null;
  const links = isRecord(rel.assets) && Array.isArray(rel.assets.links) ? (rel.assets.links as unknown[]) : [];
  const assets: AssetRef[] = [];
  for (const link of links) {
    if (!isRecord(link) || typeof link.name !== "string") continue;
    const downloadUrl = typeof link.url === "string" ? link.url : link.direct_asset_url;
    if (typeof downloadUrl === "string") assets.push({ name: link.name, downloadUrl });
  }
  return {
    tagName: rel.tag_name,
    version: normalizeVersion(rel.tag_name),
    notes: typeof rel.description === "string" ? rel.description : "",
    htmlUrl: isRecord(rel._links) && typeof rel._links.self === "string" ? rel._links.self : "",
    assets,
  };
}

function toReleaseInfo(kind: ForgeKind, rel: unknown): ReleaseInfo | null {
  if (kind === "gitlab") return toGitlabReleaseInfo(rel);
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
  return toReleaseList(kind, releaseArray(jsonText));
}

function releaseArray(jsonText: string): unknown[] {
  const data = parseJson(jsonText);
  if (!Array.isArray(data)) throw new ForgeError("not-a-release-list");
  return data as unknown[];
}

function toReleaseList(kind: ForgeKind, data: readonly unknown[]): ReleaseInfo[] {
  const out: ReleaseInfo[] = [];
  for (const item of data) {
    const info = toReleaseInfo(kind, item);
    if (info) out.push(info);
  }
  return out;
}

/** The releases newer than `installed`, newest first. */
export function releasesSince(installed: string, releases: readonly ReleaseInfo[]): ReleaseInfo[] {
  return releases.filter((r) => isNewer(r.version, installed)).sort((a, b) => compareVersions(b.version, a.version));
}

export interface DetectOptions {
  /** Only for the GitLab probe: a private project on a self-managed instance is invisible without it. */
  token?: string | null;
  allowInsecureHttp?: boolean;
}

/** How many leading path segments the GitLab probe tries as the subpath of the instance. */
const GITLAB_MAX_SUBPATH = 3;

function jsonField(text: string, key: string): string | null {
  const body = tryParseJson(text);
  return isRecord(body) ? stringOr(body[key], null) : null;
}

/** What the GitLab project API says to a caller it does not show the project to (Forgejo answers in plain text). */
function isGitlabRefusal(text: string): boolean {
  const message = jsonField(text, "message");
  return message === "404 Project Not Found" || message === "401 Unauthorized";
}

async function detectSelfManagedGitlab(http: HttpPort, url: string, options: DetectOptions): Promise<RepoRef | null> {
  const full = parseGitlabUrl(url);
  if (!full) return null;
  const segments = `${full.owner}/${full.repo}`.split("/");
  for (let k = 0; k <= Math.min(GITLAB_MAX_SUBPATH, segments.length - 2); k++) {
    const baseUrl = [full.baseUrl, ...segments.slice(0, k)].join("/");
    const path = segments.slice(k).join("/");
    const ref: RepoRef = { kind: "gitlab", baseUrl, owner: segments.slice(k, -1).join("/"), repo: full.repo };
    if (options.allowInsecureHttp === true) ref.allowInsecureHttp = true;
    const probeUrl = gitlabProjectUrl(baseUrl, path);
    // Without the token first: below this address may be another application, which must not learn it.
    let probe = await http({ url: probeUrl });
    if (options.token && isGitlabRefusal(probe.text)) probe = await http({ url: probeUrl, headers: forgeAuthHeaders(ref, options.token, probeUrl) });
    if (probe.status !== 200) continue;
    const found = jsonField(probe.text, "path_with_namespace");
    if (found !== null && found.toLowerCase() === path.toLowerCase()) return ref;
  }
  return null;
}

/** `github.com` is GitHub, `gitlab.com` is GitLab; elsewhere an answer to `/api/v1/version` with a `version` means Gitea/Forgejo,
 *  an answer of the GitLab project API for the path means a self-managed GitLab (also below a subpath), the rest is raw. The GitLab
 *  probe costs up to four requests without the token; an address that refuses like GitLab is asked again with it. `null` when the address is no repository. A network failure of a probe throws. */
export async function detectForge(http: HttpPort, url: string, options: DetectOptions = {}): Promise<RepoRef | null> {
  const parsed = parseRepoUrl(url);
  if (!parsed) return null;
  const host = new URL(parsed.baseUrl).host;
  if (host === "github.com") return { kind: "github", ...parsed };
  if (host === "gitlab.com") {
    const project = parseGitlabUrl(url);
    return project ? { kind: "gitlab", ...project } : null;
  }
  const probe = await http({ url: `${parsed.baseUrl}/api/v1/version` });
  if (probe.status === 200) {
    const body = tryParseJson(probe.text); // no JSON: no Gitea API
    if (isRecord(body) && body.version !== undefined) return { kind: "gitea", ...parsed };
  }
  return (await detectSelfManagedGitlab(http, url, options)) ?? { kind: "raw", ...parsed };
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
  if (ref.kind !== "gitlab") return parseRelease(ref.kind, res.text);
  const newest = parseReleaseList(ref.kind, res.text)[0];
  if (!newest) throw requestError("gitlab-release-failed", url, 404); // as the other forges answer without a release
  return newest;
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
  const pages = ref.kind === "gitlab" ? GITLAB_MAX_PAGES : 1;
  const all: ReleaseInfo[] = [];
  for (let page = 1; page <= pages; page++) {
    const url = releasesListUrl(ref, page);
    const res = await http({ url, headers: forgeAuthHeaders(ref, token, url) });
    if (res.status !== 200) throw requestError(`${ref.kind}-list-failed`, url, res.status);
    const data = releaseArray(res.text);
    all.push(...toReleaseList(ref.kind, data));
    if (data.length < GITLAB_PAGE_SIZE) break; // counted before upcoming releases are skipped
  }
  return releasesSince(installed, all);
}

function originOf(url: string): string | null {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

/** The request with the token, or `null` when the address is not below the instance. A link may name any address. The address is
 *  compared and sent in the normalised form, so `..` cannot lead out of the subpath. */
function gitlabAssetRequest(ref: RepoRef, asset: AssetRef, token: string): HttpRequest | null {
  let url: URL;
  let base: URL;
  try {
    url = new URL(asset.downloadUrl);
    base = new URL(ref.baseUrl);
  } catch {
    return null;
  }
  if (url.protocol !== base.protocol || url.host !== base.host || url.username !== "" || url.password !== "") return null;
  // nginx and Caddy resolve `%2F` before routing, so the address has to stay below the instance in that reading too.
  const resolved = new URL(url.origin + url.pathname.replace(/%2f|%5c/gi, "/").replace(/%2e/gi, "."));
  const below = `${trimSlashes(base.pathname)}/`;
  if (!url.pathname.startsWith(below) || !resolved.pathname.startsWith(below)) return null;
  return { url: url.href, headers: forgeAuthHeaders(ref, token, url.href) };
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
  if (ref.kind === "gitlab") return gitlabAssetRequest(ref, asset, token) ?? plain;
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
  /** Loaded files the checksum file of the release has no readable line for. Empty when the release lists no checksum file: with `checksums: "absent"` that
   *  tells "no checksum file" from "the file does not name them". */
  unlisted: string[];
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
  const unlisted: string[] = [];
  let checksums: ChecksumVerdict = "ok";
  const keep = (name: string, data: ArrayBuffer): void => {
    files.push({ name, data });
    if (sums !== null && !sums.has(name)) unlisted.push(name);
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
  return { files, checksums, unlisted };
}
