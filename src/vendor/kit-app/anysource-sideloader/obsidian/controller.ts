// vendored from obsidian-kit@0.151.0, src/apps/anysource-sideloader/obsidian/controller.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Zustand und Verdrahtung der App: Einstellungen, Schlüsselbund, HTTP-Port, Befehle, Einstellungs-Tab und Startprüfung. Aus anysource-sideloader@0.7.0 `src/main.ts` gehoben (Welle 41). */
import { Notice, type Plugin } from "obsidian";
import { openPluginSettings } from "../../../kit-obsidian/plugin-settings";
import { obsidianSecretStore, secretStorageAvailable } from "../../../kit-obsidian/secrets";
import type { CliRegistration } from "../../../kit-obsidian/cli-actions";
import { installUpdateOnShow } from "../../../kit-obsidian/settings_walker";
import { MemorySecretStore, type SecretStore } from "../../../code-kit/secrets";
import type { HttpPort } from "../core/forge/types";
import { DEFAULT_SETTINGS, loadSettings, type SideloaderSettings } from "../core/settings";
import { t } from "../strings";
import { registerSideloaderCli } from "./cli";
import { askInstallUrl, checkAllUpdates, checkUpdatesWithNotices, installFromUrl, reportFlowError, type FlowContext } from "./flows";
import { obsidianHttp } from "./http";
import { SideloaderSettingTab, type SettingsHost } from "./settings-tab";

/** Wartezeit nach dem Layout, bevor die Startprüfung die Quellen anfragt. */
export const STARTUP_CHECK_DELAY_MS = 5000;

export class SideloaderController implements SettingsHost {
  settings: SideloaderSettings = DEFAULT_SETTINGS;
  secretStore: SecretStore = new MemorySecretStore();
  private http: HttpPort = obsidianHttp();
  /** Referenz, um den Tab nach Ablaeufen ausserhalb der UI neu zeichnen zu lassen. */
  private settingsTab: SideloaderSettingTab | null = null;
  /** Ergebnis der Anmeldung am Obsidian-CLI; unter 1.12.2 `available: false`. */
  cli!: CliRegistration;

  constructor(readonly plugin: Plugin) {}

  async load(): Promise<void> {
    const { plugin } = this;
    this.settings = loadSettings(await plugin.loadData());
    // Form pruefen statt Existenz annehmen:
    this.secretStore = secretStorageAvailable(plugin.app) ? obsidianSecretStore(plugin.app) : new MemorySecretStore();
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

  async saveSettings(): Promise<void> { await this.plugin.saveData(this.settings); }

  /** Zeichnet einen offenen Einstellungs-Tab neu, wenn sich der Stand ausserhalb der Oberfläche geändert hat (CLI). */
  redrawSettings(): void { this.settingsTab?.aktualisieren(); }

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
    const { results } = await checkAllUpdates(this.flowContext());
    this.settingsTab?.aktualisieren();
    // n === 0: bewusst still, keine Notice bei jedem Start.
    if (results.length > 0) new Notice(t(results.length === 1 ? "notices.updatesAvailable.one" : "notices.updatesAvailable.many", results.length), 10000);
  }
}
