// vendored from obsidian-kit@0.149.0, src/apps/anysource-sideloader/obsidian/installer.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { App } from "obsidian";
import { ensureDir } from "../../../code-kit/ensure-dir";
import { parsePluginManifest, pluginDir, type PluginManifestData } from "../core/install";
import type { FetchedPlugin } from "../core/source";
import { t } from "../strings";

/** Schmaler Port ueber `app.vault.adapter` — testbar mit einem In-Memory-Fake, ohne echtes
 *  Obsidian. Die Methoden bilden genau den Ausschnitt der `DataAdapter`-API ab, den dieses
 *  Modul braucht. */
export interface VaultFilePort {
  mkdir(dir: string): Promise<void>;
  writeBinary(path: string, data: ArrayBuffer): Promise<void>;
  exists(path: string): Promise<boolean>;
  /** Löscht eine Datei. Für Ordner nicht brauchbar: Obsidian ruft `unlink` und wirft EPERM. */
  remove(path: string): Promise<void>;
  /** Entfernt den Ordner, wenn nichts darin liegt; sonst bleibt er stehen. */
  removeDirIfEmpty(dir: string): Promise<void>;
  readText(path: string): Promise<string | null>;
}

export function adapterFilePort(app: App): VaultFilePort {
  const adapter = app.vault.adapter;
  return {
    // Kit-`ensureDir`: legt fehlende Eltern mit an. Nicht `ensureVaultFolder`: das gliche Groß-/Kleinschreibung an einen vorhandenen
    // Ordner an, der Überschreib-Guard in `installFromUrl` hat aber nach genau diesem Pfad gefragt (auf einem Dateisystem, das
    // Schreibungen unterscheidet, schriebe das Plugin sonst ungefragt in einen anderen Ordner).
    mkdir: (dir) => ensureDir({ exists: (p) => adapter.exists(p), mkdir: (p) => adapter.mkdir(p) }, dir),
    writeBinary: (path, data) => adapter.writeBinary(path, data),
    exists: (path) => adapter.exists(path),
    remove: (path) => adapter.remove(path),
    async removeDirIfEmpty(dir) {
      const { files, folders } = await adapter.list(dir);
      // `recursive: true` auch für den leeren Ordner: ohne wirft Obsidian am Desktop EISDIR. Die Prüfung davor ist der Schutz.
      if (files.length === 0 && folders.length === 0) await adapter.rmdir(dir, true);
    },
    async readText(path) {
      if (!(await adapter.exists(path))) return null;
      return adapter.read(path);
    },
  };
}

/** Die drei Code-Dateien, die ein Sideload schreibt/entfernt. `data.json` (Nutzerdaten)
 *  gehoert bewusst NICHT dazu — die bleiben bei einer Deinstallation erhalten. */
const CODE_FILES = ["main.js", "manifest.json", "styles.css"];

export async function writePluginFiles(
  port: VaultFilePort,
  configDir: string,
  fetched: FetchedPlugin,
): Promise<string> {
  // Durchsetzung aus Task 8: "mismatch" heisst, die Bytes in `fetched.files` sind NICHT
  // geprueft vertrauenswuerdig — hier wird verweigert, statt sie auf Platte zu schreiben.
  if (fetched.checksums === "mismatch") {
    throw new Error(
      t("errors.checksumVerificationFailed", fetched.manifest.id),
    );
  }
  const dir = pluginDir(configDir, fetched.manifest.id);
  await port.mkdir(dir);
  for (const file of fetched.files) {
    // Task M11: `fetched.files` traegt Namen, wie sie im Release-Asset stehen — ohne
    // Allowlist koennte ein Release ausserhalb der drei Code-Dateien z.B. einen
    // Pfad-Traversal-Namen (`../../…`) einschleusen und ausserhalb des Plugin-Ordners
    // schreiben. `fetchPluginFiles` laedt heute nur main.js/manifest.json/styles.css,
    // aber der Schreib-Pfad verlaesst sich hier nicht darauf, sondern erzwingt es selbst.
    if (!CODE_FILES.includes(file.name)) {
      throw new Error(t("errors.unexpectedFileName", file.name));
    }
    await port.writeBinary(`${dir}/${file.name}`, file.data);
  }
  return dir;
}

export async function readInstalledManifest(
  port: VaultFilePort,
  configDir: string,
  id: string,
): Promise<PluginManifestData | null> {
  const dir = pluginDir(configDir, id);
  const text = await port.readText(`${dir}/manifest.json`);
  if (text === null) return null;
  return parsePluginManifest(text);
}

/** Was unter dem Plugin-Ordner wirklich liegt: `present` mit Version, `missing` ohne `manifest.json`, `unreadable`, wenn das Manifest nicht
 *  gelesen oder nicht verstanden wird. Wirft nicht. Einstellungs-Tab und CLI-Aktion `list` rufen beide hier. */
export type DiskState = { state: "present"; version: string } | { state: "missing" | "unreadable"; version: null };

export async function readDiskState(port: VaultFilePort, configDir: string, id: string): Promise<DiskState> {
  try {
    const manifest = await readInstalledManifest(port, configDir, id);
    return manifest ? { state: "present", version: manifest.version } : { state: "missing", version: null };
  } catch {
    return { state: "unreadable", version: null };
  }
}

export async function removePlugin(port: VaultFilePort, configDir: string, id: string): Promise<void> {
  const dir = pluginDir(configDir, id);
  for (const name of CODE_FILES) {
    const path = `${dir}/${name}`;
    if (await port.exists(path)) await port.remove(path);
  }
  // Ordner nur entfernen, wenn er jetzt leer ist (z.B. data.json bleibt liegen).
  if (await port.exists(dir)) await port.removeDirIfEmpty(dir);
}

// `app.plugins` ist nicht in `obsidian.d.ts` deklariert — Zugriff ueber ein schmales lokales
// Interface, bewusst as-any (BRAT-erprobte, undokumentierte API). Vor jedem Aufruf ein
// `typeof === "function"`-Feature-Check (REGISTRY-Regel „Form pruefen, nicht Existenz").
interface PluginManager {
  enabledPlugins: Set<string>;
  enablePluginAndSave(id: string): Promise<void>;
  disablePlugin(id: string): Promise<void>;
  disablePluginAndSave(id: string): Promise<void>;
  enablePlugin(id: string): Promise<void>;
  loadManifests(): Promise<void>;
}

function pluginManager(app: App): PluginManager | null {
  const manager = (app as unknown as { plugins?: PluginManager }).plugins;
  return manager && typeof manager === "object" ? manager : null;
}

export async function reloadIfEnabled(app: App, id: string): Promise<void> {
  const manager = pluginManager(app);
  if (!manager) return;
  const isEnabled = manager.enabledPlugins instanceof Set && manager.enabledPlugins.has(id);
  if (!isEnabled) return;
  if (typeof manager.loadManifests === "function") await manager.loadManifests();
  if (typeof manager.disablePlugin === "function") await manager.disablePlugin(id);
  if (typeof manager.enablePlugin === "function") await manager.enablePlugin(id);
}

/** Vor dem Löschen der Dateien: das Plugin entladen und aus den aktiven Plugins nehmen (`community-plugins.json`). */
export async function disableAndForget(app: App, id: string): Promise<void> {
  const manager = pluginManager(app);
  if (manager && typeof manager.disablePluginAndSave === "function") await manager.disablePluginAndSave(id);
}

/** Nach dem Löschen: Obsidian die Manifeste neu lesen lassen, sonst führt die Plugin-Liste das gelöschte Plugin bis zum Neustart. */
export async function refreshManifests(app: App): Promise<void> {
  const manager = pluginManager(app);
  if (manager && typeof manager.loadManifests === "function") await manager.loadManifests();
}

export async function enablePlugin(app: App, id: string): Promise<void> {
  const manager = pluginManager(app);
  if (!manager) return;
  if (typeof manager.enablePluginAndSave === "function") await manager.enablePluginAndSave(id);
}
