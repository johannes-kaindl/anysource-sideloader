// vendored from obsidian-kit@0.160.0, src/obsidian/plugin-installer.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Plugin-Dateien ablegen, lesen, entfernen und das Plugin schalten (Welle 48, D32). Vorlage: anysource-sideloader `obsidian/installer.ts`.
// Geschrieben und gelöscht wird nur `main.js`, `manifest.json`, `styles.css` unter `<configDir>/plugins/<gültige ID>/`.
// Ob der Nutzer das will, fragt der Aufrufer; hier wird nichts bestätigt.
// Fehlschlag beim Schreiben: die gesicherten Bytes werden zurückgeschrieben (Code `write`); scheitert auch das, kommt `write-partial` (`toPartialError`), dann steht ein Mischstand.
// Grenzen des Rückrollens (Review D32): ein hängender `styles.css`-Symlink des Nutzers gilt als „gab es nicht“ und wird entfernt; nach einer gescheiterten Erstinstallation kann ein leerer Ordner bleiben.
// Symlinks werden durchgereicht (`plugins/<id>` als Link nach außen: Schreiben und Löschen wirken im Ziel; der Installer legt selbst keinen an, der Dev-Build-Link hängt daran).
import type { App } from "obsidian";
import { ensureDir } from "../code-kit/ensure-dir";
import { errorMessage } from "../code-kit/error-message";
import { disablePlugin, enablePlugin, refreshPluginManifests, reloadPlugin, type PluginSelfGuard, type PluginSwitchResult } from "./plugin-host";
import { PluginFileError, parsePluginManifest, pluginFileError, pluginFolderPath, type PluginManifestData, type ToPluginError } from "../kit/plugin-manifest";

/** Schmaler Port ueber `app.vault.adapter` — testbar mit einem In-Memory-Fake, ohne echtes
 *  Obsidian. Die Methoden bilden genau den Ausschnitt der `DataAdapter`-API ab, den dieses
 *  Modul braucht. */
export interface VaultFilePort {
  mkdir(dir: string): Promise<void>;
  writeBinary(path: string, data: ArrayBuffer): Promise<void>;
  readBinary(path: string): Promise<ArrayBuffer>;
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
    readBinary: (path) => adapter.readBinary(path),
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

/** Die drei Code-Dateien, die geschrieben und entfernt werden. `data.json` (Nutzerdaten) gehört bewusst nicht dazu und bleibt beim Entfernen. */
const CODE_FILES = ["main.js", "manifest.json", "styles.css"];

/** Was geschrieben werden soll: die ID aus dem geprüften Manifest, die Dateien und das Prüfsummen-Urteil des Abrufs. */
export interface PluginPackage {
  manifest: { id: string };
  files: readonly { name: string; data: ArrayBuffer }[];
  checksums: "ok" | "mismatch" | "absent";
}

export async function writePluginFiles(
  port: VaultFilePort,
  configDir: string,
  fetched: PluginPackage,
  toError: ToPluginError = pluginFileError,
  toPartialError: (detail: string) => Error = (detail) => new PluginFileError("write-partial", detail),
): Promise<string> {
  // "mismatch" heißt: die Bytes sind nicht vertrauenswürdig, also wird nichts geschrieben.
  if (fetched.checksums === "mismatch") throw toError("checksum", fetched.manifest.id);
  const dir = pluginFolderPath(configDir, fetched.manifest.id, toError);
  // Allowlist über ALLE Namen, bevor die erste Datei entsteht: ein fremder Name (`../../…`) schriebe außerhalb des Plugin-Ordners,
  // und ein halb geschriebenes Plugin soll nicht zurückbleiben.
  const names = new Set<string>();
  for (const file of fetched.files) {
    if (!CODE_FILES.includes(file.name) || names.has(file.name)) throw toError("file-name", file.name);
    names.add(file.name);
  }
  // Obsidian führt ein Plugin unter der ID im Manifest, nicht unter dem Ordnernamen: ohne Übereinstimmung liefe fremder Code unter einer ID, die
  // `removePlugin` nicht trifft.
  const manifestFile = fetched.files.find((f) => f.name === "manifest.json");
  if (manifestFile === undefined || !names.has("main.js")) throw toError("manifest-mismatch", fetched.manifest.id);
  const written = parsePluginManifest(new TextDecoder().decode(manifestFile.data), toError);
  if (written.id !== fetched.manifest.id) throw toError("manifest-mismatch", written.id);
  await port.mkdir(dir);
  // Alte Bytes sichern, damit ein Abbruch keine gemischte Version zurücklässt; `manifest.json` kommt zuletzt.
  const ordered = [...fetched.files].sort((x, y) => Number(x.name === "manifest.json") - Number(y.name === "manifest.json"));
  const before = new Map<string, ArrayBuffer | null>();
  try {
    for (const file of ordered) {
      const path = `${dir}/${file.name}`;
      before.set(path, (await port.exists(path)) ? await port.readBinary(path) : null);
    }
    // Liefert das Paket keine `styles.css`, lüde Obsidian die alte weiter (sein eigener Installer löscht sie dann).
    if (!names.has("styles.css") && (await port.exists(`${dir}/styles.css`))) before.set(`${dir}/styles.css`, await port.readBinary(`${dir}/styles.css`));
  } catch (error) {
    throw toError("write", errorMessage(error)); // noch nichts geschrieben
  }
  const touched: string[] = [];
  const stale = `${dir}/styles.css`;
  try {
    for (const file of ordered) {
      const path = `${dir}/${file.name}`;
      // `manifest.json` kommt zuletzt: die veraltete `styles.css` geht vorher.
      if (file.name === "manifest.json" && !names.has("styles.css") && before.has(stale)) { touched.push(stale); await port.remove(stale); }
      touched.push(path);
      await port.writeBinary(path, file.data);
    }
  } catch (error) {
    const unrestored: string[] = [];
    for (const path of touched.reverse()) {
      const old = before.get(path);
      try {
        if (old === null || old === undefined) { if (await port.exists(path)) await port.remove(path); }
        else await port.writeBinary(path, old);
      } catch (rollback) {
        // Nur melden, wenn die Datei wirklich abweicht (schon das Schreiben kann gescheitert sein, ohne etwas zu ändern).
        if (!(await unchanged(port, path, old))) unrestored.push(`${path.slice(dir.length + 1)}: ${errorMessage(rollback)}`);
      }
    }
    if (unrestored.length > 0) throw toPartialError(`${errorMessage(error)}; not restored: ${unrestored.join(", ")}`);
    throw toError("write", errorMessage(error));
  }
  return dir;
}

/** Steht unter `path` noch genau `old` (`null`: nichts)? Lässt sich das nicht lesen, gilt: nein. */
async function unchanged(port: VaultFilePort, path: string, old: ArrayBuffer | null | undefined): Promise<boolean> {
  try {
    if (old === null || old === undefined) return !(await port.exists(path));
    const now = new Uint8Array(await port.readBinary(path));
    const want = new Uint8Array(old);
    return now.length === want.length && now.every((b, i) => b === want[i]);
  } catch { return false; }
}

export async function readInstalledManifest(
  port: VaultFilePort,
  configDir: string,
  id: string,
  toError: ToPluginError = pluginFileError,
): Promise<PluginManifestData | null> {
  const dir = pluginFolderPath(configDir, id, toError);
  const text = await port.readText(`${dir}/manifest.json`);
  if (text === null) return null;
  return parsePluginManifest(text, toError);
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

export async function removePlugin(port: VaultFilePort, configDir: string, id: string, toError: ToPluginError = pluginFileError): Promise<void> {
  const dir = pluginFolderPath(configDir, id, toError);
  for (const name of CODE_FILES) {
    const path = `${dir}/${name}`;
    if (await port.exists(path)) await port.remove(path);
  }
  // Ordner nur entfernen, wenn er jetzt leer ist (z.B. data.json bleibt liegen).
  if (await port.exists(dir)) await port.removeDirIfEmpty(dir);
}

// Schalten über `plugin-host`. Nur ein Scheitern (`failed`) und der Selbstschutz (`self`) werden zum Fehler; eine fehlende Plugin-Verwaltung bleibt still.
// `self` ist Pflicht: `[]` erlaubt einem Installer, sich selbst zu aktualisieren und zu entfernen (dann fragt er vorher).
function orThrow(result: PluginSwitchResult): void {
  if (!result.ok && (result.code === "failed" || result.code === "self")) throw new Error(result.message);
}

/** Nach einer Aktualisierung ein aktives Plugin neu laden (liest die Manifeste neu, ändert den gespeicherten Zustand nicht). */
export async function reloadPluginIfEnabled(app: App, id: string, self: PluginSelfGuard): Promise<void> {
  orThrow(await reloadPlugin(app, id, { self }));
}

/** Vor dem Löschen der Dateien: das Plugin entladen und aus den aktiven Plugins nehmen (`community-plugins.json`). */
export async function disableAndForgetPlugin(app: App, id: string, self: PluginSelfGuard): Promise<void> {
  orThrow(await disablePlugin(app, id, { self, persist: true }));
}

/** Nach dem Löschen: Obsidian die Manifeste neu lesen lassen, sonst führt die Plugin-Liste das gelöschte Plugin bis zum Neustart. */
export async function reloadManifests(app: App): Promise<void> {
  orThrow(await refreshPluginManifests(app));
}

/** Einschalten und speichern: erst die Manifeste neu lesen, sonst kennt Obsidian die eben abgelegten Dateien nicht. */
export async function enableInstalledPlugin(app: App, id: string, self: PluginSelfGuard): Promise<void> {
  await reloadManifests(app);
  orThrow(await enablePlugin(app, id, { self, persist: true }));
}
