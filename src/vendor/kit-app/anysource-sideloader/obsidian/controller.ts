// vendored from obsidian-kit@0.178.0, src/apps/anysource-sideloader/obsidian/controller.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Zustand und Verdrahtung der App: Einstellungen, Schlüsselbund, HTTP-Port, Befehle, Einstellungs-Tab und Startprüfung. Aus anysource-sideloader@0.7.0 `src/main.ts` gehoben (Welle 41). */
import { Notice, type Plugin } from "obsidian";
import { openPluginSettings } from "../../../kit-obsidian/plugin-settings";
import { obsidianSecretStore, secretStorageAvailable } from "../../../kit-obsidian/secrets";
import { settingsFile } from "../../../kit-obsidian/external-settings";
import { secretIdForHost } from "../../../kit-obsidian/secret-link";
import { createDeviceSecrets, type DeviceSecrets, type SecretUse } from "../../../kit-obsidian/device-secrets";
import type { CliRegistration } from "../../../kit-obsidian/cli-actions";
import { installUpdateOnShow } from "../../../kit-obsidian/settings_walker";
import { MemorySecretStore, type SecretStore } from "../../../code-kit/secrets";
import type { HttpPort } from "../../../code-kit/forge";
import { DEFAULT_SETTINGS, loadSettings, type SideloaderSettings } from "../core/settings";
import { fasseFehlerZusammen } from "../core/plan";
import { t } from "../strings";
import { registerSideloaderCli } from "./cli";
import { askInstallUrl, checkAllUpdates, checkUpdatesWithNotices, installFromUrl, reportFlowError, type FlowContext } from "./flows";
import { tokenConsent } from "./consent";
import { obsidianHttp } from "./http";
import { HOST_SECRET_PREFIX } from "./tokens";
import { SideloaderSettingTab, type SettingsHost } from "./settings-tab";

/** Wartezeit nach dem Layout, bevor die Startprüfung die Quellen anfragt. */
export const STARTUP_CHECK_DELAY_MS = 5000;

export class SideloaderController implements SettingsHost {
  settings: SideloaderSettings = DEFAULT_SETTINGS;
  secretStore: SecretStore = new MemorySecretStore();
  /** Der echte Schlüsselbund, sonst `null`: die Geheimnis-Zeile schreibt nie in den Ersatzspeicher. */
  keychain: SecretStore | null = null;
  /** Welcher Schlüsselbund-Eintrag auf diesem Gerät je Host gilt. */
  private readonly deviceSecrets: DeviceSecrets;
  private http: HttpPort = obsidianHttp({ insecureHosts: () => this.settings.insecureHttpHosts, mobileConsent: (host) => tokenConsent(this.plugin.app).until(host) !== null });
  /** Referenz, um den Tab nach Ablaeufen ausserhalb der UI neu zeichnen zu lassen. */
  private settingsTab: SideloaderSettingTab | null = null;
  /** Ergebnis der Anmeldung am Obsidian-CLI; unter 1.12.2 `available: false`. */
  cli!: CliRegistration;

  constructor(readonly plugin: Plugin) {
    // Form pruefen statt Existenz annehmen:
    const keychain = secretStorageAvailable(plugin.app) ? obsidianSecretStore(plugin.app) : null;
    this.deviceSecrets = createDeviceSecrets(plugin.app, HOST_SECRET_PREFIX, keychain);
    this.keychain = keychain === null ? null : this.deviceSecrets.store;
  }

  async load(): Promise<void> {
    const { plugin } = this;
    this.settings = loadSettings(await plugin.loadData());
    this.secretStore = this.keychain ?? new MemorySecretStore();
    // Vault-Salz vor der ersten Kennung, gespeichert BEVOR eine daraus entsteht (sonst wäre der Eintrag beim nächsten Start verwaist).
    const salt = this.deviceSecrets.vaultSalt(this.settings.vaultSalt, settingsFile(plugin));
    this.settings.vaultSalt = salt.salt;
    if (salt.changed) await this.saveSettings();
    await this.adoptHostSecrets();
    this.settingsTab = new SideloaderSettingTab(plugin.app, this);
    plugin.addSettingTab(this.settingsTab);
    // Der Tab zeigt den Stand der Platte (installierte Plugins). Beim erneuten Zeigen liest Obsidian die Zeilenliste nicht von
    // selbst neu (Floor 1.15.1, ohne `display()`); ohne den Haken stuende dort nach einer Aenderung am Plugin-Ordner der alte Stand.
    plugin.register(installUpdateOnShow(this.settingsTab));
    this.registerCommands();
    this.cli = registerSideloaderCli(this);

    if (this.settings.checkOnStartup) {
      plugin.app.workspace.onLayoutReady(() => {
        // Nach dem Layout, nicht im Ladepfad: ein Netzwerk-Roundtrip fuer jede Quelle
        // darf onload() nicht blockieren oder verzoegern. register() raeumt den Timer
        // beim Unload auf (Task M12) — sonst feuert er auf einen bereits entladenen Plugin-
        // Kontext, falls Obsidian zwischen onLayoutReady und den 5s deaktiviert/neu laedt.
        const timer = window.setTimeout(() => { void this.runStartupCheck(); }, STARTUP_CHECK_DELAY_MS);
        plugin.register(() => window.clearTimeout(timer));
      });
    }
  }

  /** data.json kam von außen (Sync): derselbe Prüfweg wie beim Start; abhängige Zustände und der Einstellungs-Tab ziehen nach. */
  async reloadSettings(data: Record<string, unknown>): Promise<void> {
    const next = loadSettings(data);
    // Das Salz bleibt, wenn die fremde Datei keins trägt: daran hängen die Kennungen im Schlüsselbund.
    next.vaultSalt = this.deviceSecrets.vaultSalt(next.vaultSalt, settingsFile(this.plugin), this.settings.vaultSalt).salt;
    // Ein per Sync entfernter Host verliert die Einwilligung dieses Geräts, sonst gälte sie nach dem Wiederanlegen weiter.
    const consent = tokenConsent(this.plugin.app);
    for (const host of Object.keys(this.settings.hostSecrets)) if (next.hostSecrets[host] === undefined) consent.revoke(host);
    Object.assign(this.settings, next);
    await this.adoptHostSecrets();
    this.redrawSettings();
  }

  async saveSettings(): Promise<void> {
    this.deviceSecrets.follow(Object.keys(this.settings.hostSecrets).filter((host) => host.trim() !== "").map((host) => this.hostUse(host)));
    await this.plugin.saveData(this.settings);
  }

  /** Ein Token gehört dem Host, unter dem es steht: Konto und Ziel sind dasselbe. */
  private hostUse(host: string): SecretUse {
    const name = host.trim().toLowerCase();
    return { account: name, target: name, fixed: secretIdForHost(HOST_SECRET_PREFIX, host, this.settings.vaultSalt) };
  }

  /** Zeichnet einen offenen Einstellungs-Tab neu, wenn sich der Stand ausserhalb der Oberfläche geändert hat (CLI). */
  redrawSettings(): void { this.settingsTab?.aktualisieren(); }

  /** Stellt je Host fest, welcher Schlüsselbund-Eintrag auf diesem Gerät gilt (Kit `device-secrets`), und legt den Wert eines früher ausgewählten unter die feste Kennung. Gelöscht wird nichts; liegen zwei verschiedene
   *  Werte da, gilt der zuletzt hier benutzte, und ein Hinweis erscheint einmal. */
  private async adoptHostSecrets(): Promise<void> {
    const ids = { ...this.settings.hostSecrets };
    const before = { ...this.settings.hostSecretsBefore };
    let changed = false;
    for (const [host, linked] of Object.entries(ids)) {
      if (host.trim() === "") continue;
      const r = this.deviceSecrets.resolve({ ...this.hostUse(host), linked, previous: before[host] ?? "" });
      if (r.notice === "conflict") new Notice(t("notices.secretConflict", host), 10000);
      if (r.changed) changed = true;
      ids[host] = r.id;
      if (r.previous === "") delete before[host];
      else before[host] = r.previous;
    }
    this.settings.hostSecrets = ids;
    this.settings.hostSecretsBefore = before;
    if (changed) await this.saveSettings().catch(reportFlowError);
  }

  /** Oeffentlich, weil auch der Settings-Tab Ablaeufe ausloest (Update-Pruefung) —
   *  gebaut wird der Kontext weiterhin nur hier. */
  flowContext(): FlowContext {
    return {
      app: this.plugin.app,
      http: this.http,
      settings: this.settings,
      saveSettings: () => this.saveSettings(),
      secretStore: this.secretStore,
    };
  }

  private registerCommands(): void {
    const { plugin } = this;
    // Kein eigener View: Installation und Updates leben im Einstellungs-Tab — dem Ort, an dem Obsidian Plugins ohnehin verwaltet.
    plugin.addCommand({
      id: "open-store",
      name: t("cmd.openStore"),
      callback: () => { openPluginSettings(plugin.app, plugin.manifest.id); },
    });
    plugin.addCommand({
      id: "check-updates",
      name: t("cmd.checkUpdates"),
      callback: () => { void this.runCheckUpdatesCommand(); },
    });
    // Task C1: "Install from URL" war dokumentiert, hatte aber keine Bedienung — ein Command als einziger Einstieg (kein Ribbon-Icon).
    plugin.addCommand({
      id: "install-from-url",
      name: t("cmd.installFromUrl"),
      callback: () => {
        void askInstallUrl(plugin.app)
          .then((url) => (url === null ? undefined : installFromUrl(this.flowContext(), url)))
          .catch(reportFlowError);
      },
    });
  }

  private async runCheckUpdatesCommand(): Promise<void> {
    // Der Lade-Zustand klammert den Ablauf: gemessen dauert eine Pruefung mit 22 Plugins
    // 1,8 s gegen die eigene Forge und hochgerechnet 6,7 s gegen GitHub — ohne Anzeige
    // liest sich das als „habe ich den Knopf getroffen?".
    //
    // Bewusst im `finally`, damit ein Fehlschlag den Spinner nicht stehen laesst. Dass
    // hier eine DOM-Aenderung aus einem `finally` heraus passiert, ist gemessen
    // unbedenklich — eingefroren ist am 2026-09-01 ausschliesslich `setDisabled` in
    // dieser Position (2026-09-02 in sieben Laeufen isoliert, im Plugin-Repo `docs/internal/SMOKE.md` § Freeze).
    this.settingsTab?.setzePruefungLaeuft(true);
    try {
      await checkUpdatesWithNotices(this.flowContext());
    } finally {
      this.settingsTab?.setzePruefungLaeuft(false);
      // Der Befehl laeuft ausserhalb des Tabs; ohne diesen Anstoss zeigt ein offener Tab
      // weiter den Stand von vor der Pruefung.
      this.settingsTab?.aktualisieren();
    }
  }

  private async runStartupCheck(): Promise<void> {
    const { results, errors } = await checkAllUpdates(this.flowContext());
    this.settingsTab?.aktualisieren();
    // n === 0: bewusst still, keine Notice bei jedem Start.
    if (results.length > 0) new Notice(t(results.length === 1 ? "notices.updatesAvailable.one" : "notices.updatesAvailable.many", results.length), 10000);
    // Netzfehler beim Start bleiben still; ein zurückgehaltener Token nicht, sonst erführe man am Telefon nie von Updates.
    const withheld = fasseFehlerZusammen(errors.filter((e) => e.tokenWithheld === true));
    if (withheld) new Notice(withheld, 10000);
  }
}
