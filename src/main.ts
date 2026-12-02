import { Notice, Plugin } from "obsidian";
import { DEFAULT_SETTINGS, loadSettings, type SideloaderSettings } from "./core/settings";
import { obsidianSecretStore, secretStorageAvailable } from "./vendor/kit-obsidian/secrets";
import { MemorySecretStore, type SecretStore } from "./vendor/code-kit/secrets";
import { SideloaderSettingTab } from "./obsidian/settings-tab";
import { obsidianHttp } from "./obsidian/http";
import { askInstallUrl, checkAllUpdates, checkUpdatesWithNotices, installFromUrl, reportFlowError, type FlowContext } from "./obsidian/flows";
import { t } from "./i18n/strings";
import { initPluginLanguage } from "./vendor/kit-obsidian/plugin-language";
import { openPluginSettings } from "./vendor/kit-obsidian/plugin-settings";
import { installUpdateOnShow } from "./vendor/kit-obsidian/settings_walker";
import type { HttpPort } from "./core/forge/types";

export default class AnySourceSideloaderPlugin extends Plugin {
  settings: SideloaderSettings = DEFAULT_SETTINGS;
  secretStore: SecretStore = new MemorySecretStore();
  private http: HttpPort = obsidianHttp();
  /** Referenz, um den Tab nach Ablaeufen ausserhalb der UI neu zeichnen zu lassen. */
  private settingsTab: SideloaderSettingTab | null = null;

  async onload(): Promise<void> {
    // PROF-OBS-07: die Sprache zuerst, vor allen Befehlen, Einstellungen und Notices.
    initPluginLanguage();
    this.settings = loadSettings(await this.loadData());
    // Form pruefen statt Existenz annehmen:
    this.secretStore = secretStorageAvailable(this.app) ? obsidianSecretStore(this.app) : new MemorySecretStore();
    this.http = obsidianHttp();
    this.settingsTab = new SideloaderSettingTab(this.app, this);
    this.addSettingTab(this.settingsTab);
    // Der Tab zeigt den Stand der Platte (installierte Plugins). Beim erneuten Zeigen liest Obsidian die Zeilenliste nicht von
    // selbst neu (Floor 1.15.1, ohne `display()`); ohne den Haken stuende dort nach einer Aenderung am Plugin-Ordner der alte Stand.
    this.register(installUpdateOnShow(this.settingsTab));

    // Kein eigener View mehr: Installation und Updates leben im Einstellungs-Tab — dem
    // Ort, an dem Obsidian Plugins ohnehin verwaltet. Das spart nicht nur eine Ansicht,
    // sondern das gesamte Karten-/Zeilen-CSS, das sie gebraucht hat (UI-STANDARD §5:
    // Sektionen ueber `setHeading()`, Zeilen ueber `Setting` — Typografie kommt vom Host).
    this.addCommand({
      id: "open-store",
      name: t("cmd.openStore"),
      callback: () => { openPluginSettings(this.app, this.manifest.id); },
    });
    this.addCommand({
      id: "check-updates",
      name: t("cmd.checkUpdates"),
      callback: () => { void this.runCheckUpdatesCommand(); },
    });
    // Task C1: "Install from URL" war dokumentiert, hatte aber keine Bedienung — ein
    // Command als einziger Einstieg (es gibt kein Ribbon-Icon; die Store-View ist aufgeloest, die Texte leben im Settings-Tab).
    this.addCommand({
      id: "install-from-url",
      name: t("cmd.installFromUrl"),
      callback: () => {
        void askInstallUrl(this.app)
          .then((url) => (url === null ? undefined : installFromUrl(this.flowContext(), url)))
          .catch(reportFlowError);
      },
    });

    if (this.settings.checkOnStartup) {
      this.app.workspace.onLayoutReady(() => {
        // Nach dem Layout, nicht im Ladepfad: ein Netzwerk-Roundtrip fuer jede Quelle
        // darf onload() nicht blockieren oder verzoegern. this.register() raeumt den Timer
        // beim Unload auf (Task M12) — sonst feuert er auf einen bereits entladenen Plugin-
        // Kontext, falls Obsidian zwischen onLayoutReady und den 5s deaktiviert/neu laedt.
        const timer = window.setTimeout(() => { void this.runStartupCheck(); }, 5000);
        this.register(() => window.clearTimeout(timer));
      });
    }
  }

  async saveSettings(): Promise<void> { await this.saveData(this.settings); }

  /** Oeffentlich, weil auch der Settings-Tab Ablaeufe ausloest (Update-Pruefung) —
   *  gebaut wird der Kontext weiterhin nur hier. */
  flowContext(): FlowContext {
    return {
      app: this.app,
      http: this.http,
      settings: this.settings,
      saveSettings: () => this.saveSettings(),
      secretStore: this.secretStore,
    };
  }

  private async runCheckUpdatesCommand(): Promise<void> {
    // Der Lade-Zustand klammert den Ablauf: gemessen dauert eine Pruefung mit 22 Plugins
    // 1,8 s gegen die eigene Forge und hochgerechnet 6,7 s gegen GitHub — ohne Anzeige
    // liest sich das als „habe ich den Knopf getroffen?".
    //
    // Bewusst im `finally`, damit ein Fehlschlag den Spinner nicht stehen laesst. Dass
    // hier eine DOM-Aenderung aus einem `finally` heraus passiert, ist gemessen
    // unbedenklich — eingefroren ist am 2026-09-01 ausschliesslich `setDisabled` in
    // dieser Position (2026-09-02 in sieben Laeufen isoliert, `docs/internal/SMOKE.md` § Freeze).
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
    if (results.length > 0) new Notice(t(results.length === 1 ? "notices.updatesAvailable.one" : "notices.updatesAvailable.many", results.length), 10000);
    // n === 0: bewusst still, keine Notice bei jedem Start (Brief: "n > 0 ? Notice : stumm").
  }
}
