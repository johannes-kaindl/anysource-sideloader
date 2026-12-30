// vendored from obsidian-kit@0.172.0, src/apps/anysource-sideloader/index.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** AnySource Sideloader als App im Kit: Plugins aus beliebigen Git-Forges (GitHub, Forgejo, Gitea, rohe URLs) installieren und aktuell halten, samt abonnierbaren Katalogen.
 *  Das Plugin im Repo trägt nur Manifest, `main.ts` (Klasse `extends Plugin`, ruft `mountAnysourceSideloader`) und `styles.css` (Kopie von `ANYSOURCE_SIDELOADER_CSS` aus `css.ts`; der Index re-exportiert sie nicht, sonst läge das CSS auch in `main.js`).
 *  Kein Export über das Haupt-Barrel; vendort wird `src/apps/anysource-sideloader/` über `tools/kit-sync` nach `src/vendor/kit-app/anysource-sideloader/`. */
import type { Plugin } from "obsidian";
import { initPluginLanguage } from "../../kit-obsidian/plugin-language";
import { SideloaderController } from "./obsidian/controller";
import { watchExternalSettings } from "../../kit-obsidian/external-settings";
import { START_OVER } from "./strings";

export { ANYSOURCE_SIDELOADER_STRINGS, ANYSOURCE_SIDELOADER_STRINGS_EN, ANYSOURCE_SIDELOADER_STRINGS_DE } from "./strings";
export { SideloaderController } from "./obsidian/controller";

/** Setzt die Sprache (PROF-OBS-07, vor allen Befehlen), lädt Einstellungen, registriert Befehle, Einstellungs-Tab und die Startprüfung.
 *  Rückgabe ist der Controller (Zustand und Abläufe) für Verdrahtungstest und GUI-Smoke. Aufrufort: `onload`. */
export async function mountAnysourceSideloader(plugin: Plugin): Promise<SideloaderController> {
  initPluginLanguage();
  const controller = new SideloaderController(plugin);
  // Vor dem ersten loadData: Sync vom anderen Gerät neu einlesen (Kit `external-settings`).
  const external = watchExternalSettings(plugin, () => controller.settings, (data) => controller.reloadSettings(data), { startOver: START_OVER });
  await external.start(() => controller.load());
  return controller;
}
