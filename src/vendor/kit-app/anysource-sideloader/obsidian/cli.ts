// vendored from obsidian-kit@0.145.0, src/apps/anysource-sideloader/obsidian/cli.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Befehle der App am Obsidian-CLI (Vertrag: code-kit `cli-contract`, Anmeldung: obsidian-kit `cli-actions`). Jede Aktion übersetzt nur:
 *  gefragt und geprüft wird mit denselben Funktionen wie in der Oberfläche (`lookUpLatest`, `planUpdates`, `fetchReleaseNotesFor`,
 *  `inspectUpdate`, `readDiskState`). Alle vier Aktionen lesen: Installieren, Aktualisieren und Entfernen bleiben in der Oberfläche, und auch
 *  das Eintragen eines Prüfergebnisses (`availableVersion`) tut nur die App. Die Texte sind Englisch und laufen nicht über die Sprachtexte
 *  des Plugins.
 *
 *  Zugriffstokens verlassen die App nie: Sie gehen wie in der Oberfläche an die Forge ihres Hosts; was zurückkommt (Fehlertext, Release-Notes,
 *  Versionen), läuft vor der Antwort durch `redactKeys` mit den Werten der beteiligten Hosts, und Adressen stehen ohne Benutzer und Passwort da. */
import { registerCliActions, type CliAction, type CliCall, type CliRegistration } from "../../../kit-obsidian/cli-actions";
import { realClock } from "../../../kit-obsidian/clock";
import { CliActionError, cliNumberParam, cliStateText, type CliOutcome, type CliParamSpec } from "../../../code-kit/cli-contract";
import { errorMessage } from "../../../code-kit/error-message";
import { redactKeys, redactKeysInValue } from "../../../code-kit/redact";
import { withTimeout } from "../../../code-kit/timeout";
import { repositoryUrl, withoutUrlCredentials } from "../core/address";
import { planUpdates, releaseBaseline } from "../core/plan";
import type { ManagedPlugin, SideloaderSettings } from "../core/settings";
import { compareVersions, isNewer } from "../core/version";
import { SideloaderError } from "../strings";
import type { SideloaderController } from "./controller";
import { excerpt, fetchReleaseNotesFor, inspectUpdate, lookUpLatest, type FlowContext } from "./flows";
import { adapterFilePort, readDiskState, type DiskState } from "./installer";
import { resolveHostToken } from "./tokens";

/** Längstens so lange wartet eine Aktion, die eine Forge fragt (Rahmen R7: Dauer am echten Dienst nicht gemessen). */
export const CLI_DEADLINE_MS = 240_000;

const DEFAULT_PLUGINS = 50;
const DEFAULT_RELEASES = 10;
/** Je Release höchstens so viele Zeichen Notizen. */
const NOTES_LIMIT = 20_000;
const WAITS = `Waits up to ${CLI_DEADLINE_MS / 1000} s for the forge and then answers with an error.`;
const LIST_HINT = "anysource-sideloader:list names the tracked plugins.";

const ID: CliParamSpec = { name: "id", value: "<plugin-id>", description: "The tracked plugin, by its id." };
const ONLY_ID: CliParamSpec = { ...ID, description: "Only this tracked plugin." };
const limitParam = (what: string, fallback: number): CliParamSpec => ({ name: "limit", value: "<n>", description: `At most this many ${what} (default ${fallback}).` });

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const limitOf = (call: CliCall, fallback: number): number => cliNumberParam(call.values, "limit", { fallback, min: 1, whole: true });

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
  const id = call.values.id;
  if (id === undefined) return [...host.settings.plugins];
  if (id.trim() === "") throw new CliActionError("usage", 'parameter "id" is empty', `Leave it out to take every tracked plugin. ${LIST_HINT}`);
  return [tracked(host, id)];
}

/** Die Tokens der Hosts, die ein Aufruf fragt: nur zum Schwärzen dessen, was zurückkommt. */
function keysFor(ctx: FlowContext, plugins: readonly ManagedPlugin[]): string[] {
  const keys: string[] = [];
  for (const plugin of plugins) {
    try {
      const key = resolveHostToken(ctx.settings, ctx.secretStore, new URL(plugin.ref.baseUrl).host);
      if (key !== null && key !== "") keys.push(key);
    } catch {
      // keine Adresse: für diesen Eintrag geht auch keine Anfrage mit Token hinaus
    }
  }
  return keys;
}

const cleanError = (error: unknown, keys: readonly string[]): string =>
  withoutUrlCredentials(redactKeys(error instanceof SideloaderError ? error.english : errorMessage(error), keys));

const cleanOutcome = (outcome: CliOutcome, keys: readonly string[]): CliOutcome => (keys.length === 0 ? outcome : redactKeysInValue(outcome, keys));

/** Führt eine lesende Aktion, die Forges fragt, mit Frist aus. Nach der Frist geht keine weitere Anfrage hinaus (eine laufende lässt sich
 *  nicht abbrechen, ihr Ergebnis verfällt); gespeichert wird in keinem Fall. */
async function asking(
  host: SideloaderController,
  plugins: readonly ManagedPlugin[],
  work: (ctx: FlowContext, keys: readonly string[]) => Promise<CliOutcome>,
): Promise<CliOutcome> {
  const base = host.flowContext();
  let expired = false;
  const ctx: FlowContext = {
    ...base,
    http: (request) => (expired ? Promise.reject(new Error("the deadline of the command has passed")) : base.http(request)),
    saveSettings: () => Promise.reject(new Error("a reading command saves nothing")),
  };
  let keys: string[] = [];
  try {
    keys = keysFor(ctx, plugins);
    const raced = await withTimeout(work(ctx, keys), CLI_DEADLINE_MS, realClock);
    if (!raced.timedOut) return cleanOutcome(raced.value, keys);
    expired = true;
    throw new CliActionError("failed", `no complete answer from the forge within ${CLI_DEADLINE_MS / 1000} s; nothing was written`, "Try again later.");
  } catch (error) {
    if (error instanceof CliActionError) throw error;
    const asked = plugins.length === 1 ? `the source of "${plugins[0]?.id ?? ""}"` : "the sources";
    throw new CliActionError("failed", `could not read ${asked}: ${cleanError(error, keys)}`);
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
  const limit = limitOf(call, DEFAULT_PLUGINS);
  const plugins = chosen(host, call);
  const port = adapterFilePort(call.app);
  const rows: Row[] = [];
  for (const plugin of plugins.slice(0, limit)) {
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
    : `${count(plugins.length, "tracked plugin")}; ${due} with an update known from the last check.`;
  return {
    summary,
    effect: "none",
    details: [...rows.map(rowLine), ...(plugins.length > rows.length ? [`${plugins.length - rows.length} more not shown (limit=${limit})`] : [])],
    data: { total: plugins.length, with_known_update: due, truncated: plugins.length > rows.length, items: rows },
  };
}

async function outdated(host: SideloaderController, call: CliCall): Promise<CliOutcome> {
  const plugins = chosen(host, call);
  if (plugins.length === 0) {
    return { summary: "No plugin is tracked; there is no source to ask.", effect: "none", data: { checked: 0, updates: [], failed: [] } };
  }
  return asking(host, plugins, async (ctx, keys) => {
    const { latest, errors } = await lookUpLatest(ctx, plugins);
    const failed = errors.map((e) => ({ id: e.id, error: cleanError(e.error, keys) }));
    const failedLines = failed.map((f) => `${f.id}: not checked, ${f.error}`);
    if (failed.length === plugins.length) {
      const first = failed[0];
      throw new CliActionError(
        "failed",
        `no source could be asked (${count(failed.length, "plugin")}); first: "${first?.id ?? ""}": ${first?.error ?? ""}`,
        "Check the network and the access tokens in the settings.",
        { data: { checked: 0, failed } },
      );
    }
    const updates = planUpdates(plugins, latest).map((u) => ({ id: u.id, recorded_version: u.installed, available_version: u.available }));
    const checked = plugins.length - failed.length;
    const missed = failed.length === 0 ? "" : `; ${count(failed.length, "plugin")} could not be checked`;
    return {
      summary: `Checked ${count(checked, "plugin")}, newer releases found: ${updates.length}${missed}. Nothing was recorded.`,
      effect: "none",
      details: [...updates.map((u) => `${u.id}: ${u.recorded_version} -> ${u.available_version}`), ...failedLines],
      data: { checked, updates, failed },
    };
  });
}

async function releaseNotes(host: SideloaderController, call: CliCall): Promise<CliOutcome> {
  const limit = limitOf(call, DEFAULT_RELEASES);
  const plugin = tracked(host, call.values.id ?? "");
  return asking(host, [plugin], async (ctx, keys) => {
    const all = await fetchReleaseNotesFor(ctx, plugin.id);
    // Erst schwärzen, dann kürzen: ein an der Schnittkante geteiltes Token fände die Schwärzung sonst nicht.
    const releases = all.slice(0, limit).map((r) => {
      const notes = redactKeys(r.notes, keys);
      return notes.length > NOTES_LIMIT ? { version: r.version, notes: notes.slice(0, NOTES_LIMIT), notes_truncated: true } : { version: r.version, notes };
    });
    const since = plugin.releaseTag === undefined
      ? `the recorded version ${plugin.installedVersion}`
      : `the installed release ${plugin.releaseTag} (recorded version ${plugin.installedVersion})`;
    return {
      summary: all.length === 0
        ? `No release of ${plugin.id} is newer than ${since}.`
        : `${count(all.length, "release")} of ${plugin.id} ${all.length === 1 ? "is" : "are"} newer than ${since}.`,
      effect: "none",
      details: [
        ...releases.flatMap((r) => [`== ${r.version} ==`, ...(r.notes.trim() === "" ? ["(no release notes)"] : r.notes.split(/\r?\n/))]),
        ...(all.length > releases.length ? [`${all.length - releases.length} more not shown (limit=${limit})`] : []),
      ],
      data: { id: plugin.id, recorded_version: plugin.installedVersion, total: all.length, truncated: all.length > releases.length, releases },
    };
  });
}

async function previewUpdate(host: SideloaderController, call: CliCall): Promise<CliOutcome> {
  const plugin = tracked(host, call.values.id ?? "");
  return asking(host, [plugin], async (ctx, keys) => {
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
    const checksums = fetched.checksums === "absent" ? "no checksum for at least one file" : fetched.checksums === "ok" ? "checksums match" : "checksum mismatch";
    const notes = excerpt(redactKeys(fetched.release.notes, keys));
    const repository = repositoryUrl(plugin.ref);
    return {
      summary,
      effect: "none",
      details: [
        `source: ${repository ?? "no valid address"}`,
        `recorded ${have}, on disk ${disk.version ?? disk.state}, release ${named}; ${checksums}`,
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
        release_replaced: replaced,
        would_refuse: refusal,
        app_asks: asks,
        notes_excerpt: notes,
      },
    };
  });
}

export function sideloaderCliActions(host: SideloaderController): CliAction[] {
  return [
    {
      name: "list",
      description: "The tracked plugins with the version on disk, the recorded version, an update known from the last check and the source. Local, no request.",
      writes: false,
      params: [ONLY_ID, limitParam("plugins", DEFAULT_PLUGINS)],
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
      params: [{ ...ID, required: true }, limitParam("releases", DEFAULT_RELEASES)],
      run: (call) => releaseNotes(host, call),
    },
    {
      name: "preview-update",
      description: `What an update of one tracked plugin would bring: release version, checksum verdict, a changed plugin id, a release exchanged under the same version. Loads the release files into memory and writes nothing; updating stays in the app. ${WAITS}`,
      writes: false,
      params: [{ ...ID, required: true }],
      run: (call) => previewUpdate(host, call),
    },
  ];
}

/** Meldet Statusbefehl und Aktionen an; auf einer App ohne `registerCliHandler` (unter 1.12.2) bleibt es folgenlos. Aufrufort: `onload`. */
export function registerSideloaderCli(host: SideloaderController): CliRegistration {
  return registerCliActions(host.plugin, sideloaderCliActions(host), { state: () => sideloaderState(host.settings) });
}
