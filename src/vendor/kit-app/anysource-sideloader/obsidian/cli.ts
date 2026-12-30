// vendored from obsidian-kit@0.172.0, src/apps/anysource-sideloader/obsidian/cli.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Befehle der App am Obsidian-CLI (Vertrag: code-kit `cli-contract`, Anmeldung: obsidian-kit `cli-actions`). Jede Aktion übersetzt nur:
 *  gefragt und geprüft wird mit denselben Funktionen wie in der Oberfläche (`lookUpLatest`, `planUpdates`, `fetchReleaseNotesFor`,
 *  `inspectUpdate`, `inspectInstall`, `fetchCatalogs`, `readDiskState`). Geschrieben wird nur von `check-updates`, und nur das Prüfergebnis
 *  (`availableVersion`) in den Plugin-Einstellungen, wie „Check for updates“ es tut. Installieren, Aktualisieren, Entfernen, Verfolgen und die
 *  Katalog-Abos bleiben in der Oberfläche. Die Texte sind Englisch und laufen nicht über die Sprachtexte des Plugins.
 *
 *  Zugriffstokens verlassen die App nie: Sie gehen wie in der Oberfläche an die Forge ihres Hosts; was zurückkommt (Fehlertext, Release-Notes,
 *  Versionen), läuft vor der Antwort durch `redactKeys` mit den Werten der beteiligten Hosts, und Adressen stehen ohne Benutzer und Passwort da. */
import { registerCliActions, type CliAction, type CliCall, type CliRegistration } from "../../../kit-obsidian/cli-actions";
import { realClock } from "../../../kit-obsidian/clock";
import { CLI_DEADLINE_MS, CliActionError, cliCount, cliLimit, cliRequiredParam, cliShown, cliStateText, cliTextParam, cliWithDeadline, type CliOutcome, type CliParamSpec } from "../../../code-kit/cli-contract";
import { MemorySecretStore } from "../../../code-kit/secrets";
import { errorMessage } from "../../../code-kit/error-message";
import { redactKeys, redactKeysInValue, redactUrlCredentials } from "../../../code-kit/redact";
import { planUpdates, recordLatest, releaseBaseline } from "../core/plan";
import { filterCatalogEntries, catalogEntryState, entryRepository, type CatalogEntryState } from "../core/catalog-match";
import type { CatalogEntry } from "../core/catalog";
import type { FetchedPlugin } from "../core/source";
import { parseRepoUrl, repositoryUrl, type ReleaseInfo } from "../../../code-kit/forge";
import type { ManagedPlugin, SideloaderSettings } from "../core/settings";
import { compareVersions, isNewer } from "../../../code-kit/version-compare";
import { SideloaderError } from "../strings";
import type { SideloaderController } from "./controller";
import { detectSource, excerpt, fetchCatalogs, fetchReleaseNotesFor, inspectInstall, inspectUpdate, lookUpLatest, type FlowContext } from "./flows";
import { adapterFilePort, readDiskState, type DiskState } from "../../../kit-obsidian/plugin-installer";
import { resolveHostToken } from "./tokens";

/** Längstens so lange wartet eine Aktion, die eine Forge fragt (Frist des Vertrags). */
export { CLI_DEADLINE_MS };

const PLUGINS = cliLimit("plugins", { fallback: 50 });
const RELEASES = cliLimit("releases", { fallback: 10 });
const ENTRIES = cliLimit("entries", { fallback: 50 });
/** Fremder Text aus Katalog oder Manifest steht in einer Zeile, höchstens so lang. */
const TEXT_LIMIT = 200;
/** Je Release höchstens so viele Zeichen Notizen. */
const NOTES_LIMIT = 20_000;
const WAITS = `Waits up to ${CLI_DEADLINE_MS / 1000} s for the forge and then answers with an error.`;
const LIST_HINT = "anysource-sideloader:list names the tracked plugins.";

const ID: CliParamSpec = { name: "id", value: "<plugin-id>", description: "The tracked plugin, by its id." };
const ONLY_ID: CliParamSpec = { ...ID, description: "Only this tracked plugin." };
/** Der Zustand, den der Statusbefehl zeigt: Zahlen, ein Schalter und die IDs mit bekanntem Update. Keine Adressen, kein Schlüsselbund-Inhalt. */
export function sideloaderState(settings: SideloaderSettings): Record<string, unknown> {
  const due = settings.plugins.filter((p) => p.availableVersion !== null);
  return {
    tracked_plugins: settings.plugins.length,
    updates_known: due.length,
    updates_known_ids: due.length === 0 ? "none" : cliStateText(due.map((p) => p.id).join(", ")),
    catalogs: settings.catalogs.length,
    check_on_startup: settings.checkOnStartup,
    hosts_with_keychain_entry: Object.values(settings.hostSecrets).filter((id) => id !== "").length,
  };
}

function tracked(host: SideloaderController, id: string): ManagedPlugin {
  const plugin = host.settings.plugins.find((p) => p.id === id);
  if (!plugin) throw new CliActionError("not-found", `no tracked plugin "${id}"`, LIST_HINT);
  return plugin;
}

/** `id=` als wahlfreier Parameter: fehlt er, gilt jedes verfolgte Plugin. Ein leerer Wert kommt durch die Prüfung des Vertrags und wird hier
 *  abgelehnt, sonst bliebe er still ohne Wirkung. */
function chosen(host: SideloaderController, call: CliCall): ManagedPlugin[] {
  const id = cliTextParam(call.values, "id", { hint: `Leave it out to take every tracked plugin. ${LIST_HINT}` });
  return id === undefined ? [...host.settings.plugins] : [tracked(host, id)];
}

/** Wen ein Aufruf fragt: die Adressen (für die Schwärzung der Tokens ihrer Hosts) und der Name in der Fehlermeldung. */
interface Asked { addresses: readonly string[]; what: string }

const sourcesOf = (plugins: readonly ManagedPlugin[]): Asked => ({
  addresses: plugins.map((p) => p.ref.baseUrl),
  what: plugins.length === 1 ? `the source of "${plugins[0]?.id ?? ""}"` : "the sources",
});

/** Die Tokens der Hosts, die ein Aufruf fragt: nur zum Schwärzen dessen, was zurückkommt. */
function keysFor(ctx: FlowContext, addresses: readonly string[]): string[] {
  const keys: string[] = [];
  for (const address of addresses) {
    try {
      const key = resolveHostToken(ctx.settings, ctx.secretStore, new URL(address).host);
      if (key !== null && key !== "") keys.push(key);
    } catch {
      // keine Adresse: für diesen Eintrag geht auch keine Anfrage mit Token hinaus
    }
  }
  return keys;
}

const cleanError = (error: unknown, keys: readonly string[]): string =>
  redactUrlCredentials(redactKeys(error instanceof SideloaderError ? error.english : errorMessage(error), keys), { mode: "strip" });

const cleanOutcome = (outcome: CliOutcome, keys: readonly string[]): CliOutcome => (keys.length === 0 ? outcome : redactKeysInValue(outcome, keys));

/** Führt eine Abfrage an Forges mit Frist aus. Nach der Frist geht keine weitere Anfrage hinaus (eine laufende lässt sich nicht abbrechen, ihr
 *  Ergebnis verfällt). `work` selbst speichert nie; `check-updates` trägt erst ein, wenn diese Funktion zurückgekehrt ist. */
async function asking(
  host: SideloaderController,
  asked: Asked,
  work: (ctx: FlowContext, keys: readonly string[]) => Promise<CliOutcome>,
): Promise<CliOutcome> {
  const base = host.flowContext();
  let keys: string[] = [];
  try {
    keys = keysFor(base, asked.addresses);
    const raced = await cliWithDeadline((signal) => work({
      ...base,
      http: (request) => (signal.aborted ? Promise.reject(new Error("the deadline of the command has passed")) : base.http(request)),
      saveSettings: () => Promise.reject(new Error("a reading command saves nothing")),
    }, keys), { what: `asking ${asked.what}`, timers: realClock, note: "nothing was written", hint: "Try again later." });
    return cleanOutcome(raced, keys);
  } catch (error) {
    if (error instanceof CliActionError) throw error;
    throw new CliActionError("failed", `could not read ${asked.what}: ${cleanError(error, keys)}`);
  }
}

interface Row {
  id: string;
  recorded_version: string;
  on_disk: DiskState["state"];
  on_disk_version: string | null;
  known_update: string | null;
  repository: string | null;
  forge: string;
  added_from: string;
  keychain_entry_linked: boolean;
}

function rowLine(row: Row): string {
  const disk = row.on_disk === "present" ? `${row.on_disk_version ?? ""}` : row.on_disk === "missing" ? "not on disk" : "manifest unreadable";
  const due = row.known_update === null ? "" : `, update to ${row.known_update} known`;
  return `${row.id}: ${disk} (recorded ${row.recorded_version})${due}, ${row.repository ?? "no valid address"}`;
}

async function list(host: SideloaderController, call: CliCall): Promise<CliOutcome> {
  const limit = PLUGINS.read(call.values);
  const plugins = chosen(host, call);
  const port = adapterFilePort(call.app);
  const rows: Row[] = [];
  const { shown, truncated, more } = cliShown(plugins, limit);
  for (const plugin of shown) {
    const disk = await readDiskState(port, call.app.vault.configDir, plugin.id);
    const repository = repositoryUrl(plugin.ref);
    rows.push({
      id: plugin.id,
      recorded_version: plugin.installedVersion,
      on_disk: disk.state,
      on_disk_version: disk.version,
      known_update: plugin.availableVersion,
      repository,
      forge: plugin.ref.kind,
      added_from: plugin.addedFrom,
      keychain_entry_linked: repository !== null && (host.settings.hostSecrets[new URL(repository).host] ?? "") !== "",
    });
  }
  const due = plugins.filter((p) => p.availableVersion !== null).length;
  const summary = plugins.length === 0
    ? "No plugin is tracked yet."
    : `${cliCount(plugins.length, "tracked plugin")}; ${due} with an update known from the last check.`;
  return {
    summary,
    effect: "none",
    details: [...rows.map(rowLine), ...more],
    data: { total: plugins.length, with_known_update: due, truncated, items: rows },
  };
}

interface Looked {
  latest: Map<string, ReleaseInfo>;
  checked: number;
  updates: { id: string; recorded_version: string; available_version: string }[];
  failed: { id: string; error: string }[];
}

/** Fragt die Quellen und fasst zusammen; antwortet keine, ist es ein Fehler. Liest nur. `outdated` und `check-updates` fragen hier. */
async function lookUp(ctx: FlowContext, plugins: readonly ManagedPlugin[], keys: readonly string[]): Promise<Looked> {
  const { latest, errors } = await lookUpLatest(ctx, plugins);
  const failed = errors.map((e) => ({ id: e.id, error: cleanError(e.error, keys) }));
  if (failed.length === plugins.length) {
    const first = failed[0];
    throw new CliActionError(
      "failed",
      `no source could be asked (${cliCount(failed.length, "plugin")}); first: "${first?.id ?? ""}": ${first?.error ?? ""}`,
      "Check the network and the access tokens in the settings.",
      { data: { checked: 0, failed } },
    );
  }
  const updates = planUpdates([...plugins], latest).map((u) => ({ id: u.id, recorded_version: u.installed, available_version: u.available }));
  return { latest, checked: plugins.length - failed.length, updates, failed };
}

const lookedLines = (looked: Looked): string[] => [
  ...looked.updates.map((u) => `${u.id}: ${u.recorded_version} -> ${u.available_version}`),
  ...looked.failed.map((f) => `${f.id}: not checked, ${f.error}`),
];
const lookedSummary = (looked: Looked): string =>
  `Checked ${cliCount(looked.checked, "plugin")}, newer releases found: ${looked.updates.length}${looked.failed.length === 0 ? "" : `; ${cliCount(looked.failed.length, "plugin")} could not be checked`}.`;

async function outdated(host: SideloaderController, call: CliCall): Promise<CliOutcome> {
  const plugins = chosen(host, call);
  if (plugins.length === 0) {
    return { summary: "No plugin is tracked; there is no source to ask.", effect: "none", data: { checked: 0, updates: [], failed: [] } };
  }
  return asking(host, sourcesOf(plugins), async (ctx, keys) => {
    const looked = await lookUp(ctx, plugins, keys);
    const { checked, updates, failed } = looked;
    return { summary: `${lookedSummary(looked)} Nothing was recorded.`, effect: "none", details: lookedLines(looked), data: { checked, updates, failed } };
  });
}

/** `check-updates`: fragt wie `outdated` und trägt das Ergebnis ein (`recordLatest`, wie der Update-Befehl der App). `dry` rechnet an Kopien.
 *  Eingetragen wird erst nach der Antwort innerhalb der Frist, in die Einträge, die es dann noch gibt. */
async function checkUpdates(host: SideloaderController, call: CliCall, dry: boolean): Promise<CliOutcome> {
  const plugins = chosen(host, call);
  if (plugins.length === 0) {
    return { summary: "No plugin is tracked; there is no source to ask.", effect: "unchanged", data: { checked: 0, updates: [], failed: [], recorded: [] } };
  }
  let latest = new Map<string, ReleaseInfo>();
  const answer = await asking(host, sourcesOf(plugins), async (ctx, keys) => {
    const looked = await lookUp(ctx, plugins, keys);
    latest = looked.latest;
    const { checked, updates, failed } = looked;
    return { summary: lookedSummary(looked), effect: "none", details: lookedLines(looked), data: { checked, updates, failed } };
  });
  const current = host.settings.plugins.filter((p) => latest.has(p.id));
  const recorded = recordLatest(dry ? current.map((p) => ({ ...p })) : current, latest);
  if (!dry && recorded.length > 0) {
    await host.saveSettings();
    host.redrawSettings();
  }
  const note = recorded.length === 0
    ? "Nothing changed in the recorded state."
    : `${dry ? "The run would record" : "Recorded"} a new state for ${cliCount(recorded.length, "plugin")}.`;
  return {
    ...answer,
    summary: `${answer.summary} ${note}`,
    effect: recorded.length === 0 ? "unchanged" : "changed",
    data: { ...answer.data, recorded },
  };
}

async function releaseNotes(host: SideloaderController, call: CliCall): Promise<CliOutcome> {
  const limit = RELEASES.read(call.values);
  const plugin = tracked(host, call.values.id ?? "");
  return asking(host, sourcesOf([plugin]), async (ctx, keys) => {
    const all = await fetchReleaseNotesFor(ctx, plugin.id);
    // Erst schwärzen, dann kürzen: ein an der Schnittkante geteiltes Token fände die Schwärzung sonst nicht.
    const cut = cliShown(all, limit, { older: true });
    const releases = cut.shown.map((r) => {
      const notes = redactKeys(r.notes, keys);
      return notes.length > NOTES_LIMIT ? { version: r.version, notes: notes.slice(0, NOTES_LIMIT), notes_truncated: true } : { version: r.version, notes };
    });
    const since = plugin.releaseTag === undefined
      ? `the recorded version ${plugin.installedVersion}`
      : `the installed release ${plugin.releaseTag} (recorded version ${plugin.installedVersion})`;
    return {
      summary: all.length === 0
        ? `No release of ${plugin.id} is newer than ${since}.`
        : `${cliCount(all.length, "release")} of ${plugin.id} ${all.length === 1 ? "is" : "are"} newer than ${since}.`,
      effect: "none",
      details: [
        ...releases.flatMap((r) => [`== ${r.version} ==`, ...(r.notes.trim() === "" ? ["(no release notes)"] : r.notes.split(/\r?\n/))]),
        ...cut.more,
      ],
      data: { id: plugin.id, recorded_version: plugin.installedVersion, total: cut.total, truncated: cut.truncated, releases },
    };
  });
}

/** Das Prüfsummen-Urteil als Satzteil; eine fehlende Datei und eine fehlende Zeile sind zwei Fälle. */
function checksumText({ checksums, unlisted }: FetchedPlugin): string {
  if (checksums === "ok") return "checksums match";
  if (checksums === "mismatch") return "checksum mismatch";
  return unlisted.length > 0 ? `the checksum file does not list ${unlisted.join(", ")}` : "the release has no checksum file";
}

async function previewUpdate(host: SideloaderController, call: CliCall): Promise<CliOutcome> {
  const plugin = tracked(host, call.values.id ?? "");
  return asking(host, sourcesOf([plugin]), async (ctx, keys) => {
    const { fetched, idChanged, checksumMismatch, replaced } = await inspectUpdate(ctx, plugin);
    const disk = await readDiskState(adapterFilePort(ctx.app), ctx.app.vault.configDir, plugin.id);
    const version = fetched.manifest.version;
    const tag = fetched.release.version;
    const newer = isNewer(tag, releaseBaseline(plugin));
    // Nennen Tag und manifest.json verschiedene Versionen, stehen beide da.
    const named = compareVersions(tag, version) === 0 ? version : `${tag} (its manifest.json says ${version})`;
    const have = plugin.releaseTag === undefined ? plugin.installedVersion : `${plugin.installedVersion} (release ${plugin.releaseTag})`;
    // Dieselbe Reihenfolge wie `applyUpdate`: erst die ID, dann die Prüfsumme.
    const refusal = idChanged ? "id-changed" : checksumMismatch ? "checksum-mismatch" : null;
    const asks = refusal !== null ? [] : [...(replaced ? ["release exchanged under the same version"] : []), "update"];
    const summary = refusal === "id-changed"
      ? `The app would refuse this update of ${plugin.id}: the source now delivers the plugin id "${fetched.manifest.id}".`
      : refusal === "checksum-mismatch"
        ? `The app would refuse this update of ${plugin.id}: the files of release ${version} do not match its checksum file.`
        : replaced
          ? `Warning for ${plugin.id}: release ${version} now delivers a different main.js than the one installed from it.`
          : newer
            ? `${plugin.id}: release ${named} is newer than the recorded ${have}; updating stays in the app.`
            : `${plugin.id}: the latest release ${named} is not newer than the recorded ${have}.`;
    const notes = excerpt(redactKeys(fetched.release.notes, keys));
    const repository = repositoryUrl(plugin.ref);
    return {
      summary,
      effect: "none",
      details: [
        `source: ${repository ?? "no valid address"}`,
        `recorded ${have}, on disk ${disk.version ?? disk.state}, release ${named}; ${checksumText(fetched)}`,
        `files: ${fetched.files.map((f) => f.name).join(", ")}`,
        ...(notes === "" ? [] : [`notes: ${notes}`]),
      ],
      data: {
        id: plugin.id,
        delivered_id: fetched.manifest.id,
        repository,
        recorded_version: plugin.installedVersion,
        on_disk: disk.state,
        on_disk_version: disk.version,
        release_version: version,
        release_tag: tag,
        newer,
        files: fetched.files.map((f) => f.name),
        checksums: fetched.checksums,
        checksums_unlisted: fetched.unlisted,
        release_replaced: replaced,
        would_refuse: refusal,
        app_asks: asks,
        notes_excerpt: notes,
      },
    };
  });
}

/** Fremder Text als eine Zeile: erst geschwärzt, dann gekürzt (ein an der Schnittkante geteiltes Token fände die Schwärzung sonst nicht). */
const oneLine = (text: string, keys: readonly string[]): string => excerpt(redactKeys(text, keys).replace(/\s+/g, " "), TEXT_LIMIT);

async function previewInstall(host: SideloaderController, call: CliCall): Promise<CliOutcome> {
  const url = cliRequiredParam(call.values, "url");
  const parsed = parseRepoUrl(url);
  // Die Eingabe steht nie in einer Antwort: sie kann Benutzer und Passwort tragen.
  const notARepository = (): CliActionError =>
    new CliActionError("usage", 'parameter "url" is no repository address', "Give an http(s) address with owner and repository, such as https://host/owner/repo.");
  if (!parsed) throw notARepository();
  const expected = cliTextParam(call.values, "id", { hint: "Leave it out to accept any plugin id." });
  const insecure = parsed.baseUrl.startsWith("http:");
  const asked: Asked = { addresses: [parsed.baseUrl], what: `${parsed.baseUrl}/${parsed.owner}/${parsed.repo}` };

  return asking(host, asked, async (base, keys) => {
    // Über http fragt die App, bevor sie irgendetwas sendet; hier fragt niemand, also bleibt das Token zu Hause.
    const ctx: FlowContext = insecure ? { ...base, secretStore: new MemorySecretStore() } : base;
    const ref = await detectSource(ctx, url);
    if (!ref) throw notARepository();
    // Bei GitLab zählt jedes Pfad-Segment (Untergruppen): Adresse der erkannten Quelle nennen, nicht die gekürzte Eingabe.
    const repository = repositoryUrl(ref) ?? asked.what;
    asked.what = repository;
    const { fetched, idChanged, checksumMismatch, known, overwrites, replaced, sourceChanged } = await inspectInstall(ctx, ref, expected);
    const disk = await readDiskState(adapterFilePort(ctx.app), ctx.app.vault.configDir, fetched.manifest.id);
    const id = fetched.manifest.id;
    const version = fetched.manifest.version;
    const tag = fetched.release.version;
    // Dieselbe Reihenfolge wie `installFromUrl`: erst die ID, dann die Prüfsumme.
    const refusal = idChanged ? "id-changed" : checksumMismatch ? "checksum-mismatch" : null;
    const asks = refusal !== null ? [] : [
      ...(insecure ? ["unencrypted source"] : []),
      ...(overwrites ? ["overwrite an untracked plugin folder"] : []),
      ...(sourceChanged ? ["take over a tracked plugin from another source"] : []),
      ...(replaced ? ["release exchanged under the same version"] : []),
      "install",
    ];
    const summary = refusal === "id-changed"
      ? `The app would refuse this install: ${repository} delivers the plugin id "${id}", not "${expected ?? ""}".`
      : refusal === "checksum-mismatch"
        ? `The app would refuse this install of ${id}: the files of release ${version} do not match its checksum file.`
        : `${repository} delivers ${id} ${version}; installing stays in the app.`;
    const notes = excerpt(redactKeys(fetched.release.notes, keys));
    return {
      summary,
      effect: "none",
      details: [
        `name: ${oneLine(fetched.manifest.name, keys)}`,
        `release ${tag}, on disk ${disk.version ?? disk.state}, ${known ? "tracked" : "not tracked"}`,
        `files: ${fetched.files.map((f) => f.name).join(", ")}; ${checksumText(fetched)}`,
        ...(asks.length === 0 ? [] : [`the app asks: ${asks.join(", ")}`]),
        ...(notes === "" ? [] : [`notes: ${notes}`]),
      ],
      data: {
        repository,
        forge: ref.kind,
        plugin_id: id,
        plugin_name: oneLine(fetched.manifest.name, keys),
        release_version: version,
        release_tag: tag,
        files: fetched.files.map((f) => f.name),
        checksums: fetched.checksums,
        checksums_unlisted: fetched.unlisted,
        already_tracked: known !== undefined,
        tracked_from: known ? repositoryUrl(known.ref) : null,
        on_disk: disk.state,
        on_disk_version: disk.version,
        release_replaced: replaced,
        would_refuse: refusal,
        app_asks: asks,
        notes_excerpt: notes,
      },
    };
  });
}

/** Ein abonnierter Katalog in einer Antwort: Platz und Host, nie die Adresse (sie kann Zugangsdaten im Pfad oder in der Abfrage tragen). */
function catalogLabel(url: string, index: number): string {
  try {
    return `catalog ${index + 1} (${new URL(url).host})`;
  } catch {
    return `catalog ${index + 1}`;
  }
}

const STATE_NAMES: Record<CatalogEntryState["kind"], string> = { "not-installed": "not-installed", unmanaged: "installed-untracked", managed: "tracked" };

async function catalogRow(ctx: FlowContext, entry: CatalogEntry, keys: readonly string[]) {
  const disk = await readDiskState(adapterFilePort(ctx.app), ctx.app.vault.configDir, entry.id);
  const state = catalogEntryState(entry, disk.version, ctx.settings.plugins);
  return {
    id: entry.id,
    name: oneLine(entry.name, keys),
    description: oneLine(entry.description, keys),
    author: oneLine(entry.author, keys),
    repository: entryRepository(entry, ctx.settings.plugins),
    state: STATE_NAMES[state.kind],
    installed_version: state.kind === "not-installed" ? null : state.installedVersion,
    known_update: state.kind === "managed" ? state.availableVersion : null,
  };
}

async function catalogList(host: SideloaderController, call: CliCall): Promise<CliOutcome> {
  const limit = ENTRIES.read(call.values);
  const catalogs = [...host.settings.catalogs];
  if (catalogs.length === 0) {
    return { summary: "No catalog is subscribed.", effect: "none", data: { total: 0, truncated: false, items: [], failed: [] } };
  }
  return asking(host, { addresses: catalogs, what: "the catalogs" }, async (ctx, keys) => {
    const { entries, errors } = await fetchCatalogs(ctx);
    const failed = errors.map(({ url, error }) => {
      const label = catalogLabel(url, catalogs.indexOf(url));
      // Eine Netzmeldung kann die Adresse nennen: erst den Katalog ersetzen, dann jede Abfrage abschneiden.
      const text = (error instanceof SideloaderError ? error.english : errorMessage(error)).split(url).join(label);
      return { catalog: label, error: redactUrlCredentials(redactKeys(text, keys), { mode: "strip" }).replace(/(\bhttps?:\/\/[^\s?#]*)[?#]\S*/gi, "$1") };
    });
    if (errors.length === catalogs.length) {
      const first = failed[0];
      throw new CliActionError(
        "failed",
        `no catalog could be read; first: ${first?.catalog ?? ""}: ${first?.error ?? ""}`,
        "Check the network and the access tokens in the settings.",
        { data: { failed } },
      );
    }
    const found = filterCatalogEntries(entries, call.values.query ?? "");
    const items: Awaited<ReturnType<typeof catalogRow>>[] = [];
    const cut = cliShown(found, limit);
    for (const entry of cut.shown) items.push(await catalogRow(ctx, entry, keys));
    const missed = failed.length === 0 ? "" : `; ${cliCount(failed.length, "catalog")} could not be read`;
    return {
      summary: `${cliCount(found.length, "catalog entry", "catalog entries")}${missed}.`,
      effect: "none",
      details: [
        ...items.map((i) => `${i.id}: ${i.state}${i.installed_version === null ? "" : ` ${i.installed_version}`}${i.known_update === null ? "" : `, update to ${i.known_update} known`}, ${i.repository ?? "no valid address"} - ${i.description}`),
        ...cut.more,
        ...failed.map((f) => `${f.catalog}: not read, ${f.error}`),
      ],
      data: { total: cut.total, truncated: cut.truncated, items, failed },
    };
  });
}

export function sideloaderCliActions(host: SideloaderController): CliAction[] {
  return [
    {
      name: "list",
      description: "The tracked plugins with the version on disk, the recorded version, an update known from the last check and the source. Local, no request.",
      writes: false,
      params: [ONLY_ID, PLUGINS.param],
      run: (call) => list(host, call),
    },
    {
      name: "outdated",
      description: `Asks the source of every tracked plugin (or of one, id=) for its latest release and names those with a newer one. Records nothing; the app's "Check for updates" does that. ${WAITS}`,
      writes: false,
      params: [ONLY_ID],
      run: (call) => outdated(host, call),
    },
    {
      name: "release-notes",
      description: `The notes of every release newer than the recorded version of one tracked plugin, as its publisher wrote them. ${WAITS}`,
      writes: false,
      params: [{ ...ID, required: true }, RELEASES.param],
      run: (call) => releaseNotes(host, call),
    },
    {
      name: "preview-update",
      description: `What an update of one tracked plugin would bring: release version, checksum verdict, a changed plugin id, a release exchanged under the same version. Loads the release files into memory and writes nothing; updating stays in the app. ${WAITS}`,
      writes: false,
      params: [{ ...ID, required: true }],
      run: (call) => previewUpdate(host, call),
    },
    {
      name: "check-updates",
      description: `Asks the source of every tracked plugin (or of one, id=) for its latest release and records in the plugin's settings which have a newer one, as the app's "Check for updates" does. Installs and updates nothing; a source that does not answer keeps an update found earlier. ${WAITS}`,
      writes: true,
      stateOnly: true,
      dryRun: true,
      params: [ONLY_ID],
      preview: (call) => checkUpdates(host, call, true),
      run: (call) => checkUpdates(host, call, false),
    },
    {
      name: "preview-install",
      description: `What installing from a repository address would bring: plugin id and version, checksum verdict, what the app would ask first. Loads the release files into memory and writes nothing; installing stays in the app. Over plain http no access token is sent. ${WAITS}`,
      writes: false,
      params: [
        { name: "url", value: "<repository-address>", description: "Address of the repository, such as https://host/owner/repo.", required: true },
        { name: "id", value: "<plugin-id>", description: "The plugin id you expect, as a catalog names it." },
      ],
      run: (call) => previewInstall(host, call),
    },
    {
      name: "catalog-list",
      description: `The entries of the subscribed catalogs with what the vault already has of each. Loads the catalogs and writes nothing; installing and tracking stay in the app. ${WAITS}`,
      writes: false,
      params: [{ name: "query", value: "<text>", description: "Only entries whose name, description or tags contain this." }, ENTRIES.param],
      run: (call) => catalogList(host, call),
    },
  ];
}

/** Meldet Statusbefehl und Aktionen an; auf einer App ohne `registerCliHandler` (unter 1.12.2) bleibt es folgenlos. Aufrufort: `onload`. */
export function registerSideloaderCli(host: SideloaderController): CliRegistration {
  return registerCliActions(host.plugin, sideloaderCliActions(host), { state: () => sideloaderState(host.settings) });
}
