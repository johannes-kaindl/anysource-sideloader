// vendored from obsidian-kit@0.151.0, src/apps/anysource-sideloader/core/plan.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { ManagedPlugin, ReleasePin } from "./settings";
import type { ReleaseInfo } from "./forge/types";
import { compareVersions, isNewer } from "./version";
import { t } from "../strings";

export interface UpdateCheckResult {
  id: string;
  installed: string;
  available: string;
  notes: string;
}

/** Wogegen ein Release verglichen wird, um "neuer" zu sein: der Tag des installierten Release, ohne abweichenden Tag die Manifest-Version.
 *  Update-Prüfung, Release-Notes und CLI-Vorschau fragen hier. */
export function releaseBaseline(plugin: ManagedPlugin): string {
  return plugin.releaseTag ?? plugin.installedVersion;
}

export function planUpdates(plugins: ManagedPlugin[], latest: Map<string, ReleaseInfo>): UpdateCheckResult[] {
  const result: UpdateCheckResult[] = [];
  for (const plugin of plugins) {
    const release = latest.get(plugin.id);
    if (!release) continue;
    if (!isNewer(release.version, releaseBaseline(plugin))) continue;
    result.push({
      id: plugin.id,
      installed: plugin.installedVersion,
      available: release.version,
      notes: release.notes,
    });
  }
  return result;
}

/** Trägt das Ergebnis einer Prüfung ein, nur bei Plugins, deren Quelle geantwortet hat: eine tote Quelle nimmt ein früher gefundenes Update
 *  nicht zurück. Gibt die IDs zurück, deren Eintrag sich geändert hat. */
export function recordLatest(plugins: readonly ManagedPlugin[], latest: Map<string, ReleaseInfo>): string[] {
  const changed: string[] = [];
  for (const plugin of plugins) {
    const release = latest.get(plugin.id);
    if (!release) continue;
    const next = isNewer(release.version, releaseBaseline(plugin)) ? release.version : null;
    if (next !== plugin.availableVersion) changed.push(plugin.id);
    plugin.availableVersion = next;
  }
  return changed;
}

/** Liefert die Quelle unter derselben Version andere `main.js`-Bytes als beim letzten Installieren? `now` ist der Pin der gerade geladenen
 *  Dateien. Ohne Pin (alte Einträge, übernommene Plugins) oder bei anderer Version gibt es nichts zu vergleichen. Dialog und CLI-Vorschau fragen hier. */
export function releaseReplaced(known: ManagedPlugin | undefined, now: ReleasePin | undefined): boolean {
  return !!known?.pin && !!now && known.pin.version === now.version && known.pin.mainSha256 !== now.mainSha256;
}

/** Alle Releases, die NEUER sind als `installed` — neueste zuerst. Grundlage fuer die
 *  Update-Notes-Anzeige: bisher zeigte sie nur das zuletzt gefetchte Release, jetzt das
 *  ganze Versions-Delta seit der installierten Version (Quicktask 2026-09-12). */
export function releasesSince(installed: string, releases: ReleaseInfo[]): ReleaseInfo[] {
  return releases
    .filter((r) => isNewer(r.version, installed))
    .sort((a, b) => compareVersions(b.version, a.version));
}

/**
 * Fehlermeldungen eines Sammel-Laufs zu EINER Zeile zusammenfassen.
 *
 * Der Anlass ist konkret: bei einem Forge-Ausfall und zwanzig verwalteten Plugins stapelten
 * sich zwanzig Notices uebereinander — dieselbe Ursache, zwanzigmal, und die eigentliche
 * Meldung („x Updates verfuegbar") verschwand darunter. Ein Nutzer mit vielen Plugins wurde
 * also ausgerechnet dann zugeschuettet, wenn etwas kaputt war.
 *
 * Ein einzelner Fehler bleibt einzeln: dort ist die id die nuetzlichste Information.
 * Mehrere werden gezaehlt und mit dem ERSTEN Fall illustriert — die Ursache ist bei einem
 * Forge-Ausfall fuer alle dieselbe, und eine Liste aus zwanzig Zeilen liest niemand.
 */
export function fasseFehlerZusammen(
  fehler: ReadonlyArray<{ id: string; message: string }>,
): string | null {
  if (fehler.length === 0) return null;
  const erster = fehler[0];
  if (!erster) return null;
  if (fehler.length === 1) return t("notices.checkFailed", erster.id, erster.message);
  return t("notices.checkFailedMany", fehler.length, erster.id, erster.message);
}
