// vendored from obsidian-kit@0.164.3, src/apps/anysource-sideloader/obsidian/settings-tab.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Einstellungs-Tab: `getSettingDefinitions()` ist die einzige Struktur, der Host zeichnet daraus (Floor 1.15.1, kein `display()`).
import {
  App,
  Platform,
  PluginSettingTab,
  Setting,
  type Plugin,
  type SettingDefinitionItem,
  type SettingGroupItem,
} from "obsidian";
import type { ManagedPlugin, SideloaderSettings } from "../core/settings";
import type { CatalogEntry } from "../core/catalog";
import { catalogEntryState, filterCatalogEntries, type CatalogEntryState } from "../core/catalog-match";
import { issuesUrl, type RepoRef } from "../../../code-kit/forge";
import { adapterFilePort, readDiskState } from "../../../kit-obsidian/plugin-installer";
import { HOST_SECRET_PREFIX } from "./tokens";
import { askMobileConsent, tokenConsent } from "./consent";
import type { SecretStore } from "../../../code-kit/secrets";
import {
  adoptFromCatalog,
  applyUpdate,
  checkOneUpdate,
  fetchCatalogs,
  fetchReleaseNotesFor,
  installFromUrl,
  removeInstalled,
  reportFlowError,
  type FlowContext,
} from "./flows";
import { withInsecureHost } from "../../../kit/insecure-hosts";
import { confirmAction } from "../../../kit-obsidian/confirm";
import { applySecretSetting } from "../../../kit-obsidian/secret-setting";
import { secretIdForHost } from "../../../kit-obsidian/secret-link";
import { createViewKeeper } from "../../../kit-obsidian/keep-view";
import { ReleaseNotesModal } from "./release-notes-modal";
import { Notice } from "obsidian";
import { t } from "../strings";
import { getLang } from "../../../code-kit/i18n";
import { errorMessage } from "../../../code-kit/error-message";
import { namedListSettingDefinition } from "../../../kit-obsidian/named-list-settings";
import { installSettingsOverviewRefresh, settingsOverviewDefinitions, type SettingsArea } from "../../../kit-obsidian/settings-overview";
import { refreshSettingsTab, settingBodyHost } from "../../../kit-obsidian/settings_walker";
import { buildStatus, paintStatus, type StatusPhase } from "../../../kit-obsidian/status-indicator";

/** Was der Tab vom Plugin braucht; die App erfüllt es mit `SideloaderController`. */
export interface SettingsHost {
  plugin: Plugin;
  settings: SideloaderSettings;
  secretStore: SecretStore;
  /** Der echte Schlüsselbund, sonst `null` (dann ist das Token-Feld gesperrt). */
  keychain: SecretStore | null;
  saveSettings(): Promise<void>;
  /** Der Settings-Tab loest Ablaeufe aus (Update-Pruefung) und braucht dafuer denselben
   *  Kontext wie die Kommandos — gebaut wird er nur an einer Stelle (Controller), damit `http`/`secretStore` nicht zweimal verdrahtet werden. */
  flowContext(): FlowContext;
}

/** Trimmt und entfernt Protokoll + Pfad — uebrig bleibt host[:port]. Ein Nutzer tippt
 *  typischerweise die volle Repo-URL statt nur des Hosts; die Karte in
 *  `settings.hostSecrets` ist aber pro FORGE-HOST, nicht pro Repo. */
export function normalizeHost(input: string): string {
  let s = input.trim();
  s = s.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, "");
  const slash = s.indexOf("/");
  if (slash >= 0) s = s.slice(0, slash);
  // Hostnamen sind ohne Groß/Klein: die feste Schlüsselbund-Kennung ist es auch (secretIdForHost).
  return s.toLowerCase();
}

/** Zeilen mit Textfeld, an denen der Stellen-Halter Fokus und Auswahl wiederfindet. */
const HOST_ROW_CLS = "asl-host-row";
const SEARCH_ROW_CLS = "asl-search-row";
const SECRET_ROW_CLS = "asl-secret-row";

export class SideloaderSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly host: SettingsHost,
  ) {
    super(app, host.plugin);
    installSettingsOverviewRefresh(this, () => this.areas());
  }

  // ── Asynchrone Daten in einer synchronen Struktur ────────────────────────
  //
  // `getSettingDefinitions()` ist synchron, Katalog und installierte Manifeste kommen aber
  // aus Netz und Platte. Deshalb ein Cache, der beim Oeffnen gefuellt wird und danach EIN
  // `refresh()` ausloest: der erste Aufbau zeigt „laedt…“, der zweite die Eintraege. Ohne
  // diesen Umweg muesste die Struktur auf Daten warten, die es beim Zeichnen noch nicht gibt.
  private katalog: {
    stand: "kalt" | "laedt" | "da";
    eintraege: CatalogEntry[];
    fehler: string;
    /** Die Katalog-URLs, zu denen dieser Stand gehoert. Ohne diesen Schluessel ueberlebt
     *  der Cache eine Aenderung der Abos: wer einen Katalog entfernt, saehe dessen
     *  Eintraege weiter (gemessen 2026-09-02 vom GUI-Smoke — bei leerer Abo-Liste standen
     *  noch 22 Plugins in der Sektion). */
    schluessel: string;
  } = { stand: "kalt", eintraege: [], fehler: "", schluessel: "" };
  /** Plugin-id → Version, die TATSAECHLICH unter `.obsidian/plugins/` liegt. */
  private installiert = new Map<string, string>();
  private suche = "";
  /**
   * Der Inhalt des „Add host“-Felds — im TAB, nicht im Aufbau.
   *
   * Bis 2026-09-02 waren das Closure-Variablen in `tokenItems()`. Die legt
   * `getSettingDefinitions()` bei JEDEM Aufbau neu und leer an, und der Tab zeichnet
   * sich bei mehreren Anlaessen neu (Katalog fertig geladen, Platten-Bestand geaendert,
   * nach jedem Flow). Wer tippte, waehrend der Katalog lud, klickte danach auf „Add“ und
   * trug nichts ein — gemessen am GUI-Smoke (`hostSecrets` blieb leer, das Eingabefeld war
   * ein anderes DOM-Element: `selbesFeld: false`), aber ein Fehler des Produkts.
   * (Die Katalog-URLs gehen seit Runde 2 ueber das Fenster des Kit-Listen-Editors, dessen
   * Entwurf ein Neuzeichnen der Seite nicht beruehrt.)
   *
   * ⚠️ Der naheliegende Weg — das Neuzeichnen aufschieben, solange ein Feld den Fokus hat —
   * ist gemessen falsch: das Suchfeld in „Browse catalogs“ stoesst bei JEDEM Tastendruck
   * selbst ein `refresh()` an (es filtert die Liste). Ein Fokus-Guard haette die Suche
   * stillgelegt. Deshalb der Zustand, nicht der Aufschub.
   */
  private pendingHost = "";

  private async ladeKatalog(): Promise<void> {
    const schluessel = JSON.stringify(this.host.settings.catalogs);
    this.katalog = { stand: "laedt", eintraege: [], fehler: "", schluessel };
    const { entries: eintraege, errors } = await fetchCatalogs({
      http: (request) => this.host.flowContext().http(request),
      settings: this.host.settings,
      secretStore: this.host.secretStore,
    });
    const fehler = errors.map((e) => errorMessage(e.error));

    this.katalog = { stand: "da", eintraege, fehler: fehler.join("; "), schluessel };
    await this.ladeInstallierte().catch(() => undefined);
    this.refresh();
  }

  /**
   * Den echten Bestand von der Platte lesen — nicht `settings.plugins`, und **nicht** nur
   * beim Katalog-Laden.
   *
   * Der Platten-Zustand aendert sich, ohne dass ein Katalog neu geladen wird: jemand
   * installiert ein Plugin ueber BRAT oder von Hand, aktualisiert eines am Sideloader
   * vorbei, loescht einen Ordner. Haengt die Anzeige am Katalog-Cache, zeigt der Tab
   * danach „Install“ fuer etwas, das laengst daliegt (gemessen 2026-09-02 vom GUI-Smoke,
   * Abschnitt G). Deshalb bei jedem Aufbau des Tabs, und weil es nur Datei-Reads sind, ist
   * das billig.
   *
   * ⚠️ `refresh()` nur bei ECHTER Aenderung — sonst loest der Aufbau einen Aufbau aus.
   */
  private async ladeInstallierte(): Promise<void> {
    // Defensiv: das Zeichnen der Einstellungen darf an einem Datei-Lesefehler nicht
    // scheitern. Ohne den Guard warf der Aufruf in einer Umgebung ohne `app.vault` (im
    // Unit-Test, aber auch denkbar waehrend des Ladens) eine unbehandelte Rejection —
    // sichtbar wurde das erst, als der Aufruf in `getSettingDefinitions()` wanderte.
    const vault = (this.app as { vault?: unknown } | undefined)?.vault;
    if (!vault) return;
    const port = adapterFilePort(this.app);
    const ids = new Set([
      ...this.katalog.eintraege.map((e) => e.id),
      ...this.host.settings.plugins.map((p) => p.id),
    ]);
    const neu = new Map<string, string>();
    for (const id of ids) {
      const { version } = await readDiskState(port, this.app.vault.configDir, id);
      if (version !== null) neu.set(id, version);
    }
    const unveraendert =
      neu.size === this.installiert.size && [...neu].every(([k, v]) => this.installiert.get(k) === v);
    this.installiert = neu;
    if (!unveraendert) this.refresh();
  }

  private zustandVon(entry: CatalogEntry): CatalogEntryState {
    return catalogEntryState(entry, this.installiert.get(entry.id) ?? null, this.host.settings.plugins);
  }

  /** Status-Indikator nach UI-STANDARD §8: Form UND Farbe UND Klasse UND aria-label.
   *
   *  `checking` ist der vierte Zustand des Katalogs. Er kommt hier NICHT an die Zeilen,
   *  sondern genau einmal an die Pruef-Schaltflaeche: die Pruefung ist ein Vorgang ueber
   *  ALLE Plugins (`checkAllUpdates`), ein Spinner je Zeile behauptete ein Plugin-genaues
   *  „laeuft gerade", das es nicht gibt. */
  private status(el: HTMLElement, state: Exclude<StatusPhase, "idle">, label: string): void {
    paintStatus(buildStatus(el, "asl-status"), state, label);
  }

  /** Traeger des Lade-Zustands an der Pruef-Zeile und der Zustand selbst.
   *
   *  Der Zustand haengt am TAB, nicht am Element: der Tab wird waehrend der Pruefung neu
   *  gezeichnet (`aktualisieren()` haengt am selben Befehl), und ein nur am Element
   *  gehaltener Zustand waere danach verloren. */
  private pruefStatusEl: HTMLElement | null = null;
  private pruefungLaeuft = false;

  /** Von aussen angestossener Lade-Zustand — `main.ts` klammert den Befehl damit ein.
   *
   *  Warum es ihn gibt, ist gemessen: `checkAllUpdates` ruft sequenziell ab, und die 22
   *  Plugins des produktiven Vaults brauchen 1,8 s gegen die eigene Forge im LAN, gegen
   *  GitHub hochgerechnet 6,7 s. So lange sah man nach dem Klick nichts.
   *
   *  ⚠️ Bewusst KEIN `setDisabled` als Rueckmeldung — siehe die Warnung an der
   *  Knopf-Zeile: genau der Aufruf friert die App ein. */
  setzePruefungLaeuft(laeuft: boolean): void {
    this.pruefungLaeuft = laeuft;
    this.zeichnePruefStatus();
  }

  private zeichnePruefStatus(): void {
    const el = this.pruefStatusEl;
    if (!el) return;
    el.empty();
    if (this.pruefungLaeuft) this.status(el, "checking", t("settings.checkRunning"));
  }

  private issuesUrl(ref: RepoRef): string {
    return issuesUrl(ref);
  }

  private async releaseNotes(plugin: ManagedPlugin, name: string): Promise<void> {
    try {
      const releases = await fetchReleaseNotesFor(this.host.flowContext(), plugin.id);
      new ReleaseNotesModal(this.app, name, releases).open();
    } catch {
      new ReleaseNotesModal(this.app, name, []).open();
    }
  }

  // ── Die eine Wahrheit ────────────────────────────────────────────────────
  //
  // ⚠️ **Eine `render`-Hatch darf genau IHRE EINE Zeile befuellen.** Was sie daneben
  // baut, ueberlebt nicht: weder ueber `settingEl.parentElement` (das Element haengt beim
  // Aufruf noch nicht im Dokument) noch ueber `group.addSetting()`. Beides an Obsidian
  // 1.13.7 gemessen (2026-09-01, A/B im selben Build) — und beides **lautlos**, ohne
  // Exception. Vorher standen "Catalogs" und "Access tokens" deshalb als leere Zeilen da;
  // gefunden hat es der GUI-Smoke (E2/E3), nicht die Unit-Tests.
  //
  // ── Abweichung, ausdruecklich statt stillschweigend (UI-STANDARD §1a) ──
  // Nachbar-Repos loesen das ueber `settingBodyHost(setting)` aus dem Kit (die Zeile leeren
  // und die ganze Liste hineinbauen). Hier trotzdem anders: eine Liste aus ECHTEN
  // Setting-Zeilen ist das, wofuer Obsidian `type: "group"` eingefuehrt hat — sie erbt
  // natives Styling und wird von der Settings-Suche gefunden; ein geleerter Container ist
  // fuer die Suche ein blinder Fleck.
  // `gilt-solange:` Obsidian `SettingDefinitionGroup.items` unterstuetzt und die
  // Settings-Suche Gruppen-Items indiziert. Faellt eines davon weg, ist
  // `settingBodyHost(setting)` der Rueckweg — der Umbau ist auf die beiden
  // `*Items()`-Methoden begrenzt.
  //
  // Mehrzeilige Listen mit Zeilenknoepfen (Zugriffstokens, Updates, Installierte) entstehen deshalb als
  // **lose Zeilen mit je einer Definition pro Zeile**. Die abonnierten Kataloge sind seit Runde 2 die Kit-Liste
  // (`namedListSettingDefinition`, K6: `type: "list"` mit `onDelete`/`onReorder`/`addItem`), weil ihre Zeile nur
  // einen Namen traegt und das Bearbeiten ins Fenster gehoert.
  getSettingDefinitions(): SettingDefinitionItem<keyof SideloaderSettings>[] {
    // Der Platten-Zustand wird bei JEDEM Aufbau frisch gelesen. Async, und `ladeInstallierte`
    // loest nur bei ECHTER Aenderung ein `refresh()` aus — sonst baute der Aufbau sich selbst neu.
    void this.ladeInstallierte().catch(() => undefined);
    // Der Container ueberlebt jedes Neuzeichnen, abonniert wird einmal.
    this.hostFeld.watch();
    this.suchFeld.watch();
    this.geheimFeld.watch();
    // Das Anstossen des Katalog-Ladens gehoert HIERHER und nicht in `browseItems()`: `areas()` wird auch
    // vom Kit-Haken gelesen (vor und nach `setControlValue`) und soll nur lesen.
    this.katalogAnstossen();
    return settingsOverviewDefinitions({ help: { repo: "anysource-sideloader" }, areas: this.areas(), lang: getLang() }) as SettingDefinitionItem<keyof SideloaderSettings>[];
  }

  /** Die Seite nach Bereichen (Einstellungs-Angleichung Runde 2): Fachbereiche Updates, Installierte Plugins und Kataloge, dann Verbindung (Zugriffstokens).
   *  Die Zeilen je Plugin und je Katalog stehen lose in ihrem Bereich, die Ueberschriften setzt die Kit-Uebersicht. Mit Daten (ab 20 Zeilen, etwa 22 verwaltete Plugins) zeichnet sie
   *  stattdessen je Bereich eine Unterseite. */
  private areas(): SettingsArea[] {
    return [
      { kind: "fach", name: t("settings.area.updates"), desc: t("settings.area.updatesDesc"), items: [
        {
          name: t("settings.checkOnStartup.name"),
          desc: t("settings.checkOnStartup.desc"),
          control: { type: "toggle", key: "checkOnStartup" },
        },
        this.checkNowItem(),
        ...this.updateItems(),
      ] satisfies SettingDefinitionItem<keyof SideloaderSettings>[] },
      { kind: "fach", name: t("settings.area.installed"), desc: t("settings.area.installedDesc"), items: this.installedItems() },
      { kind: "fach", name: t("settings.catalogs.name"), desc: t("settings.area.catalogsDesc"), items: [
        this.descItem(t("settings.catalogs.desc")),
        this.catalogList() as SettingDefinitionItem<keyof SideloaderSettings>, // die Liste trägt keine Schlüssel
        this.browseRow(),
      ] satisfies SettingDefinitionItem<keyof SideloaderSettings>[] },
      { kind: "connection", items: this.tokenItems() },
    ] as SettingsArea[];
  }

  /** Der Knopf, den Johannes gesucht hat. Er sitzt bewusst AUCH hier und nicht nur im
   *  Hub: die Einstellungen sind der Ort, an dem man nach „wie loese ich das aus“
   *  sucht. Beide Wege rufen denselben Flow — zwei Knoepfe, eine Wahrheit. */
  private checkNowItem(): SettingGroupItem<keyof SideloaderSettings> {
    return {
      name: t("settings.checkUpdates.name"),
      desc: t("settings.checkUpdates.desc"),
      render: (row: Setting) => {
        // Der Traeger wird bei JEDEM Zeichnen frisch gesetzt und sofort befuellt — so
        // ueberlebt ein laufender Zustand das Neuzeichnen der Zeile.
        this.pruefStatusEl = row.controlEl.createSpan({ cls: "asl-check-status" });
        this.zeichnePruefStatus();
        row.addButton((btn) =>
          btn.setButtonText(t("settings.checkUpdatesButton")).onClick(() => {
            // ⚠️ Hier NICHT den Flow direkt aufrufen und NICHT `setDisabled` setzen.
            //
            // Gemessen 2026-09-01 (Obsidian 1.13.7): ein Klick auf diesen Knopf fror die
            // GESAMTE App ein — beide Renderer antworteten nicht mehr auf
            // `Runtime.evaluate`, ohne Exception und ohne Konsolenmeldung, und
            // `Debugger.pause` lieferte KEINEN laufenden JS-Stack. Es ist also keine
            // JS-Endlosschleife, sondern etwas unterhalb davon; der Zustand blieb
            // bestehen, bis Obsidian neu gestartet wurde.
            //
            // 2026-09-02 in sieben Laeufen getrennt (Belege in `docs/internal/SMOKE.md` § Freeze).
            // Das Ergebnis widerlegt die urspruengliche Frage „welcher der beiden war es":
            // KEINER der Verdaechtigen friert allein ein.
            //
            //   Flow im Settings-Fenster + `setDisabled(false)` im `.finally()`  → FRIERT (2×)
            //   Flow im Settings-Fenster + `setDisabled(true)` allein            → laeuft
            //   Flow im Settings-Fenster ohne jedes `setDisabled`                → laeuft
            //   Flow im Settings-Fenster + `setDisabled(false)` per `setTimeout` → laeuft
            //   Flow im Settings-Fenster + `toggleClass` im `.finally()`         → laeuft
            //   Flow ueber den Befehl    + `setDisabled(false)` per `setTimeout` → laeuft
            //
            // Die beiden letzten Zeilen sind der Schluessel: gegenueber dem Defektfall
            // unterscheidet sich die eine nur im INHALT des `finally` (toggleClass statt
            // setDisabled), die andere nur im ZEITPUNKT (Timer statt Microtask). Beide
            // laufen. Ausloeser ist damit genau die Konjunktion — `setDisabled` im
            // Microtask des Flow-Promise, im Einstellungs-Fenster.
            //
            // Deshalb bleibt es beim Befehl: er fuehrt denselben Ablauf im
            // Workspace-Kontext aus, und die Rueckmeldung an den Nutzer ist der
            // `is-checking`-Indikator (§8) statt einer gesperrten Schaltflaeche. Eine
            // DOM-Aenderung aus dem `finally` heraus ist erlaubt und gemessen
            // unbedenklich — `setDisabled` in dieser Position ist es nicht.
            //
            // `app.commands` ist in `obsidian.d.ts` nicht deklariert (wie `app.plugins`,
            // das dieses Repo an anderer Stelle schon so nutzt): schmales lokales
            // Interface statt `any`, mit Form-Pruefung vor dem Aufruf.
            const commands = (this.app as unknown as {
              commands?: { executeCommandById?: (id: string) => unknown };
            }).commands;
            if (typeof commands?.executeCommandById === "function") {
              commands.executeCommandById(`${this.host.plugin.manifest.id}:check-updates`);
            }
          }),
        );
      },
    };
  }

  getControlValue(key: string): unknown {
    return (this.host.settings as unknown as Record<string, unknown>)[key];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    (this.host.settings as unknown as Record<string, unknown>)[key] = value;
    await this.host.saveSettings();
  }

  // Fokus, Auswahl und Scrollstand ueber das Neuzeichnen retten (Kit `obsidian/keep-view`).
  // Ein Halter JE Textfeld, weil er das Feld ueber die Nummer seiner Zeile wiederfindet: mit einem gemeinsamen
  // Selektor verschoebe das fertig geladene Katalog-Suchfeld die Host-Zeile von Platz 0 auf Platz 1, und der Fokus landete im falschen Feld.
  private readonly hostFeld = createViewKeeper(() => this.containerEl, `.${HOST_ROW_CLS}`);
  private readonly suchFeld = createViewKeeper(() => this.containerEl, `.${SEARCH_ROW_CLS}`);

  private readonly geheimFeld = createViewKeeper(() => this.containerEl, `.${SECRET_ROW_CLS}`);

  private refresh(): void {
    this.hostFeld.redraw(() => { this.suchFeld.redraw(() => { this.geheimFeld.redraw(() => { refreshSettingsTab(this); }); }); });
  }

  /** Von aussen anstossbares Neuzeichnen.
   *
   *  Noetig, weil Ablaeufe auch ausserhalb des Tabs laufen: „Check for updates“ haengt am
   *  registrierten Befehl (der im Workspace-Kontext ausgefuehrt wird), und der Startup-Check
   *  laeuft ganz ohne UI. Ohne diesen Weg aendert sich `availableVersion`, waehrend der
   *  offene Tab weiter den alten Stand zeigt — man drueckt „Check now“, bekommt eine Notice
   *  und sieht in der Liste nichts (gemessen 2026-09-02, GUI-Smoke G5). */
  aktualisieren(): void {
    this.refresh();
  }

  // ── Listen als Definitionen ──────────────────────────────────────────────

  /** Hinweiszeile (Empty-State, Fehler, Erklaertext) als SICHTBARE Zeile.
   *
   *  ⚠️ `{ name: "", desc: "…" }` allein genuegt nicht: ein Item ohne Namen und ohne
   *  Bedienelement zeichnet Obsidian nicht sichtbar (gemessen 2026-09-02 an 1.13.7 — die
   *  Browse-Sektion meldete korrekt „No catalog could be loaded", und im DOM stand
   *  nichts). Deshalb eine `render`-Hatch, die den Text selbst in die Zeile setzt und die
   *  Empty-State-Klasse aus UI-STANDARD §8 traegt. */
  private hinweisItem(text: string): SettingGroupItem<keyof SideloaderSettings> {
    return {
      name: "",
      desc: text,
      render: (row: Setting) => {
        row.settingEl.addClass("asl-empty");
        row.setDesc(text);
      },
    };
  }

  /** Erklaertext der Gruppe als eigene Zeile. `heading` traegt nur den Namen, und der
   *  Erklaertext ist nach UI-STANDARD §10 Pflicht — er darf nicht dem Umbau zum Opfer
   *  fallen. */
  private descItem(desc: string): SettingGroupItem<keyof SideloaderSettings> {
    return this.hinweisItem(desc);
  }

  /** Eine Zeile je Plugin mit bekanntem Rueckstand. Kein eigenes CSS: `Setting` liefert
   *  Name, Beschreibung und Aktionsleiste — genau der Grund, warum diese Listen hier und
   *  nicht in einer eigenen View stehen. */
  private updateItems(): SettingGroupItem<keyof SideloaderSettings>[] {
    const items: SettingGroupItem<keyof SideloaderSettings>[] = [];
    const faellig = this.host.settings.plugins.filter((p) => p.availableVersion !== null);

    if (faellig.length === 0) {
      items.push(this.hinweisItem(
        this.host.settings.plugins.length === 0 ? t("notices.nothingTracked") : t("store.noUpdates"),
      ));
    }

    for (const plugin of faellig) {
      items.push({
        name: plugin.id,
        desc: t("store.installedOutdated", plugin.installedVersion, plugin.availableVersion ?? ""),
        render: (row: Setting) => {
          row.settingEl.addClass("asl-row");
          row.setName(plugin.id).setDesc(
            t("store.installedOutdated", plugin.installedVersion, plugin.availableVersion ?? ""),
          );
          row.addButton((btn) =>
            btn.setButtonText(t("store.releaseNotesAction")).onClick(() => {
              void this.releaseNotes(plugin, plugin.id);
            }),
          );
          row.addButton((btn) =>
            btn
              .setButtonText(t("store.update"))
              .setCta()
              .onClick(() => {
                void applyUpdate(this.host.flowContext(), plugin.id).catch(reportFlowError).finally(() => { this.refresh(); });
              }),
          );
        },
      });
    }
    return items;
  }

  /** Eine Zeile je verwaltetem Plugin: Status, Pruefen, Notes, Melden, Entfernen. */
  private installedItems(): SettingGroupItem<keyof SideloaderSettings>[] {
    const plugins = this.host.settings.plugins;
    if (plugins.length === 0) {
      return [this.hinweisItem(t("store.noInstalled"))];
    }
    return plugins.map((plugin) => ({
      name: plugin.id,
      desc: new URL(plugin.ref.baseUrl).host,
      render: (row: Setting) => {
        // Die angezeigte Version kommt von der PLATTE, nicht aus den Einstellungen — beide
        // laufen auseinander, sobald jemand am Sideloader vorbei aktualisiert.
        const aufPlatte = this.installiert.get(plugin.id) ?? plugin.installedVersion;
        const forgeHost = new URL(plugin.ref.baseUrl).host;
        const faellig = plugin.availableVersion;

        // Zwei Zustaende, und die Aussage steht jeweils GENAU EINMAL.
        //
        // Bis 2026-09-03 sagte die Zeile „Update available: 0.4.1" ueber den
        // Status-Indikator und bot daneben ausgerechnet NICHT an, es zu installieren — der
        // Knopf prueffte nur. Wer installieren wollte, musste in die Updates-Sektion
        // wechseln, obwohl die Zeile den Rueckstand schon anzeigte.
        //
        // Steht ein Update an, traegt der CTA die Aussage allein (mitsamt Zielversion) und
        // der Indikator entfaellt — sonst behaupteten Symbol und Knopf dasselbe. Fuer alle
        // anderen Zustaende bleibt der Indikator der Kanon-Baustein aus UI-STANDARD §8.
        //
        // ⚠️ Bewusst in Kauf genommen: solange ein Update aussteht, hat die Zeile kein
        // eigenes „Check" mehr. Global bleibt „Check now", und nach dem Installieren kippt
        // der Knopf von selbst zurueck.
        row.settingEl.addClass("asl-row");
        row.setName(plugin.id).setDesc(
          faellig ? `${aufPlatte} → ${faellig} · ${forgeHost}` : `${aufPlatte} · ${forgeHost}`,
        );
        if (faellig) {
          // Derselbe Ablauf wie in der Updates-Sektion — eine zweite Ausloesestelle, kein
          // zweiter Weg: gleicher Bestaetigungsdialog, gleiche Checksummen-Pruefung.
          row.addButton((btn) =>
            btn
              .setButtonText(t("store.updateTo", faellig))
              .setCta()
              .onClick(() => {
                void applyUpdate(this.host.flowContext(), plugin.id).catch(reportFlowError).finally(() => { this.refresh(); });
              }),
          );
        } else {
          this.status(row.controlEl, "ok", t("store.upToDateStatus"));
          row.addButton((btn) =>
            btn.setButtonText(t("store.check")).onClick(() => {
              void checkOneUpdate(this.host.flowContext(), plugin.id).then((fehler) => {
                if (fehler) new Notice(t("notices.checkFailed", plugin.id, fehler));
                this.refresh();
              });
            }),
          );
        }
        row.addButton((btn) =>
          btn.setButtonText(t("store.releaseNotesAction")).onClick(() => {
            void this.releaseNotes(plugin, plugin.id);
          }),
        );
        row.addExtraButton((btn) =>
          btn
            .setIcon("bug")
            .setTooltip(t("store.reportIssue"))
            .onClick(() => { window.open(this.issuesUrl(plugin.ref), "_blank", "noopener,noreferrer"); }),
        );
        row.addExtraButton((btn) =>
          btn
            .setIcon("trash-2")
            .setTooltip(t("store.remove"))
            .onClick(() => {
              void removeInstalled(this.host.flowContext(), plugin.id).catch(reportFlowError).finally(() => { this.refresh(); });
            }),
        );
      },
    }));
  }

  /** Der Cache gehoert zu einer bestimmten Abo-Liste. Aendert sie sich, ist er wertlos — sonst zeigt die Sektion
   *  Eintraege aus einem Katalog, den es nicht mehr gibt. Danach laedt ein kalter Cache (mit mindestens einem Abo). */
  private katalogAnstossen(): void {
    if (this.katalog.schluessel !== JSON.stringify(this.host.settings.catalogs)) {
      this.katalog = { stand: "kalt", eintraege: [], fehler: "", schluessel: "" };
    }
    if (this.host.settings.catalogs.length > 0 && this.katalog.stand === "kalt") void this.ladeKatalog();
  }

  /** Katalog-Eintraege mit ihrem echten Zustand im Vault. */
  /** „Kataloge durchsuchen“ als EINE Zeile der Seite (Zählregel der Kit-Übersicht): Suchfeld und Treffer wechseln mit dem Katalog und dem Suchtext, und die Gestalt der Seite
   *  (Abschnitte oder Unterseiten) darf nicht beim Tippen kippen. Die Treffer zeichnet die Zeile in ihren eigenen Körper. */
  private browseRow(): SettingGroupItem<keyof SideloaderSettings> {
    return {
      name: t("settings.sectionBrowse"),
      render: (row: Setting) => {
        row.settingEl.addClass("asl-browse");
        const host = settingBodyHost(row);
        // Der Körper leert die Zeile samt Namen; die Überschrift, auf die der Hinweistext verweist, steht deshalb hier.
        new Setting(host).setName(t("settings.sectionBrowse")).setHeading();
        const cleanups: (() => void)[] = [];
        for (const item of this.browseItems()) {
          const render = (item as { render?: (setting: Setting) => void | (() => void) }).render;
          if (render === undefined) continue;
          const done = render(new Setting(host));
          if (typeof done === "function") cleanups.push(done);
        }
        return () => { for (const c of cleanups) c(); };
      },
    };
  }

  private browseItems(): SettingGroupItem<keyof SideloaderSettings>[] {
    if (this.host.settings.catalogs.length === 0) {
      return [this.hinweisItem(t("store.noCatalogs"))];
    }
    if (this.katalog.stand !== "da") return [this.hinweisItem(t("settings.catalogLoading"))];
    if (this.katalog.eintraege.length === 0) {
      return [this.hinweisItem(t("store.noCatalogEntries", this.katalog.fehler || "empty"))];
    }

    const items: SettingGroupItem<keyof SideloaderSettings>[] = [];

    // Suchfeld + Sammelaktion in EINER Zeile — beide betreffen die Liste als Ganzes.
    const uebernehmbar = this.katalog.eintraege.filter((e) => this.zustandVon(e).kind === "unmanaged");
    items.push({
      name: "",
      render: (row: Setting) => {
        row.settingEl.addClass("asl-row", SEARCH_ROW_CLS);
        row.addSearch((c) => {
          c.inputEl.setAttribute("aria-label", t("store.searchPlaceholder"));
          c.setPlaceholder(t("store.searchPlaceholder"))
            .setValue(this.suche)
            .onChange((v) => {
              this.suche = v;
              this.refresh();
            });
        });
        if (uebernehmbar.length > 0) {
          row.addButton((btn) =>
            btn
              .setButtonText(t("store.manageAll", uebernehmbar.length))
              .setCta()
              .onClick(() => { void this.uebernimmAlle(uebernehmbar); }),
          );
        }
        row.addExtraButton((btn) =>
          btn
            .setIcon("refresh-cw")
            .setTooltip(t("settings.catalogReload"))
            .onClick(() => { void this.ladeKatalog(); }),
        );
      },
    });

    const gefiltert = filterCatalogEntries(this.katalog.eintraege, this.suche);
    if (gefiltert.length === 0) {
      items.push(this.hinweisItem(t("store.noMatches")));
      return items;
    }

    for (const entry of gefiltert) {
      const zustand = this.zustandVon(entry);
      items.push({
        name: entry.name,
        desc: entry.description,
        render: (row: Setting) => {
          row.settingEl.addClass("asl-row");
          row.setName(entry.name).setDesc(`${entry.description} · ${t("store.byAuthor", entry.author)}`);
          if (zustand.kind === "not-installed") {
            row.addButton((btn) =>
              btn
                .setButtonText(t("store.install"))
                .setCta()
                .onClick(() => {
                  void installFromUrl(this.host.flowContext(), entry.repo, entry.id).catch(reportFlowError).finally(() => {
                    void this.ladeKatalog();
                  });
                }),
            );
            return;
          }
          if (zustand.kind === "unmanaged") {
            this.status(row.controlEl, "warning", t("store.installedUnmanaged", zustand.installedVersion));
            row.addButton((btn) =>
              btn.setButtonText(t("store.manage")).onClick(() => {
                void adoptFromCatalog(this.host.flowContext(), entry, zustand.installedVersion)
                  .then((ok) => {
                    if (ok) new Notice(t("notices.adopted", entry.name, zustand.installedVersion));
                  })
                  .finally(() => { this.refresh(); });
              }),
            );
            return;
          }
          if (zustand.availableVersion) {
            this.status(
              row.controlEl,
              "warning",
              t("store.installedOutdated", zustand.installedVersion, zustand.availableVersion),
            );
          } else {
            this.status(row.controlEl, "ok", t("store.installedCurrent", zustand.installedVersion));
          }
        },
      });
    }
    return items;
  }

  /** Sequenziell: jede Uebernahme probt ihre Forge, und zwanzig gleichzeitige Anfragen an
   *  dieselbe Instanz sind der schnellste Weg in ein Rate-Limit. */
  private async uebernimmAlle(entries: readonly CatalogEntry[]): Promise<void> {
    let n = 0;
    for (const entry of entries) {
      const zustand = this.zustandVon(entry);
      if (zustand.kind !== "unmanaged") continue;
      try {
        if (await adoptFromCatalog(this.host.flowContext(), entry, zustand.installedVersion)) n++;
      } catch (err) {
        new Notice(t("notices.adoptFailed", entry.name, errorMessage(err)));
      }
    }
    if (n > 0) new Notice(t(n === 1 ? "notices.adoptedAll.one" : "notices.adoptedAll.many", n));
    this.refresh();
  }

  /** Die abonnierten Kataloge als Kit-Liste (K6): eine Zeile je Katalog, Bearbeiten im Fenster, Ordnen, Loeschen mit Nachfrage.
   *  Datenform unveraendert: `settings.catalogs` bleibt eine Liste von URLs, das Kit bekommt sie als `{ url }`. */
  private catalogList(): SettingDefinitionItem {
    return namedListSettingDefinition<{ url: string }>({
      app: this.app,
      heading: t("settings.catalogs.list"),
      lang: getLang(),
      items: () => this.host.settings.catalogs.map((url) => ({ url })),
      onChange: async (list) => {
        this.host.settings.catalogs = list.map((item) => item.url);
        await this.host.saveSettings();
      },
      update: () => { this.refresh(); },
      name: (item) => item.url,
      fields: [{
        type: "text",
        key: "url",
        label: t("settings.catalogs.field"),
        placeholder: "https://example.com/catalog.json",
        required: true,
        wide: true,
        // Ein schon gespeicherter Eintrag darf unverändert bleiben, auch wenn er keine http-Adresse ist (sonst ließe er sich nicht mehr speichern); neue und geänderte brauchen eine.
        validate: (value) => (this.host.settings.catalogs.includes(value) || /^https?:\/\/\S+$/i.test(value) ? null : t("settings.catalogs.invalid")),
      }],
      createItem: () => ({ url: "" }),
      texts: {
        add: t("settings.catalogAdd"),
        empty: t("settings.catalogs.empty"),
        newTitle: t("settings.catalogs.new"),
        editTitle: t("settings.catalogs.edit"),
        deleteTitle: t("confirm.removeCatalogTitle"),
        // Das Kit setzt den Namen an die Stelle `{name}`; der Text selbst ist der bisherige mit `{0}`.
        deleteMessage: t("confirm.removeCatalogMessage", "{name}"),
        delete: t("confirm.remove"),
        cancel: t("confirm.cancel"),
      },
    });
  }

  private tokenItems(): SettingGroupItem<keyof SideloaderSettings>[] {
    const items: SettingGroupItem<keyof SideloaderSettings>[] = [
      this.descItem(t("settings.tokens.desc")),
    ];

    for (const host of Object.keys(this.host.settings.hostSecrets)) {
      items.push({ name: "", render: (row: Setting) => this.hostSecretRow(row, host) });
      items.push({ name: "", render: (row: Setting) => this.insecureHttpRow(row, host) });
      // Die Einwilligung gibt es nur, wo sie zählt: ohne Node (mobil).
      if (!Platform.isDesktopApp) items.push({ name: "", render: (row: Setting) => this.consentRow(row, host) });
    }

    items.push({
      name: "",
      render: (row: Setting) => {
        row.settingEl.addClass("anysource-sideloader-list-row", HOST_ROW_CLS);
        row.addText((text) => {
          text.inputEl.setAttribute("aria-label", t("settings.tokenHost"));
          text.setPlaceholder(t("settings.tokenHost"))
            .setValue(this.pendingHost)
            .onChange((value) => {
              this.pendingHost = value;
            });
        });
        row.addButton((btn) =>
          btn.setButtonText(t("settings.tokenAdd")).onClick(() => {
            const host = normalizeHost(this.pendingHost);
            if (!host || Object.keys(this.host.settings.hostSecrets).some((h) => h.toLowerCase() === host)) return;
            this.host.settings.hostSecrets[host] = "";
            this.pendingHost = "";
            void this.host.saveSettings();
            this.refresh();
          }),
        );
      },
    });

    return items;
  }

  /** Der Schalter je Host: ohne ihn geht der Token nicht über unverschlüsseltes http. */
  private insecureHttpRow(row: Setting, host: string): void {
    const settings = this.host.settings;
    row.setName(t("settings.insecureHttp", host)).setDesc(t("settings.insecureHttpDesc")).addToggle((toggle) =>
      toggle.setValue(settings.insecureHttpHosts.includes(host)).onChange((on) => {
        settings.insecureHttpHosts = withInsecureHost(settings.insecureHttpHosts, host, on);
        void this.host.saveSettings();
      }),
    );
  }

  /** Die befristete Einwilligung dieses Geräts, den Token ohne Weiterleitungs-Schutz zu senden (`consent.ts`): sehen, erteilen, zurücknehmen. */
  private consentRow(row: Setting, host: string): void {
    const consent = tokenConsent(this.app);
    const until = consent.until(host);
    row.setName(t("settings.consent", host))
      .setDesc(until === null ? t("settings.consentDesc") : t("settings.consentActive", new Date(until).toLocaleString(getLang())))
      .addToggle((toggle) =>
        toggle.setValue(until !== null).onChange((on) => {
          if (!on) { consent.revoke(host); this.refresh(); return; }
          void askMobileConsent(this.app, host, consent).then(() => { this.refresh(); }).catch(reportFlowError);
        }),
      );
  }

  /** Die Token-Zeile eines Hosts: die Geheimnis-Zeile des Kits unter einer festen Kennung je Host. Gelesen wird, was `hostSecrets` nennt (auch ein
   *  früher gewählter Eintrag, den `adoptHostSecrets` nicht übernehmen konnte); eine Eingabe schreibt unter die feste Kennung. */
  private hostSecretRow(row: Setting, host: string): () => void {
    row.settingEl.addClass("anysource-sideloader-list-row", SECRET_ROW_CLS);
    const settings = this.host.settings;
    const fixed = secretIdForHost(HOST_SECRET_PREFIX, host, this.host.settings.vaultSalt);
    const teardown = applySecretSetting(row, {
      name: host,
      store: this.host.keychain,
      id: fixed,
      lang: getLang(),
      value: () => {
        const id = settings.hostSecrets[host];
        return id ? this.host.keychain?.get(id) ?? "" : "";
      },
      onChange: async () => {
        // Eine Zeile, deren Host inzwischen entfernt ist, legt ihn nicht wieder an.
        if (!(host in settings.hostSecrets)) return;
        settings.hostSecrets[host] = fixed;
        delete settings.hostSecretsBefore[host];
        settings.secretConflictsNotified = settings.secretConflictsNotified.filter((h) => h !== host);
        await this.host.saveSettings();
      },
    });
    row.addExtraButton((btn) =>
      btn
        .setIcon("trash-2")
        .setTooltip(t("settings.tokenRemove"))
        .onClick(() => {
          void confirmAction(this.app, {
            title: t("confirm.removeHostTitle", host), message: t("confirm.removeHostMessage"),
            confirmLabel: t("confirm.remove"), cancelLabel: t("confirm.cancel"), warning: true,
          }).then((ok) => {
            if (!ok) return;
            teardown();
            delete settings.hostSecrets[host];
            delete settings.hostSecretsBefore[host];
            tokenConsent(this.app).revoke(host);
            settings.insecureHttpHosts = settings.insecureHttpHosts.filter((h) => h !== host);
            settings.secretConflictsNotified = settings.secretConflictsNotified.filter((h) => h !== host);
            this.forgetSecret(fixed);
            void this.host.saveSettings();
            this.refresh();
          });
        }),
    );
    return teardown;
  }

  /** Löscht nur den eigenen Eintrag eines Hosts, nie einen früher gewählten, und nur, wenn kein anderer Host auf ihn zeigt. */
  private forgetSecret(id: string): void {
    try {
      const keychain = this.host.keychain;
      if (keychain?.has(id) && !Object.values(this.host.settings.hostSecrets).includes(id)) keychain.delete(id);
    } catch (e) {
      reportFlowError(e);
    }
  }
}
