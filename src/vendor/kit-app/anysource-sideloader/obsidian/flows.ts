// vendored from obsidian-kit@0.172.0, src/apps/anysource-sideloader/obsidian/flows.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Anwendungsfaelle (Task-13-Brief): View und Commands rufen ausschliesslich diese
// Funktionen auf. Kein View-/Panel-DOM-Code hier — nur Confirm-Dialoge (Kit) und Notice
// duerfen UI anfassen, alles andere ist reine Ablauflogik ueber core/*.
import { apiVersion, Notice, Platform, type App } from "obsidian";
import { confirmAction } from "../../../kit-obsidian/confirm";
import { promptText } from "../../../kit-obsidian/prompt-text";
import { detectForge, fetchLatestRelease, fetchPluginFiles, fetchReleasesSince, type FetchedPlugin } from "../core/source";
import { installError, samePluginId } from "../core/install";
import { pluginFolderPath } from "../../../kit/plugin-manifest";
import { forgeAuthHeaders, parseRepoUrl, type HttpPort, type ReleaseInfo, type RepoRef } from "../../../code-kit/forge";
import type { ManagedPlugin, ReleasePin, SideloaderSettings } from "../core/settings";
import { fasseFehlerZusammen, planUpdates, recordLatest, releaseBaseline, releaseReplaced, type UpdateCheckResult } from "../core/plan";
import { parseCatalog, type CatalogEntry } from "../core/catalog";
import { sameSource } from "../../../kit/same-source";
import { compareVersions } from "../../../code-kit/version-compare";
import { sha256Hex } from "../../../code-kit/sha256";
import { errorMessage } from "../../../code-kit/error-message";
import { appError, SideloaderError, t } from "../strings";
import type { SecretStore } from "../../../code-kit/secrets";
import { resolveHostToken } from "./tokens";
import { adapterFilePort, disableAndForgetPlugin, enableInstalledPlugin, reloadManifests, reloadPluginIfEnabled, removePlugin, writePluginFiles } from "../../../kit-obsidian/plugin-installer";
import { capText } from "../../../code-kit/text-clip";

/** Ein Sideloader darf sich selbst aktualisieren und entfernen, beides bestaetigt der Nutzer vorher. */
const SELF: readonly string[] = [];

/** Zeigt einen Fehler eines Ablaufs als Notice. Die Aufrufer starten die Abläufe mit `void` aus einem Klick; ohne diesen
 *  Fang blieb ein HTTP-Fehler beim Installieren oder Aktualisieren unsichtbar (Funktions-Inventur 2026-10-07). */
export function reportFlowError(e: unknown): void {
  new Notice(t("notices.actionFailed", errorMessage(e)));
}

/** Alles, was ein Use-Case braucht — vom Host (`controller.ts`) gebaut
 *  und durchgereicht. `settings` ist dieselbe Objektreferenz wie `plugin.settings`: die
 *  Flows mutieren sie in-place und rufen `saveSettings()` selbst auf, damit ein Aufrufer
 *  nie vergisst zu persistieren. */
export interface FlowContext {
  app: App;
  http: HttpPort;
  settings: SideloaderSettings;
  saveSettings(): Promise<void>;
  secretStore: SecretStore;
}

/** host -> hostSecrets-Eintrag -> Schluesselbund. Kein Eintrag oder kein gespeicherter
 *  Wert heisst: unauthentifiziert anfragen (oeffentliche Repos/Kataloge). */
function resolveToken(ctx: FlowContext, ref: RepoRef): string | null {
  return resolveHostToken(ctx.settings, ctx.secretStore, new URL(ref.baseUrl).host);
}

/** Die Quelle zu einer Adresse, mit dem Token des Hosts für die GitLab-Probe. Installieren, Übernehmen und `preview-install` rufen hier. */
export function detectSource(ctx: Pick<FlowContext, "http" | "settings" | "secretStore">, url: string): Promise<RepoRef | null> {
  const host = URL.canParse(url) ? new URL(url).host : "";
  return detectForge(ctx.http, url, resolveHostToken(ctx.settings, ctx.secretStore, host));
}

export function excerpt(notes: string, maxLen = 240): string {
  return capText(notes.trim(), maxLen);
}

/** Pin der gerade geladenen Dateien: Version und SHA-256 der `main.js`. */
function pinOf(fetched: FetchedPlugin): ReleasePin | undefined {
  const main = fetched.files.find((f) => f.name === "main.js");
  return main ? { version: fetched.manifest.version, mainSha256: sha256Hex(new Uint8Array(main.data)) } : undefined;
}

/** Der Tag des geladenen Release, wenn sein `manifest.json` eine andere Version nennt (sonst `undefined`, siehe `ManagedPlugin.releaseTag`). */
function differingTag(fetched: FetchedPlugin): string | undefined {
  return compareVersions(fetched.release.version, fetched.manifest.version) === 0 ? undefined : fetched.release.version;
}

/** Ein Release, das unter derselben Version andere `main.js`-Bytes liefert als beim letzten Installieren (`releaseReplaced`), verlangt eine
 *  eigene Bestätigung. */
async function confirmReleaseUnchanged(ctx: FlowContext, known: ManagedPlugin | undefined, fetched: FetchedPlugin, confirmLabel: string): Promise<boolean> {
  if (!releaseReplaced(known, pinOf(fetched))) return true;
  return confirmAction(ctx.app, {
    title: t("confirm.releaseChangedTitle", fetched.manifest.id, fetched.manifest.version),
    message: [t("confirm.releaseChangedMessage")],
    confirmLabel,
    cancelLabel: t("confirm.cancel"),
    warning: true,
  });
}

function upsertManagedPlugin(settings: SideloaderSettings, plugin: ManagedPlugin): void {
  const i = settings.plugins.findIndex((p) => samePluginId(p.id, plugin.id));
  if (i >= 0) settings.plugins[i] = plugin;
  else settings.plugins.push(plugin);
}

function sourceLine(ref: RepoRef): string {
  return t("confirm.sourceLine", sourceUrl(ref));
}

/** Warum das Plugin hier vielleicht nicht lädt, laut seinem Manifest. Nur ein Hinweis: installieren darf man trotzdem, etwa vor dem eigenen Obsidian-Update. */
function compatibilityLines(manifest: FetchedPlugin["manifest"]): string[] {
  const lines: string[] = [];
  const min = manifest.minAppVersion ?? "";
  // Fremder Text: nur eine echte Versionsnummer wird verglichen und genannt.
  if (/^\d+(\.\d+){0,3}$/.test(min) && compareVersions(min, apiVersion) > 0) lines.push(t("confirm.needsNewerApp", min, apiVersion));
  if (manifest.isDesktopOnly === true && !Platform.isDesktopApp) lines.push(t("confirm.desktopOnly"));
  return lines;
}

async function confirmChecksumAwareInstall(
  ctx: FlowContext,
  opts: { title: string; confirmLabel: string; ref: RepoRef; fetched: FetchedPlugin },
): Promise<boolean> {
  const { manifest, release, checksums, unlisted } = opts.fetched;
  const message = [sourceLine(opts.ref), t("confirm.idLine", manifest.id), t("confirm.versionLine", manifest.version)];
  const notes = excerpt(release.notes);
  if (notes) message.push(notes);
  message.push(...compatibilityLines(manifest));
  if (checksums === "absent") message.push(unlisted.length > 0 ? t("confirm.checksumUnlisted", unlisted.join(", ")) : t("confirm.checksumAbsent"));
  return confirmAction(ctx.app, {
    title: opts.title,
    message,
    confirmLabel: opts.confirmLabel,
    cancelLabel: t("confirm.cancel"),
    warning: false,
  });
}

const sourceUrl = (ref: RepoRef): string => `${ref.baseUrl}/${ref.owner}/${ref.repo}`;

/** Kommt die `id` eines verwalteten Plugins jetzt aus einer anderen Quelle, übernähme sie still alle künftigen Updates: eigene Warnung. */
async function confirmSourceChange(ctx: FlowContext, known: ManagedPlugin | undefined, ref: RepoRef, confirmLabel: string): Promise<boolean> {
  if (!known || sameSource(known.ref, ref)) return true;
  return confirmAction(ctx.app, {
    title: t("confirm.sourceChangeTitle", known.id),
    message: [t("confirm.sourceChangeMessage", known.id, sourceUrl(known.ref), sourceUrl(ref))],
    confirmLabel,
    cancelLabel: t("confirm.cancel"),
    warning: true,
  });
}

/** Das Rückschreiben scheiterte: die vorige Fassung steht nicht sicher wieder. */
const partialWrite = (detail: string): Error => appError("errors.pluginWritePartial", detail);

/** Fragt die Repository-Adresse für „Install plugin from URL“ ab (Kit-Baustein `promptText`; ersetzt das eigene `InstallUrlModal`).
 *  Eine Adresse, aus der `parseRepoUrl` nichts macht (kein http(s), weniger als Besitzer und Repo), meldet der Dialog selbst und
 *  bleibt offen; früher schloss das Modal und `installFromUrl` zeigte die Meldung als Notice. `null` ist Abbruch. */
export function askInstallUrl(app: App): Promise<string | null> {
  return promptText(app, {
    title: t("installUrl.title"),
    message: t("installUrl.fieldDesc"),
    placeholder: t("installUrl.placeholder"),
    okLabel: t("confirm.install"),
    cancelLabel: t("confirm.cancel"),
    validate: (value) => (parseRepoUrl(value) ? null : t("notices.invalidSource")),
  });
}

/** Was eine Installation aus diesem Repository brächte, geladen in den Speicher und geprüft, ohne zu fragen oder zu schreiben. */
export interface InstallInspection {
  fetched: FetchedPlugin;
  /** Die Quelle liefert eine andere als die erwartete Manifest-ID: die Installation wird abgelehnt. */
  idChanged: boolean;
  /** Prüfsummen-Datei vorhanden und abweichend: die Installation wird abgelehnt. */
  checksumMismatch: boolean;
  /** Der verwaltete Eintrag derselben ID, falls es ihn gibt. */
  known: ManagedPlugin | undefined;
  /** Der Plugin-Ordner ist belegt, aber keinem verwalteten Plugin zugeordnet: die Oberfläche fragt vor dem Überschreiben. */
  overwrites: boolean;
  /** Gleiche Version, andere `main.js` als beim letzten Installieren: die Oberfläche fragt eigens nach. */
  replaced: boolean;
  /** Die ID gehört zu einem verwalteten Plugin mit anderer Quelle: die Oberfläche warnt eigens. */
  sourceChanged: boolean;
}

/** Die Befunde vor jeder Installation. `installFromUrl` und die CLI-Vorschau `preview-install` rufen beide hier. */
export async function inspectInstall(ctx: FlowContext, ref: RepoRef, expectedId?: string): Promise<InstallInspection> {
  const token = resolveToken(ctx, ref);
  const release = await fetchLatestRelease(ctx.http, ref, token);
  const fetched = await fetchPluginFiles(ctx.http, ref, release, token);
  const known = ctx.settings.plugins.find((p) => samePluginId(p.id, fetched.manifest.id));
  const dirExists = await adapterFilePort(ctx.app).exists(pluginFolderPath(ctx.app.vault.configDir, fetched.manifest.id, installError));
  return {
    fetched,
    // Der Id-Wechsel-Guard vergleicht genau: ein Release, das die ID auch nur in der Schreibweise ändert, ist ein anderes Plugin für Obsidian
    // (Manifest-ID), auch wenn das Dateisystem denselben Ordner meint. Nur "bekannt / schon installiert" faltet (samePluginId).
    idChanged: !!expectedId && fetched.manifest.id !== expectedId,
    checksumMismatch: fetched.checksums === "mismatch",
    known,
    overwrites: dirExists && !known,
    replaced: releaseReplaced(known, pinOf(fetched)),
    sourceChanged: !!known && !sameSource(known.ref, ref),
  };
}

export interface CatalogLoad {
  entries: CatalogEntry[];
  errors: Array<{ url: string; error: unknown }>;
}

/** Kopf für einen Katalog: wie bei einer Forge `Authorization: token …`. Ob der Token über http gehen darf, entscheidet `obsidian/http.ts`. */
function catalogHeaders(url: string, token: string | null): Record<string, string> {
  const u = new URL(url);
  return forgeAuthHeaders({ kind: "gitea", baseUrl: `${u.protocol}//${u.host}`, owner: "", repo: "", allowInsecureHttp: true }, token, url);
}

/** Lädt die abonnierten Kataloge, der Reihe nach; das Token des Katalog-Hosts geht mit (ein privater Katalog liegt auf derselben Forge wie die
 *  Plugins). Ein toter Katalog wird gesammelt, nicht abgebrochen. Einstellungs-Tab und CLI-Aktion `catalog-list` rufen beide hier. */
export async function fetchCatalogs(ctx: Pick<FlowContext, "http" | "settings" | "secretStore">): Promise<CatalogLoad> {
  const entries: CatalogEntry[] = [];
  const errors: CatalogLoad["errors"] = [];
  for (const url of ctx.settings.catalogs) {
    try {
      const token = resolveHostToken(ctx.settings, ctx.secretStore, new URL(url).host);
      const res = await ctx.http({ url, headers: catalogHeaders(url, token) });
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      entries.push(...parseCatalog(res.text).plugins);
    } catch (error) {
      errors.push({ url, error });
    }
  }
  return { entries, errors };
}

/** installFromUrl: detectForge -> (http(s) egal welcher Art: Zusatz-Confirm, Task I4) ->
 *  fetchLatestRelease -> fetchPluginFiles -> optionaler id-Abgleich gegen einen Katalog-
 *  Eintrag (`expectedId`, Task M18) -> Checksum-Verdikt ("mismatch" bricht VOR jedem
 *  Schreiben ab, "absent" bekommt eine Zusatzzeile im Confirm) -> Overwrite-Guard (Task
 *  C2: ein bereits belegter, aber NICHT verwalteter Plugin-Ordner verlangt ein zweites,
 *  destruktiv markiertes Confirm, das die id nennt) -> confirmAction Install -> Schreiben
 *  -> ManagedPlugin upsert + saveSettings -> confirmAction "jetzt aktivieren?".
 *  `expectedId` kommt von einem Katalog-Card-Klick, der die id schon kennt — weicht die
 *  tatsaechlich gelieferte id ab, bricht der Flow VOR jedem Schreiben mit einer Notice ab
 *  (derselbe idChanged-Text wie beim Update-Pfad). */
export async function installFromUrl(ctx: FlowContext, url: string, expectedId?: string): Promise<void> {
  const ref = await detectSource(ctx, url);
  if (!ref) {
    new Notice(t("notices.invalidSource"));
    return;
  }

  if (new URL(ref.baseUrl).protocol === "http:") {
    const proceed = await confirmAction(ctx.app, {
      message: [t("confirm.httpSource")],
      confirmLabel: t("confirm.install"),
      cancelLabel: t("confirm.cancel"),
      warning: false,
    });
    if (!proceed) return;
  }

  const { fetched, idChanged, checksumMismatch, overwrites } = await inspectInstall(ctx, ref, expectedId);

  if (idChanged) {
    new Notice(t("confirm.idChanged", expectedId ?? "", fetched.manifest.id));
    return;
  }

  if (checksumMismatch) {
    new Notice(t("notices.checksumMismatch"));
    return;
  }

  if (overwrites) {
    // Ein Plugin-Ordner mit dieser id existiert bereits, ist aber keinem ManagedPlugin
    // zugeordnet — er gehoert also entweder einem manuell installierten Plugin oder einem
    // frueheren Sideload, das nicht (mehr) in settings.plugins steht. Ein normales Install
    // wuerde ihn stillschweigend ueberschreiben (Task C2); das verlangt ein eigenes,
    // destruktiv markiertes Confirm, das die id nennt.
    const proceedOverwrite = await confirmAction(ctx.app, {
      title: t("confirm.overwriteTitle", fetched.manifest.id),
      message: [t("confirm.overwriteWarning", fetched.manifest.id)],
      confirmLabel: t("confirm.install"),
      cancelLabel: t("confirm.cancel"),
      warning: true,
    });
    if (!proceedOverwrite) return;
  }

  // Der Eintrag kann während jedes Dialogs per Sync kommen oder wechseln: erst hier suchen, nicht vor den Dialogen.
  const lookUp = (): ManagedPlugin | undefined => ctx.settings.plugins.find((p) => samePluginId(p.id, fetched.manifest.id));
  const confirmKnown = async (known: ManagedPlugin | undefined): Promise<boolean> =>
    (await confirmSourceChange(ctx, known, ref, t("confirm.install"))) && (await confirmReleaseUnchanged(ctx, known, fetched, t("confirm.install")));
  const checked = lookUp();
  if (!(await confirmKnown(checked))) return;

  const confirmed = await confirmChecksumAwareInstall(ctx, {
    title: t("confirm.installTitle", fetched.manifest.name),
    confirmLabel: t("confirm.install"),
    ref,
    fetched,
  });
  if (!confirmed) return;

  // Noch einmal, falls sich Quelle oder Pin seit der Prüfung geändert haben.
  for (let seen = checked, late = lookUp(); late && !(seen && sameSource(seen.ref, late.ref) && seen.pin?.mainSha256 === late.pin?.mainSha256); late = lookUp()) {
    if (!(await confirmKnown(late))) return;
    seen = late;
  }

  await writePluginFiles(adapterFilePort(ctx.app), ctx.app.vault.configDir, fetched, installError, partialWrite);

  const tag = differingTag(fetched);
  upsertManagedPlugin(ctx.settings, {
    id: fetched.manifest.id,
    repoUrl: url,
    ref,
    installedVersion: fetched.manifest.version,
    ...(tag === undefined ? {} : { releaseTag: tag }),
    availableVersion: null,
    addedFrom: "url",
    ...(pinOf(fetched) ? { pin: pinOf(fetched) } : {}),
  });
  await ctx.saveSettings();

  new Notice(t("notices.installed", fetched.manifest.name, fetched.manifest.version));

  const enableNow = await confirmAction(ctx.app, {
    message: t("confirm.enableNow"),
    confirmLabel: t("confirm.enable"),
    cancelLabel: t("confirm.later"),
    warning: false,
  });
  if (enableNow) await enableInstalledPlugin(ctx.app, fetched.manifest.id, SELF);
}

export interface CheckAllUpdatesResult {
  results: UpdateCheckResult[];
  errors: Array<{ id: string; message: string; tokenWithheld?: boolean }>;
}

export interface LatestReleases {
  latest: Map<string, ReleaseInfo>;
  errors: Array<{ id: string; error: unknown }>;
}

/** Fragt je Plugin das neueste Release seiner Quelle ab, der Reihe nach (Ratenbegrenzung). Liest nur: weder Einstellungen noch Vault werden
 *  berührt. Ein fehlgeschlagener Fetch wird gesammelt, nicht abgebrochen (eine tote Quelle darf die anderen nicht blockieren). Der
 *  Update-Befehl (`checkAllUpdates`) und die CLI-Aktion `outdated` rufen beide hier. */
export async function lookUpLatest(ctx: FlowContext, plugins: readonly ManagedPlugin[]): Promise<LatestReleases> {
  const latest = new Map<string, ReleaseInfo>();
  const errors: LatestReleases["errors"] = [];

  for (const plugin of plugins) {
    try {
      const token = resolveToken(ctx, plugin.ref);
      const release = await fetchLatestRelease(ctx.http, plugin.ref, token);
      latest.set(plugin.id, release);
    } catch (error) {
      errors.push({ id: plugin.id, error });
    }
  }
  return { latest, errors };
}

/** checkAllUpdates: `lookUpLatest` ueber alle ManagedPlugins; `recordLatest` traegt availableVersion nach (null = aktuell), nur bei
 *  Quellen, die geantwortet haben, und persistiert. `results` nennt die Updates dieses Laufs. Die Notice fuer den Nutzer macht der Aufrufer (Command/Startup-Check), nicht dieser Flow. */
export async function checkAllUpdates(ctx: FlowContext): Promise<CheckAllUpdatesResult> {
  const { latest, errors } = await lookUpLatest(ctx, ctx.settings.plugins);

  const results = planUpdates(ctx.settings.plugins, latest);
  recordLatest(ctx.settings.plugins, latest);
  await ctx.saveSettings();

  return { results, errors: errors.map((e) => ({ id: e.id, message: errorMessage(e.error), ...(e.error instanceof SideloaderError && e.error.key === "errors.tokenMobile" ? { tokenWithheld: true } : {}) })) };
}

/** Check-Knopf einer einzelnen Zeile im Bereich der installierten Plugins: derselbe Fetch wie
 *  `checkAllUpdates`, nur fuer ein Plugin und mit Fehlerrueckgabe statt Sammlung — die
 *  View zeigt ihn als `is-error`-Status direkt an der betroffenen Zeile. */
export async function checkOneUpdate(ctx: FlowContext, id: string): Promise<string | null> {
  const plugin = ctx.settings.plugins.find((p) => p.id === id);
  if (!plugin) return null;
  try {
    const token = resolveToken(ctx, plugin.ref);
    const release = await fetchLatestRelease(ctx.http, plugin.ref, token);
    // Während des Abrufs kann ein Neueinlesen (Sync) die Liste getauscht haben: in den jetzigen Eintrag schreiben.
    const entry = ctx.settings.plugins.find((p) => p.id === id);
    if (!entry) return null; // auf dem anderen Gerät entfernt: nicht wieder anlegen
    recordLatest([entry], new Map([[entry.id, release]]));
    await ctx.saveSettings();
    return null;
  } catch (err) {
    return errorMessage(err);
  }
}

/** Release-Notes fuer eine Zeile (Bereich Installierte Plugins oder Updates): alle Releases seit der
 *  INSTALLIERTEN Version, neueste zuerst — nicht nur das zuletzt gefetchte (Quicktask
 *  2026-09-12: ein Update von 0.3.1 auf 0.5.0 zeigte bisher nur 0.5.0, das Delta 0.4.0 und
 *  0.4.1 fiel unter den Tisch). Wirft weiter, wenn die Quelle nicht erreichbar ist — der
 *  Aufrufer (View) faengt das ab und zeigt eine Notice statt eines leeren Modals. */
export async function fetchReleaseNotesFor(
  ctx: FlowContext,
  id: string,
): Promise<Array<{ version: string; notes: string }>> {
  const plugin = ctx.settings.plugins.find((p) => p.id === id);
  if (!plugin) return [];
  const token = resolveToken(ctx, plugin.ref);
  const releases = await fetchReleasesSince(ctx.http, plugin.ref, releaseBaseline(plugin), token);
  return releases.map((r) => ({ version: r.version, notes: r.notes }));
}

/** Was ein Update dieses Plugins mitbrächte, geladen in den Speicher und geprüft, ohne zu fragen oder zu schreiben. */
export interface UpdateInspection {
  fetched: FetchedPlugin;
  /** Die Quelle liefert eine andere Manifest-ID: das Update wird abgelehnt. */
  idChanged: boolean;
  /** Prüfsummen-Datei vorhanden und abweichend: das Update wird abgelehnt. */
  checksumMismatch: boolean;
  /** Gleiche Version, andere `main.js` als beim letzten Installieren: die Oberfläche fragt eigens nach. */
  replaced: boolean;
}

/** Die Befunde vor jedem Update. `applyUpdate` und die CLI-Vorschau `preview-update` rufen beide hier. */
export async function inspectUpdate(ctx: FlowContext, plugin: ManagedPlugin): Promise<UpdateInspection> {
  const token = resolveToken(ctx, plugin.ref);
  const release = await fetchLatestRelease(ctx.http, plugin.ref, token);
  const fetched = await fetchPluginFiles(ctx.http, plugin.ref, release, token);
  return {
    fetched,
    idChanged: fetched.manifest.id !== plugin.id,
    checksumMismatch: fetched.checksums === "mismatch",
    replaced: releaseReplaced(plugin, pinOf(fetched)),
  };
}

/** applyUpdate: wie installFromUrl ab fetchPluginFiles, mit zwei Sicherheits-Zusatzkanten:
 *  ein id-Wechsel der Quelle bricht VOR jedem Schreiben ab (sonst wuerde unter dem neuen
 *  id-Ordner ein voellig anderes Plugin installiert, waehrend das erwartete Update
 *  ausbleibt), und nach dem Schreiben wird ein aktiviertes Plugin neu geladen. */
export async function applyUpdate(ctx: FlowContext, id: string): Promise<void> {
  const plugin = ctx.settings.plugins.find((p) => p.id === id);
  if (!plugin) return;

  const { fetched, idChanged, checksumMismatch } = await inspectUpdate(ctx, plugin);

  if (idChanged) {
    new Notice(t("confirm.idChanged", id, fetched.manifest.id));
    return;
  }

  if (checksumMismatch) {
    new Notice(t("notices.checksumMismatch"));
    return;
  }

  if (!(await confirmReleaseUnchanged(ctx, plugin, fetched, t("confirm.update")))) return;

  const confirmed = await confirmChecksumAwareInstall(ctx, {
    title: t("confirm.updateTitle", fetched.manifest.name, plugin.installedVersion, fetched.manifest.version),
    confirmLabel: t("confirm.update"),
    ref: plugin.ref,
    fetched,
  });
  if (!confirmed) return;

  const port = adapterFilePort(ctx.app);
  await writePluginFiles(port, ctx.app.vault.configDir, fetched, installError, partialWrite);

  // Während Dialog und Download kann ein Neueinlesen (Sync) die Liste getauscht haben: in den jetzigen Eintrag schreiben.
  const entry = ctx.settings.plugins.find((p) => p.id === id) ?? plugin;
  upsertManagedPlugin(ctx.settings, entry);
  entry.installedVersion = fetched.manifest.version;
  const tag = differingTag(fetched);
  if (tag === undefined) delete entry.releaseTag; else entry.releaseTag = tag;
  entry.availableVersion = null;
  const pin = pinOf(fetched);
  if (pin) entry.pin = pin; else delete entry.pin;
  await ctx.saveSettings();

  new Notice(t("notices.updated", fetched.manifest.name, fetched.manifest.version));
  await reloadPluginIfEnabled(ctx.app, id, SELF);
}

/** removeInstalled: Confirm (destruktiv) -> Plugin abschalten -> Dateien entfernen -> aus settings.plugins
 *  streichen -> saveSettings -> Manifeste neu lesen. Scheitert das Abschalten, bleibt alles stehen. `data.json` bleibt laut
 *  `removePlugin`-Vertrag erhalten. */
export async function removeInstalled(ctx: FlowContext, id: string): Promise<void> {
  const plugin = ctx.settings.plugins.find((p) => p.id === id);
  if (!plugin) return;

  const confirmed = await confirmAction(ctx.app, {
    title: t("confirm.removeTitle", id),
    message: t("confirm.removeMessage"),
    confirmLabel: t("confirm.remove"),
    cancelLabel: t("confirm.cancel"),
    warning: true,
  });
  if (!confirmed) return;

  await disableAndForgetPlugin(ctx.app, id, SELF);
  const port = adapterFilePort(ctx.app);
  await removePlugin(port, ctx.app.vault.configDir, id, installError);
  ctx.settings.plugins = ctx.settings.plugins.filter((p) => p.id !== id);
  await ctx.saveSettings();
  await reloadManifests(ctx.app);
}

/**
 * Ein bereits installiertes Plugin unter Verwaltung nehmen, ohne es neu zu installieren.
 *
 * Der Anlass ist gemessen: in zwei produktiven Vaults standen ~20 installierte Plugins
 * neben **null** verwalteten. Wer den Sideloader erst benutzt, nachdem er seine Plugins
 * hat, bekam von ihm nie einen Update-Hinweis — nicht weil die Pruefung fehlschlug,
 * sondern weil sie ueber eine leere Liste lief.
 *
 * Ohne Confirm, außer die id gehört schon zu einem verwalteten Plugin mit anderer Quelle (`confirmSourceChange`): es wird nichts heruntergeladen und nichts auf die Platte
 * geschrieben, nur ein Eintrag in den Einstellungen angelegt. Die Bestaetigung sitzt dort,
 * wo sie hingehoert — beim spaeteren Update, das Code schreibt.
 */
export async function adoptFromCatalog(
  ctx: FlowContext,
  entry: { id: string; name: string; repo: string },
  installedVersion: string,
): Promise<boolean> {
  const ref = await detectSource(ctx, entry.repo);
  if (!ref) {
    new Notice(t("notices.adoptFailed", entry.name, t("notices.invalidSource")));
    return false;
  }
  const known = ctx.settings.plugins.find((p) => samePluginId(p.id, entry.id));
  if (!(await confirmSourceChange(ctx, known, ref, t("confirm.takeOver")))) return false;
  upsertManagedPlugin(ctx.settings, {
    id: entry.id,
    repoUrl: entry.repo,
    ref,
    installedVersion,
    availableVersion: null,
    addedFrom: "catalog",
  });
  await ctx.saveSettings();
  return true;
}

/** Update-Pruefung MIT Rueckmeldung — die eine Wahrheit fuer Befehl und
 *  Settings-Knopf (der ruft den Befehl). Ohne sie haette jede Aufrufstelle ihre eigene
 *  Meldung, und die Frage „lief die Pruefung ueberhaupt?" bliebe an der Stelle offen,
 *  an der sie gestellt wird. */
export async function checkUpdatesWithNotices(ctx: FlowContext): Promise<CheckAllUpdatesResult> {
  if (ctx.settings.plugins.length === 0) {
    // Der haeufigste Fall beim Erstkontakt — und frueher der stillste: eine Pruefung ohne
    // Gegenstand meldete "alles aktuell", was wie ein Ergebnis aussieht und keines ist.
    new Notice(t("notices.nothingTracked"));
    return { results: [], errors: [] };
  }
  const ergebnis = await checkAllUpdates(ctx);
  if (ergebnis.results.length > 0) new Notice(t(ergebnis.results.length === 1 ? "notices.updatesAvailable.one" : "notices.updatesAvailable.many", ergebnis.results.length));
  else if (ergebnis.errors.length === 0) new Notice(t("notices.upToDate"));
  // Eine Zeile statt einer pro Fehler: bei einem Forge-Ausfall mit zwanzig verwalteten
  // Plugins stapelten sich sonst zwanzig identische Notices uebereinander und begruben die
  // eigentliche Meldung. Und „alles aktuell“ wird nicht mehr gemeldet, wenn Pruefungen
  // fehlgeschlagen sind — das waere eine Aussage ueber Plugins, die gar nicht geprueft
  // werden konnten.
  const zusammenfassung = fasseFehlerZusammen(ergebnis.errors);
  if (zusammenfassung) new Notice(zusammenfassung, 10000);
  return ergebnis;
}
