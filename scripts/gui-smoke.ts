/**
 * GUI-Smoke-Treiber — fährt die Checkliste aus `docs/internal/SMOKE.md` gegen ein **laufendes**
 * Obsidian statt von Hand (CORE-TEST-02 b).
 *
 * Was er prüft, das die vitest-Suite strukturell nicht kann: den echten `requestUrl`-
 * Transport (Redirects, Header-Weitergabe), echtes Modal- und Hub-DOM, echte Mausklicks,
 * den echten Schreibweg nach `.obsidian/plugins/`, den echten Plugin-Lebenszyklus.
 *
 * ## Die Gegenstelle ist lokal
 *
 * `scripts/forge-server.ts` startet drei HTTP-Server auf 127.0.0.1 (Gitea-artige Forge,
 * ein Host ohne API für den Raw-Pfad, ein fremder Host für den Cross-Host-Redirect). Der
 * Lauf braucht damit **kein Netz und kein Token** — und kann zwei Dinge herstellen, die
 * an einer echten Forge nicht herstellbar sind: einen 303 auf dem Raw-Pfad und einen
 * Redirect über eine Host-Grenze. Beides sind die Pflicht-Messpunkte aus dem
 * Final-Review (Abschnitt F).
 *
 * Abschnitt `L` fährt zusätzlich gegen die echte Forge und ist der einzige netzabhängige
 * Teil; ohne Netz meldet er `übersprungen`, nicht rot.
 *
 * ## Voraussetzung: eine Zweitinstanz, nie die reguläre
 *
 * Der Treiber hat keinen Standardport. Die reguläre Instanz (9222) gehört den Sessions, die an ihr
 * hängen; ein `quit` oder `Page.reload` dort zerstört deren Zustand. Gefahren wird gegen eine
 * Zweitinstanz mit eigenem Profil und eigenem Port (Dach-AGENTS § Staging-Vaults):
 *
 * Lauf: `tools/obsidian-cdp/messlauf.sh` (Dach, README § Messlauf in einem Aufruf) startet die Zweitinstanz, hält den Lock (`--exclusive focus`, davor, mit `export`)
 * und räumt auf; das Rezept steht nur dort. Für diesen Treiber: `REPO=anysource-sideloader`.
 *
 * Weitere Läufe (als `SMOKE_ARGS`):
 *   --section transport --keep
 *   --ohne-netz   # Abschnitt L bewusst abwählen
 *   --ohne-cli    # W5 (CLI-Handler) bewusst abwählen
 *   --alt <ordner>  # Ordner mit dem Build der veröffentlichten Fassung (main.js, manifest.json, styles.css), für Z3
 *
 * Abschnitt `Z` (`--section zugang`): Z1 entfernt einen Host über den Papierkorb und liest danach den Schlüsselbund des
 * Profils; Z2 liest den Install-Dialog eines Release, dessen Prüfsummen-Datei eine Datei nicht nennt; Z3 ist die Übernahme:
 * veröffentlichte Fassung in denselben Vault, je Host ein erfundener Token über die Einstellungszeile, dann der neue Build
 * zurück und ein Abruf ohne neue Eingabe. Ohne `--alt` ist Z3 übersprungen.
 *
 * Besonderheiten dieses Treibers (aus dem früheren Rezept übernommen):
 *   Setup (`--setup`): Staging-Vault aus fixtures/vault/
 *
 * Vertrauensdialog und Restricted Mode des frischen Profils erledigt `bereiteInstanzVor`.
 * `STAGING_VAULTS_DIR` muss gesetzt sein — der Ort steht in der Umgebung, nie hier im Code.
 *
 * ## Bilanz
 *
 * Vier Zustände nach CORE-TEST-19 (grün · rot · übersprungen · nichts gemessen), Nenner ist die
 * Soll-Liste `PUNKTE_JE_SEKTION`. Exit 1 bei rot oder nichts gemessen, Exit 2 bei Abbruch.
 * Abschnitt L braucht das Netz: ohne Netz ist er „nichts gemessen“, mit `--ohne-netz` bewusst übersprungen.
 *
 * ⚠️ Chromium drosselt das Rendering nicht-fokussierter Fenster: ohne Fokus bleibt der
 * DOM der Ansicht leer und man debuggt ein Phantom (CORE-TEST-02).
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Die CDP-Brücke liegt seit 2026-08-16 zentral im Dach (tools/obsidian-cdp/) und wird
// importiert, nicht vendored. Fehlt das Dach (fremder Checkout), bricht esbuild beim
// Auflösen ab — das ist die gewollte Meldung. Was ihr fehlt, wird DORT ergänzt.
import { capture } from "../../../tools/obsidian-cdp/shot.js";
import { createBilanz, parseArgs, runDriver, Vorbedingung } from "../../../tools/obsidian-cdp/bilanz.js";
import {
  type Cdp,
  attachTo,
  beimAbbruch,
  bereiteInstanzVor,
  clearNotices,
  clickReal,
  closeExtraLeaves,
  istAbgebrochen,
  notices,
  pollUntil,
  releaseAlwaysOnTop,
  requireVisible,
  schliesseEinstellungen,
} from "../../../tools/obsidian-cdp/cdp.js";
import { istZerstoerendJs } from "../../../tools/obsidian-cdp/knoepfe.js";
import { buildVault, requireEigenerBuild, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";
import {
  OWNER,
  REPOS,
  TARGET_PLUGIN_ID,
  TARGET_PLUGIN_NAME,
  startForge,
  type RunningForge,
} from "./forge-server.js";

const PLUGIN_ID = "anysource-sideloader";
/** View-Registrierungs-Key aus `src/obsidian/store-view.ts` — zufällig gleich der
 *  Plugin-id, aber eine eigene Konstante: die beiden dürfen auseinanderlaufen. */
const VIEW_TYPE = "anysource-sideloader";
const REPO_NAME = "anysource-sideloader";
/** npm-Scripts laufen im Repo-Root. */
const REPO_ROOT = process.cwd();
const FIXTURE_DIR = join(REPO_ROOT, "fixtures/vault");

/** Pfad des Plugin-Ordners, den der Smoke im Staging-Vault anlegt und wieder entfernt. */
const targetDir = (configDir: string): string => `${configDir}/plugins/${TARGET_PLUGIN_ID}`;

// --- Protokoll ---------------------------------------------------------------

/** Soll-Liste aller Prüfpunkte je Sektion — der Nenner der Bilanz (CORE-TEST-19). Ein Punkt, der nie
 *  aufgezeichnet wird, zählt als „nichts gemessen“, nie als grün. */
const PUNKTE_JE_SEKTION = {
  sektionen: [
    "A1 alle fuenf Sektionen sind gezeichnet",
    "A2 keine selbstgebauten Ueberschriften (§5: setHeading statt <h3>)",
    "A3 Updates ohne verwaltete Plugins sagt, dass nichts verfolgt wird",
    "A4 Installed zeigt seinen Empty-State sichtbar",
    "A5 Browse ohne Katalog nennt den Ausweg",
  ],
  katalog: [
    "C1 Katalog geladen: beide Eintraege stehen als Zeilen im Tab",
    "C2 ein nicht installierter Eintrag bietet „Install“",
    "C3 HTTP-Quelle warnt vor unverschluesseltem Transport",
    "C4 Install-Confirm nennt Quelle, id und Version",
    "C5 „Cancel“ bricht wirklich ab — nichts geschrieben, nichts registriert",
    "C6 Install schreibt die Dateien und meldet es",
    "C7 Enable-Confirm erscheint, „Later“ aktiviert nichts",
    "C8 Installed-Zeile zeigt Version, Host und Status is-ok",
    "C9 „Check“ findet 1.1.0 — die Zeile bietet den Update-CTA statt eines Warn-Indikators",
    "C13 der Zeilen-CTA oeffnet denselben Confirm — „Cancel“ schreibt nichts",
    "C10 Updates-Sektion fuehrt das Plugin mit „alt → neu“",
    "C11 Update-Confirm nennt „1.0.0 → 1.1.0“ und schreibt die neue Version",
    "C12 Remove: destruktiv markiert, Code weg, data.json bleibt",
  ],
  adoption: [
    "G1 installiertes, nicht verwaltetes Plugin wird als solches erkannt",
    "G2 „Alle verwalten“ erscheint und nennt die Anzahl",
    "G3 „Verwalten“ traegt es mit der Version VON DER PLATTE ein",
    "G4 der Pruef-Knopf findet den Rueckstand des uebernommenen Plugins",
    "G5 die Katalog-Zeile zeigt installiert + verfuegbar statt „Install“",
  ],
  url: [
    "D1 Befehl „Install plugin from URL“ öffnet ein Modal mit Eingabefeld",
    "D2 unbrauchbare Adresse meldet „no supported source“, ohne etwas zu schreiben",
    "D3 fremder Plugin-Ordner: destruktives Overwrite-Confirm, das die id nennt",
    "D4 Abbruch am Overwrite-Confirm lässt das fremde Plugin unangetastet",
    "D5 falsche Prüfsumme bricht ab, bevor irgendetwas geschrieben wird",
    "D6 Release ohne checksums.sha256 sagt das im Confirm",
  ],
  settings: [
    "E1 alle drei Einstellungen sind gezeichnet",
    "E10 die Hilfe-Zeile steht als erste Zeile im Tab, mit „Open documentation“ und Icon-Knopf",
    "E2 „Subscribed catalogs“ ist bedienbar (Knopf „Add catalog URL“)",
    "E3 „Connection“ ist bedienbar (Host-Feld + „Add host“)",
    "E4 „Add catalog URL“ trägt den Katalog in die Einstellungen ein",
    "E5 Token-Host normalisiert (nur host:port), Zeile ohne Klartext-Token",
    "E11 die Überschrift „Browse catalogs“ steht sichtbar über der Katalog-Suche",
    "E12 die Token-Zeile ist die Geheimnis-Zeile (verdecktes Feld, Zeigen-Knopf, Papierkorb)",
    "E13 ein frueher gewaehlter Schluesselbund-Eintrag wird nach dem Update weiter gelesen (kopiert, nicht geloescht)",
    "E14 je Token-Host steht der Schalter „Allow unencrypted on the home network“, ab Werk aus",
    "E7 der Klick auf „Check now“ friert die App nicht ein",
    "E8 „Check now“ zeigt waehrend des Laufs einen bewegten is-checking-Indikator und raeumt ihn wieder ab",
    "E6 Toggle „Check on startup“ landet in data.json, nicht nur im Speicher",
    "E9 ein Neuzeichnen waehrend der Eingabe verwirft weder Wert noch Fokus, Cursorposition oder Scrollstand",
  ],
  transport: [
    "F1 requestUrl folgt dem 303 der Gitea/Forgejo-Raw-Form (Pflicht-Messpunkt)",
    "F2 Cross-Host-Redirect ist für 303 UND 302 gemessen worden",
  ],
  w48: [
    "W1 Token geht an die Forge, nicht an den fremden Host (303 und 302, Weg der Installation)",
    "W2 „Aktivieren“ direkt nach der Erstinstallation schaltet das Plugin ohne Neustart ein",
    "W3 Prüfsummen-Datei gelistet, aber nicht ladbar: Installation bricht mit Meldung ab, nichts geschrieben",
    "W4 Prüfsummen in Großbuchstaben werden angenommen",
    "W6 zweite Quelle mit bekannter id warnt vor dem Quellentausch; Abbrechen ändert nichts",
    "W5 CLI outdated, release-notes, preview-update laufen gegen die Dummy-Forge",
  ],
  zugang: [
    "Z1 „Host entfernen“: die Rückfrage nennt das Löschen des gespeicherten Tokens, danach ist der Schlüsselbund-Eintrag leer",
    "Z2 Prüfsummen-Datei ohne Zeile für eine Datei: der Install-Dialog nennt die Datei",
    "Z3 Token je Host aus der veröffentlichten Fassung: die neue Fassung sendet ihn ohne neue Eingabe",
  ],
  live: [
    "L1 Gitea-API der echten Forge antwortet in erwarteter Form",
    "L2 Raw-Form der echten Forgejo-Instanz liefert über requestUrl den Katalog",
  ],
} as const;

const PUNKT_REST = "Kein liegen gebliebener Smoke-Zielordner aus einem abgebrochenen frueheren Lauf" as const;

/** Die Sektionen, die dieser Lauf fährt. Mit `--section` schrumpft der Nenner mit — sonst zählte jeder
 *  nicht gefahrene Punkt als „nichts gemessen“. */
const SEKTION_ARG = parseArgs(process.argv.slice(2)).value("section");
/** `--bilder <ordner>`: Bilder der Katalog-Ueberschrift und der Token-Zeile zum Selbstansehen. */
const BILDER_ARG = parseArgs(process.argv.slice(2)).value("bilder");
const PUNKTE_ALLE = [
  PUNKT_REST,
  ...Object.values(PUNKTE_JE_SEKTION).flat(),
] as const;
const PUNKTE: typeof PUNKTE_ALLE = SEKTION_ARG
  ? ([
      PUNKT_REST, // läuft in jedem Lauf, vor den Sektionen
      ...((PUNKTE_JE_SEKTION as Record<string, readonly string[]>)[SEKTION_ARG] ?? []),
    ] as unknown as typeof PUNKTE_ALLE)
  : PUNKTE_ALLE;

const bilanz = createBilanz({ punkte: PUNKTE });
const check = bilanz.record;
const unmeasured = bilanz.unmeasured;

/** Eine reine Messung ohne Soll-Wert (Abschnitt F). Sie ist kein Prüfpunkt und steht nicht im Nenner: das
 *  Ergebnis IST das Ergebnis. Rot oder „nichts gemessen“ wird der zugehörige Prüfpunkt nur, wenn gar nichts
 *  messbar war — „Prüfpunkt kennt nur einen richtigen Ausgang“ (Skill-Falle). */
function measured(name: string, value: string): void {
  console.log(`  ◆ ${name} — gemessen: ${value}`);
}

// --- Renderer-Helfer ---------------------------------------------------------

/** Ausdruck, der auf dem Container der Store-View auswertet. Immer über die View-Instanz,
 *  nie über `document.querySelector`: eine nackte Obsidian-Klasse träfe bei mehreren
 *  offenen Blättern (oder einem fremden Plugin) das falsche Element — grün am Falschen. */
const inView = (body: string): string => `
  const leaf = app.workspace.getLeavesOfType(${JSON.stringify(VIEW_TYPE)})[0];
  const view = leaf?.view;
  if (!view || !view.containerEl) return null;
  const root = view.containerEl;
  ${body}
`;

/** Die Store-View öffnen — über den registrierten Befehl, nicht über die Methode.
 *  Die Registrierung ist Teil dessen, was hier geprüft wird. */
async function openStore(cdp: Cdp): Promise<boolean> {
  await cdp.evaluate(`
    app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:open-store`)});
    await new Promise((r) => setTimeout(r, 400));
    return true;
  `);
  const ready = await pollUntil<boolean>(
    cdp,
    inView(`return Boolean(root.querySelector(".okit-hub-root .okit-hub-tabs"));`),
    12_000,
    250,
  );
  return ready === true;
}

/** View schließen und neu öffnen. Der einzige Weg von außen, ein Panel nach einer
 *  Settings-Änderung neu zeichnen zu lassen: `HubController.refreshActive()` ist nicht
 *  exportiert, und die Panels rendern nur in `onShow`. */
async function reopenStore(cdp: Cdp): Promise<boolean> {
  await cdp.evaluate(`
    for (const leaf of app.workspace.getLeavesOfType(${JSON.stringify(VIEW_TYPE)})) leaf.detach();
    await new Promise((r) => setTimeout(r, 300));
    return true;
  `);
  return openStore(cdp);
}

/** Sichtbarer Text eines Panels — `getClientRects()`, nicht `querySelector`.
 *  Der Hub versteckt Panels per `is-hidden`, sie bleiben also im DOM stehen; ein
 *  Existenz-Test wäre für jedes Panel gleichzeitig wahr. */
async function panelText(cdp: Cdp, tab: string): Promise<{ visible: boolean; text: string } | null> {
  return cdp.evaluate<{ visible: boolean; text: string } | null>(
    inView(`
      const panel = root.querySelector('.okit-hub-panel[data-tab="${tab}"]');
      if (!panel) return null;
      return { visible: panel.getClientRects().length > 0, text: panel.textContent.trim() };
    `),
  );
}

async function clickTab(cdp: Cdp, tab: string): Promise<boolean> {
  const expr = `(() => {
    const leaf = app.workspace.getLeavesOfType(${JSON.stringify(VIEW_TYPE)})[0];
    return leaf?.view?.containerEl?.querySelector('.okit-hub-tab[data-tab="${tab}"]') ?? null;
  })()`;
  // 150 ms halten: der Klick löst ein Neuzeichnen des Panels aus, und ein Null-Klick
  // kann in der neu gebauten Ansicht landen (Brücken-Doku zu `clickReal`).
  const ok = await clickReal(cdp, expr, 150);
  if (!ok) return false;
  const shown = await pollUntil<boolean>(
    cdp,
    inView(`
      const p = root.querySelector('.okit-hub-panel[data-tab="${tab}"]');
      return Boolean(p && p.getClientRects().length > 0);
    `),
    8000,
    200,
  );
  return shown === true;
}

interface ModalInfo {
  title: string;
  text: string;
  buttons: string[];
  /** Beschriftungen der destruktiv markierten Knöpfe. */
  destructive: string[];
  /** Alle Klassen aller Knöpfe, `Label: klasse klasse`. Steht im Detail-Text jedes roten
   *  Punkts: ein Prüfpunkt, der nur „destruktiv: false“ meldet, verschweigt, was
   *  stattdessen dastand — und genau daran hing der erste Lauf (CORE-TEST-14). */
  buttonClasses: string[];
}

/** Welche Klasse ein zerstörender Knopf trägt, hängt von Obsidian-Version und Aufrufer ab (Kit `applyDestructive`: ab 1.13 `setDestructive()`, darunter `mod-warning`);
 *  die Menge der richtigen Ausgänge steht zentral in `tools/obsidian-cdp/knoepfe.ts` (`istZerstoerendJs`). Falsch ist nur ein Knopf ohne jede Markierung. */

/** Das oberste offene Modal. Obsidian-Modals sind global (`.modal-container`) — das ist
 *  eine fremde Klasse, also wird vor jeder auslösenden Aktion `closeModals()` gefahren
 *  und danach gezielt auf ein NEUES Modal gewartet. */
async function currentModal(cdp: Cdp): Promise<ModalInfo | null> {
  return cdp.evaluate<ModalInfo | null>(`
    const containers = [...document.querySelectorAll(".modal-container")];
    const last = containers[containers.length - 1];
    const modal = last?.querySelector(".modal");
    if (!modal) return null;
    const btns = [...modal.querySelectorAll("button")];
    return {
      title: modal.querySelector(".modal-title")?.textContent?.trim() ?? "",
      text: modal.querySelector(".modal-content")?.textContent?.trim() ?? modal.textContent.trim(),
      buttons: btns.map((b) => b.textContent.trim()),
      destructive: btns.filter((b) => ${istZerstoerendJs("b")}).map((b) => b.textContent.trim()),
      buttonClasses: btns.map((b) => b.textContent.trim() + ": " + ([...b.classList].join(" ") || "(keine Klasse)")),
    };
  `);
}

/** Auf ein Modal warten, dessen Beschriftungen einen bestimmten Knopf enthalten.
 *  Auf den KNOPF zu warten und nicht nur auf „irgendein Modal“ ist der Unterschied
 *  zwischen „der erwartete Dialog steht“ und „irgendein Dialog steht“. */
async function waitForModal(cdp: Cdp, button: string, timeoutMs = 20_000): Promise<ModalInfo | null> {
  return pollUntil<ModalInfo>(
    cdp,
    `
      const containers = [...document.querySelectorAll(".modal-container")];
      const last = containers[containers.length - 1];
      const modal = last?.querySelector(".modal");
      if (!modal) return null;
      const btns = [...modal.querySelectorAll("button")];
      const labels = btns.map((b) => b.textContent.trim());
      if (!labels.includes(${JSON.stringify(button)})) return null;
        return {
        title: modal.querySelector(".modal-title")?.textContent?.trim() ?? "",
        text: modal.querySelector(".modal-content")?.textContent?.trim() ?? modal.textContent.trim(),
        buttons: labels,
        destructive: btns.filter((b) => ${istZerstoerendJs("b")}).map((b) => b.textContent.trim()),
        buttonClasses: btns.map((b) => b.textContent.trim() + ": " + ([...b.classList].join(" ") || "(keine Klasse)")),
      };
    `,
    timeoutMs,
    250,
  );
}

/**
 * Einen Knopf im obersten Modal klicken — und warten, bis dieses Modal WEG ist.
 *
 * Das Warten ist der eigentliche Punkt. Der Install-Pfad reiht bis zu drei Confirms
 * hintereinander, die dieselben Knopf-Beschriftungen tragen („Cancel“/„Install“): ein
 * `waitForModal("Install")` unmittelbar nach dem Klick träfe sonst mit hoher
 * Wahrscheinlichkeit noch das ALTE Modal und wäre grün, ohne dass der erwartete Dialog
 * je erschienen ist. Gewartet wird auf das Verschwinden, nicht auf eine Frist — eine
 * feste Wartezeit ist genau der sporadisch-rote Prüfpunkt, den der Skill beschreibt.
 */
async function clickModalButton(cdp: Cdp, label: string): Promise<boolean> {
  const vorher = await cdp.evaluate<number>(`return document.querySelectorAll(".modal-container").length;`);
  const expr = `(() => {
    const containers = [...document.querySelectorAll(".modal-container")];
    const modal = containers[containers.length - 1]?.querySelector(".modal");
    if (!modal) return null;
    return [...modal.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)}) ?? null;
  })()`;
  const ok = await clickReal(cdp, expr, 120);
  if (!ok) return false;
  const zu = await pollUntil<boolean>(
    cdp,
    `return document.querySelectorAll(".modal-container").length < ${vorher} ? true : null;`,
    5000,
    150,
  );
  return zu === true;
}

/** Alle offenen Modals schließen. Vor jeder Aktion, die ein Modal erwartet: ein
 *  stehengebliebenes Modal aus dem Schritt davor sähe aus wie das erwartete. */
async function closeModals(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`
    for (const c of document.querySelectorAll(".modal-container")) c.remove();
    await new Promise((r) => setTimeout(r, ${istAbgebrochen() ? 0 : 150}));
    return true;
  `);
}

/** Auf eine Notice warten, die `needle` enthält — und bei Zeitablauf zurückgeben, was
 *  stattdessen dastand. Ein roter Punkt, der nur „keine Notice“ sagt, verschweigt die
 *  Antwort des Prüflings (CORE-TEST-14). */
async function waitForNotice(cdp: Cdp, needle: string, timeoutMs = 20_000): Promise<string> {
  const hit = await pollUntil<string>(
    cdp,
    `
      const docs = new Set([document]);
      if (typeof activeDocument !== "undefined" && activeDocument) docs.add(activeDocument);
      const texte = [];
      for (const d of docs) for (const n of d.querySelectorAll(".notice")) texte.push(n.textContent.trim());
      const alle = texte.join(" | ");
      return alle.includes(${JSON.stringify(needle)}) ? alle : null;
    `,
    timeoutMs,
    250,
  );
  if (hit !== null) return hit;
  // Nichts Passendes gefunden: zurueckgegeben wird, was STATTDESSEN dastand — ein roter
  // Punkt, der nur „keine Notice“ meldet, verschweigt die Antwort des Prueflings.
  return (await notices(cdp)) || "(keine Notice)";
}

interface SettingsSnapshot {
  catalogs: string[];
  plugins: Array<{ id: string; installedVersion: string; availableVersion: string | null }>;
  hostSecrets: Record<string, string>;
  checkOnStartup: boolean;
}

async function readSettings(cdp: Cdp): Promise<SettingsSnapshot> {
  return cdp.evaluate<SettingsSnapshot>(`
    const s = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings;
    return {
      catalogs: s.catalogs.slice(),
      plugins: s.plugins.map((p) => ({ id: p.id, installedVersion: p.installedVersion, availableVersion: p.availableVersion })),
      hostSecrets: JSON.parse(JSON.stringify(s.hostSecrets)),
      checkOnStartup: s.checkOnStartup,
    };
  `);
}

/**
 * Settings des Prüflings setzen, persistieren **und den Settings-Tab neu aufbauen**.
 *
 * Das Neuaufbauen ist nicht Kosmetik: Obsidian ruft `getSettingDefinitions()` **einmal bei
 * der Registrierung** und cacht das Ergebnis (gemessen 2026-09-01). Eine Änderung von außen
 * — und genau das tut ein Treiber — erreicht den gezeichneten Tab deshalb nicht. Ohne diesen
 * Schritt maß der erste Lauf des umgebauten Smoke einen Zustand von vorher: bei leerer
 * Abo-Liste standen noch 22 Katalog-Einträge in der Sektion.
 *
 * ⚠️ Das ist ein Messartefakt, kein Produktdefekt: im echten Ablauf ändert der Nutzer die
 * Einstellungen *durch* die UI, und die ruft ihr `refresh()` selbst. Wer den Unterschied
 * nicht macht, repariert am Prüfling herum, wo das Werkzeug schuld ist.
 */
async function writeSettings(cdp: Cdp, patch: Record<string, unknown>): Promise<void> {
  await cdp.evaluate(`
    const plugin = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller;
    Object.assign(plugin.settings, ${JSON.stringify(patch)});
    await plugin.saveSettings();
    const tab = (app.setting.pluginTabs ?? []).find((t) => t.id === ${JSON.stringify(PLUGIN_ID)});
    if (tab) tab.update();
    await new Promise((r) => setTimeout(r, 400));
    return true;
  `);
}

async function fileExists(cdp: Cdp, path: string): Promise<boolean> {
  return cdp.evaluate<boolean>(`return app.vault.adapter.exists(${JSON.stringify(path)});`);
}

async function readFile(cdp: Cdp, path: string): Promise<string | null> {
  return cdp.evaluate<string | null>(`
    const p = ${JSON.stringify(path)};
    if (!(await app.vault.adapter.exists(p))) return null;
    return app.vault.adapter.read(p);
  `);
}

async function configDirOf(cdp: Cdp): Promise<string> {
  return cdp.evaluate<string>(`return app.vault.configDir;`);
}

/** Den vom Smoke installierten Plugin-Ordner restlos entfernen. Defensiv: der Pfad muss
 *  auf die Smoke-id enden, sonst passiert nichts — ein Fehlgriff hier löschte ein echtes
 *  Plugin des Vaults.
 *
 *  Frist 90 s statt 30 s: Obsidians Adapter-Warteschlange ist seriell, und ihr eigener Watchdog bricht einen
 *  steckengebliebenen Aufruf erst nach 60 s mit „File system operation timed out“ ab (gemessen 2026-11-14,
 *  Obsidian 1.15.1, 6 Hänger in 190 Läufen: Plugin nicht aktiviert, Ordner leer, kein Dateihalter). Bei 30 s
 *  brach die Brücke vorher mit „Zeitüberschreitung: Runtime.evaluate“ ab. Eine Wiederholung hilft nicht, sie steht
 *  hinter derselben Schlange; darum kein `wiederhole`. Scheitert nur das Entfernen des leeren Ordners, bleibt es eine
 *  Warnzeile im Log, kein stilles Verschlucken. */
async function removeTargetPlugin(cdp: Cdp, configDir: string): Promise<void> {
  const dir = targetDir(configDir);
  const ergebnis = await cdp.evaluate<{ ok: boolean; warnung: string }>(`
    const dir = ${JSON.stringify(dir)};
    if (!dir.endsWith(${JSON.stringify("/plugins/" + TARGET_PLUGIN_ID)})) return { ok: false, warnung: "" };
    const a = app.vault.adapter;
    for (const name of ["main.js", "manifest.json", "styles.css", "data.json"]) {
      if (await a.exists(dir + "/" + name)) await a.remove(dir + "/" + name);
    }
    let warnung = "";
    if (await a.exists(dir)) { try { await a.rmdir(dir, true); } catch (e) { warnung = "rmdir " + dir + ": " + String(e && e.message ? e.message : e); } }
    return { ok: true, warnung };
  `, { timeoutMs: 90_000 });
  if (ergebnis.warnung !== "") console.log(`  [warnung] removeTargetPlugin: ${ergebnis.warnung} (Ordner bleibt stehen, der Lauf geht weiter)`);
}

// --- Einstellungen: Modal oder eigenes Fenster -------------------------------

interface Verbindung {
  port: number;
  vault: string;
  /** `--ohne-netz`: Abschnitt L bewusst abgewählt (dann „übersprungen“); ohne Flag und ohne Netz ist er „nichts gemessen“. */
  ohneNetz: boolean;
  /** `--ohne-cli`: W5 bewusst abgewählt. */
  ohneCli: boolean;
  /** `--alt`: Build-Ordner der veröffentlichten Fassung für Z3. */
  alt: string | undefined;
}

/**
 * Wo die Einstellungen gerade zu messen sind — und ein Ausdrucks-Bauer dafür.
 *
 * Ab Obsidian 1.13 sind die Einstellungen ein **eigenes Fenster**: `app.setting.open()`
 * gelingt, `app.setting.activeTab.id` stimmt, und `document.querySelector(".modal.mod-settings")`
 * im Workspace-Renderer bleibt trotzdem `null`. Wer daraus auf einen Plugin-Defekt
 * schließt, sucht am falschen Ende (Skill-Falle). Beide Lagen bleiben deshalb offen und
 * werden an der **Sache** unterschieden — nie am Fenstertitel, der lokalisiert ist.
 *
 * Der Preis des eigenen Fensters: es hat kein `window.app`. Alles, was den Zustand des
 * Plugins liest, läuft weiter über das Workspace-Handle; nur das DOM kommt von hier.
 */
interface SettingsStelle {
  cdp: Cdp;
  eigenesFenster: boolean;
  /** Rumpf mit `root` als Wurzel des Einstellungs-DOM. */
  inRoot: (body: string) => string;
  /** Element-Ausdruck (für `clickReal`) mit `root` als Wurzel. */
  el: (ausdruck: string) => string;
}

async function settingsStelle(cdp: Cdp, verbindung: Verbindung): Promise<SettingsStelle | null> {
  const alsModal = await cdp.evaluate<boolean>(
    `return Boolean(document.querySelector(".modal.mod-settings"));`,
  );
  if (alsModal) {
    const wurzel = `const root = document.querySelector(".modal.mod-settings"); if (!root) return null;`;
    return {
      cdp,
      eigenesFenster: false,
      inRoot: (body) => `${wurzel}\n${body}`,
      // Die Klammern um den Ausdruck sind load-bearing: ein mehrzeiliger Ausdruck beginnt
      // mit einem Zeilenumbruch, und `return` + Newline ist per ASI ein `return;` — der
      // Rest wird toter Code, `clickReal` bekommt `undefined` und meldet „nicht
      // getroffen“, obwohl das Element da ist (gemessen 2026-09-01 an E6).
      el: (ausdruck) => `(() => { const root = document.querySelector(".modal.mod-settings"); if (!root) return null; return (${ausdruck}) ?? null; })()`,
    };
  }
  const fenster = await attachTo("settings", verbindung.port, verbindung.vault);
  if (!fenster) return null;
  return {
    cdp: fenster,
    eigenesFenster: true,
    inRoot: (body) => `const root = document;\n${body}`,
    el: (ausdruck) => `(() => { const root = document; return (${ausdruck}) ?? null; })()`,
  };
}

/**
 * Einstellungs-Tab oeffnen, darin messen, danach schliessen.
 *
 * Seit 0.3.0 lebt der ganze Store im Einstellungs-Tab — Katalog, Installierte, Updates.
 * Damit braucht fast jeder Abschnitt dieselbe Vorbereitung, und ohne diesen Helfer stuende
 * sie viermal da. Das `finally` schliesst auch nach einem Abbruch: ein offen gebliebenes
 * Einstellungs-Fenster laesst den naechsten `attachTo("settings", …)` auf ein Fenster
 * treffen, das der vorige Abschnitt hinterlassen hat.
 */
async function mitSettings<T>(
  cdp: Cdp,
  verbindung: Verbindung,
  fn: (stelle: SettingsStelle) => Promise<T>,
): Promise<T | null> {
  await cdp.evaluate(`
    app.setting.open();
    await new Promise((r) => setTimeout(r, 500));
    app.setting.openTabById(${JSON.stringify(PLUGIN_ID)});
    await new Promise((r) => setTimeout(r, 1200));
    return true;
  `);
  const stelle = await settingsStelle(cdp, verbindung);
  if (!stelle) return null;
  try {
    if (stelle.eigenesFenster) await requireVisible(stelle.cdp).catch(() => undefined);
    return await fn(stelle);
  } finally {
    if (stelle.eigenesFenster) {
      await releaseAlwaysOnTop(stelle.cdp).catch(() => undefined);
      stelle.cdp.close();
    }
    await schliesseEinstellungen(cdp);
  }
}

/** Die Zeilen-Elemente einer Sektion als `sektion` (oder `return null`). Eine Sektion beginnt an ihrer `setting-item-heading` und endet an der naechsten.
 *  „Browse catalogs“ ist seit der Einstellungs-Angleichung (0.10.0) keine Ueberschrift, sondern EINE Zeile (`.asl-browse`), die Suche und Treffer in sich zeichnet. */
function sektionElementeAusdruck(heading: string): string {
  return `
    const gesucht = ${JSON.stringify(heading)};
    let sektion;
    if (gesucht === "Browse catalogs") {
      const browse = root.querySelector(".asl-browse");
      if (!browse) return null;
      sektion = [...browse.querySelectorAll(".setting-item")];
    } else {
      const items = [...root.querySelectorAll(".setting-item")];
      const start = items.findIndex((i) =>
        i.classList.contains("setting-item-heading") &&
        i.querySelector(".setting-item-name")?.textContent?.trim() === gesucht);
      if (start === -1) return null;
      sektion = [];
      for (let k = start + 1; k < items.length; k++) {
        if (items[k].classList.contains("setting-item-heading")) break;
        if (!items[k].closest(".asl-browse")) sektion.push(items[k]);
      }
    }
  `;
}

/** Alle Zeilen einer Sektion, in Reihenfolge. Gemessen wird die SICHTBARE Struktur,
 *  nicht `getSettingDefinitions()`: dass die Definition existiert, sagt nichts darueber,
 *  ob Obsidian sie zeichnet (genau daran hing der Empty-State-Befund). */
function sektionZeilenAusdruck(heading: string): string {
  return `
    ${sektionElementeAusdruck(heading)}
    return sektion.map((i) => ({
      name: i.querySelector(".setting-item-name")?.textContent?.trim() ?? "",
      desc: i.querySelector(".setting-item-description")?.textContent?.trim() ?? "",
      knoepfe: [...i.querySelectorAll("button")].map((b) => b.textContent.trim()).filter(Boolean),
      status: [...(i.querySelector(".asl-status")?.classList ?? [])].filter((c) => c.startsWith("is-")).join(","),
      statusText: i.querySelector(".okit-status-label")?.textContent?.trim() ?? "",
      sichtbar: i.getClientRects().length > 0,
    }));
  `;
}

interface SettingsZeile {
  name: string;
  desc: string;
  knoepfe: string[];
  status: string;
  statusText: string;
  sichtbar: boolean;
}

async function sektion(stelle: SettingsStelle, heading: string): Promise<SettingsZeile[] | null> {
  return stelle.cdp.evaluate<SettingsZeile[] | null>(stelle.inRoot(sektionZeilenAusdruck(heading)));
}

/** Auf eine Sektion warten, deren Zeilen eine Bedingung erfuellen — der Katalog kommt aus
 *  dem Netz und ist beim ersten Zeichnen noch nicht da. */
async function sektionBis(
  stelle: SettingsStelle,
  heading: string,
  pruef: (z: SettingsZeile[]) => boolean,
  timeoutMs = 20_000,
): Promise<SettingsZeile[] | null> {
  const frist = Date.now() + timeoutMs;
  let zuletzt: SettingsZeile[] | null = null;
  while (Date.now() < frist) {
    zuletzt = await sektion(stelle, heading);
    if (zuletzt && pruef(zuletzt)) return zuletzt;
    await new Promise((r) => setTimeout(r, 500));
  }
  return zuletzt;
}

/** Einen Knopf in der Zeile klicken, deren Name `name` ist (leerer Name = erste Zeile
 *  der Sektion). Echter Mausklick, kein `element.click()`. */
async function klickInZeile(
  stelle: SettingsStelle,
  heading: string,
  zeilenName: string,
  knopf: string,
): Promise<boolean> {
  return clickReal(
    stelle.cdp,
    stelle.el(`(() => {
      ${sektionElementeAusdruck(heading)}
      for (const i of sektion) {
        const n = i.querySelector(".setting-item-name")?.textContent?.trim() ?? "";
        if (${JSON.stringify(zeilenName)} !== "" && n !== ${JSON.stringify(zeilenName)}) continue;
        const b = [...i.querySelectorAll("button")].find((x) => x.textContent.trim() === ${JSON.stringify(knopf)});
        if (b) return b;
      }
      return null;
    })()`),
    150,
  );
}

/** Der „+“-Knopf der Katalogliste: Obsidian zeichnet ihn als Knopf oder als Icon mit `aria-label`. */
const ADD_CATALOG = `[...root.querySelectorAll("button, [aria-label]")].find((b) => (b.getAttribute("aria-label") ?? b.textContent.trim()) === "Add catalog URL")`;

// --- Abschnitte --------------------------------------------------------------

interface Section {
  key: string;
  title: string;
  run: (cdp: Cdp, forge: RunningForge, cfg: string, verbindung: Verbindung) => Promise<void>;
}

const SECTIONS: Section[] = [
  {
    key: "sektionen",
    title: "A — Der Store lebt im Einstellungs-Tab: Sektionen und Empty-States",
    run: async (cdp, forge, cfg, verbindung) => {
      // Bis 0.2.1 stand hier ein Hub in der Sidebar. Er ist aufgeloest: Obsidians nativer
      // Ort fuer Plugin-Verwaltung ist der Einstellungs-Tab, und dort liefert die
      // `Setting`-API Layout und Typografie — genau das eigene CSS, an dem die zu grosse
      // Schrift hing, faellt damit weg statt repariert zu werden.
      await removeTargetPlugin(cdp, cfg);
      await writeSettings(cdp, { catalogs: [], plugins: [], hostSecrets: {} });

      const ergebnis = await mitSettings(cdp, verbindung, async (stelle) => {
        const headings = await stelle.cdp.evaluate<string[] | null>(
          stelle.inRoot(`
            return [...root.querySelectorAll(".setting-item-heading .setting-item-name")]
              .map((e) => e.textContent.trim());
          `),
        );
        const erwartet = ["Updates", "Installed plugins", "Catalogs", "Subscribed catalogs", "Connection"];
        check(
          "A1 alle fuenf Sektionen sind gezeichnet",
          headings !== null && erwartet.every((h) => headings.includes(h)),
          `Ueberschriften: ${headings?.join(" · ") ?? "(keine)"}`,
        );

        // Die Sektionen entstehen ueber `setHeading()` (UI-STANDARD §5) — kein eigenes
        // Heading-Element. Ein <h3> im Tab waere der Rueckweg in genau den Defekt, der den
        // Umbau ausgeloest hat (Karten-Titel ohne Groessenregel, viel zu grosse Schrift).
        const eigeneHeadings = await stelle.cdp.evaluate<number>(
          stelle.inRoot(`return root.querySelectorAll(".setting-item h1, .setting-item h2, .setting-item h3").length;`),
        );
        check(
          "A2 keine selbstgebauten Ueberschriften (§5: setHeading statt <h3>)",
          eigeneHeadings === 0,
          `eigene h1/h2/h3 im Tab: ${eigeneHeadings}`,
        );

        // Empty-States: gemessen wird die SICHTBARKEIT, nicht die Existenz. Ein Item mit
        // leerem Namen und nur `desc` zeichnet Obsidian NICHT — daran hing der Befund vom
        // 2026-09-02, und ohne diesen Punkt faellt er beim naechsten Mal genauso durch.
        const updates = await sektion(stelle, "Updates");
        const installed = await sektion(stelle, "Installed plugins");
        const browse = await sektion(stelle, "Browse catalogs");
        const sichtbarMitText = (z: SettingsZeile[] | null, teil: string): boolean =>
          Boolean(z?.some((r) => r.sichtbar && (r.desc.includes(teil) || r.name.includes(teil))));

        check(
          "A3 Updates ohne verwaltete Plugins sagt, dass nichts verfolgt wird",
          sichtbarMitText(updates, "No plugins are tracked yet"),
          `Zeilen: ${updates?.map((r) => `${r.sichtbar ? "" : "(unsichtbar) "}${r.desc || r.name}`).join(" | ") ?? "(keine Sektion)"}`,
        );
        check(
          "A4 Installed zeigt seinen Empty-State sichtbar",
          sichtbarMitText(installed, "No plugins are sideloaded yet"),
          `Zeilen: ${installed?.map((r) => `${r.sichtbar ? "" : "(unsichtbar) "}${r.desc || r.name}`).join(" | ") ?? "(keine Sektion)"}`,
        );
        check(
          "A5 Browse ohne Katalog nennt den Ausweg",
          sichtbarMitText(browse, "No catalogs are configured yet"),
          `Zeilen: ${browse?.map((r) => `${r.sichtbar ? "" : "(unsichtbar) "}${r.desc || r.name}`).join(" | ") ?? "(keine Sektion)"}`,
        );
        return true;
      });
      if (ergebnis === null) unmeasured(PUNKTE_JE_SEKTION.sektionen[0], "Einstellungs-Tab nicht erreichbar (settingsStelle lieferte nichts)");
    },
  },

  {
    key: "katalog",
    title: "C — Katalog, Install, Update, Remove (gegen die lokale Forge)",
    run: async (cdp, forge, cfg, verbindung) => {
      await removeTargetPlugin(cdp, cfg);
      await writeSettings(cdp, { catalogs: [forge.catalogUrl], plugins: [], hostSecrets: {} });
      forge.setVersion("1.0.0");

      await mitSettings(cdp, verbindung, async (stelle) => {
        // Der Katalog kommt aus dem Netz; die erste Zeichnung zeigt „Loading catalogs…“.
        const eintraege = await sektionBis(
          stelle,
          "Browse catalogs",
          (z) => z.some((r) => r.name === TARGET_PLUGIN_NAME),
        );
        check(
          "C1 Katalog geladen: beide Eintraege stehen als Zeilen im Tab",
          eintraege !== null &&
            eintraege.some((r) => r.name === TARGET_PLUGIN_NAME) &&
            eintraege.some((r) => r.name === "Search Decoy"),
          `Zeilen: ${eintraege?.map((r) => r.name || `(${r.desc.slice(0, 40)})`).join(" | ") ?? "(keine)"}`,
        );

        const zielzeile = eintraege?.find((r) => r.name === TARGET_PLUGIN_NAME);
        check(
          "C2 ein nicht installierter Eintrag bietet „Install“",
          zielzeile?.knoepfe.includes("Install") === true,
          `Knoepfe: ${zielzeile?.knoepfe.join(",") ?? "(keine Zeile)"}`,
        );

        // ── Install-Kette: HTTP-Warnung → Confirm → Abbrechen ──────────────
        await closeModals(stelle.cdp);
        await clearNotices(stelle.cdp);
        await klickInZeile(stelle, "Browse catalogs", TARGET_PLUGIN_NAME, "Install");
        const httpModal = await waitForModal(stelle.cdp, "Install");
        check(
          "C3 HTTP-Quelle warnt vor unverschluesseltem Transport",
          httpModal !== null && httpModal.text.includes("plain HTTP"),
          httpModal ? `Modal: „${httpModal.text.slice(0, 90)}“` : "kein Modal nach Install-Klick",
        );
        if (httpModal) await clickModalButton(stelle.cdp, "Install");

        const installModal = await waitForModal(stelle.cdp, "Install");
        check(
          "C4 Install-Confirm nennt Quelle, id und Version",
          installModal !== null &&
            installModal.text.includes(forge.repoUrl(REPOS.target)) &&
            installModal.text.includes(`ID: ${TARGET_PLUGIN_ID}`) &&
            installModal.text.includes("Version: 1.0.0"),
          installModal ? `Titel: „${installModal.title}“ · Text: „${installModal.text.slice(0, 120)}“` : "kein Install-Confirm",
        );
        await clickModalButton(stelle.cdp, "Cancel");
        await cdp.evaluate(`await new Promise((r) => setTimeout(r, 600)); return true;`);
        const nachAbbruch = await fileExists(cdp, `${targetDir(cfg)}/manifest.json`);
        const settingsNachAbbruch = await readSettings(cdp);
        check(
          "C5 „Cancel“ bricht wirklich ab — nichts geschrieben, nichts registriert",
          !nachAbbruch && settingsNachAbbruch.plugins.length === 0,
          `manifest.json auf Platte: ${nachAbbruch} · settings.plugins: ${settingsNachAbbruch.plugins.length}`,
        );

        // ── derselbe Weg, diesmal bis zum Ende ────────────────────────────
        await closeModals(stelle.cdp);
        await clearNotices(stelle.cdp);
        await klickInZeile(stelle, "Browse catalogs", TARGET_PLUGIN_NAME, "Install");
        if (await waitForModal(stelle.cdp, "Install")) await clickModalButton(stelle.cdp, "Install");
        if (await waitForModal(stelle.cdp, "Install")) await clickModalButton(stelle.cdp, "Install");
        const noticeText = await waitForNotice(cdp, `Installed ${TARGET_PLUGIN_NAME}`);
        const manifestRoh = await pollUntil<string>(
          cdp,
          `
            const p = ${JSON.stringify(`${targetDir(cfg)}/manifest.json`)};
            if (!(await app.vault.adapter.exists(p))) return null;
            return app.vault.adapter.read(p);
          `,
          15_000,
          300,
        );
        const manifest = manifestRoh ? (JSON.parse(manifestRoh) as { id?: string; version?: string }) : null;
        check(
          "C6 Install schreibt die Dateien und meldet es",
          manifest?.id === TARGET_PLUGIN_ID && manifest.version === "1.0.0" && noticeText.includes("Installed"),
          `manifest: ${manifest ? `${manifest.id}@${manifest.version}` : "fehlt"} · Notice: „${noticeText.slice(0, 70)}“`,
        );
        const enableModal = await waitForModal(stelle.cdp, "Enable");
        if (enableModal) await clickModalButton(stelle.cdp, "Later");
        const aktiv = await cdp.evaluate<boolean>(
          `return Boolean(app.plugins.enabledPlugins?.has(${JSON.stringify(TARGET_PLUGIN_ID)}));`,
        );
        check(
          "C7 Enable-Confirm erscheint, „Later“ aktiviert nichts",
          enableModal !== null && !aktiv,
          enableModal ? `Knoepfe: ${enableModal.buttons.join("/")} · aktiv danach: ${aktiv}` : "kein Enable-Confirm",
        );
        return true;
      });

      // Nach dem Install neu oeffnen: die Sektionen lesen ihren Zustand beim Aufbau.
      await mitSettings(cdp, verbindung, async (stelle) => {
        const installed = await sektionBis(stelle, "Installed plugins", (z) => z.some((r) => r.name === TARGET_PLUGIN_ID));
        const zeile = installed?.find((r) => r.name === TARGET_PLUGIN_ID);
        check(
          "C8 Installed-Zeile zeigt Version, Host und Status is-ok",
          zeile !== undefined && zeile.desc.includes("1.0.0") && zeile.status === "is-ok" && zeile.statusText === "Up to date",
          zeile ? `„${zeile.desc}“ · Status: ${zeile.status} „${zeile.statusText}“` : `keine Zeile · ${installed?.map((r) => r.name).join(",") ?? "-"}`,
        );

        // ── Update-Pfad ──────────────────────────────────────────────────
        forge.setVersion("1.1.0");
        await klickInZeile(stelle, "Installed plugins", TARGET_PLUGIN_ID, "Check");
        // Seit 2026-09-03 kippt die Zeile bei einem Rueckstand vom Pruef-Knopf auf einen
        // Update-CTA, und der Status-Indikator entfaellt dabei: die Aussage steht genau
        // einmal statt zweimal (vorher sagte das Warnsymbol „Update available: 1.1.0" und
        // der Knopf daneben bot ausgerechnet nur „Check" an).
        //
        // ⚠️ Dieser Punkt hat bis dahin `status === "is-warning"` gemessen. Er ist mit der
        // Aenderung bewusst umgeschrieben worden — nicht repariert, weil er kaputt war.
        const CTA = "Update to 1.1.0";
        const nachCheck = await sektionBis(
          stelle,
          "Installed plugins",
          (z) => z.some((r) => r.name === TARGET_PLUGIN_ID && r.knoepfe.includes(CTA)),
        );
        const faellig = nachCheck?.find((r) => r.name === TARGET_PLUGIN_ID);
        check(
          "C9 „Check“ findet 1.1.0 — die Zeile bietet den Update-CTA statt eines Warn-Indikators",
          faellig !== undefined &&
            faellig.knoepfe.includes(CTA) &&
            faellig.desc.includes("1.0.0") &&
            faellig.desc.includes("1.1.0") &&
            // `status` ist die zusammengefuegte Klassenliste des Indikators — fehlt er,
            // ist sie LEER, nicht null (gepruefte Annahme, kein Ratewert).
            faellig.status === "" &&
            !faellig.knoepfe.includes("Check"),
          faellig
            ? `„${faellig.desc}“ · Knoepfe: ${faellig.knoepfe.join(",")} · Status: ${faellig.status || "(keiner)"}`
            : `Zeile ohne CTA · ${nachCheck?.map((r) => r.name).join(",") ?? "-"}`,
        );

        // Der Weg, den es vorher gar nicht gab: aus der Zeile heraus installieren. Gemessen
        // wird nur, dass der CTA denselben Dialog oeffnet — installiert wird danach ueber
        // die Updates-Sektion (C11), sonst haette der zweite Weg nichts mehr zu tun.
        await closeModals(stelle.cdp);
        const ausZeile = await klickInZeile(stelle, "Installed plugins", TARGET_PLUGIN_ID, CTA);
        const zeilenModal = await waitForModal(stelle.cdp, "Update");
        if (zeilenModal) await clickModalButton(stelle.cdp, "Cancel");
        const nachAbbruch = await cdp.evaluate<string | null>(`
          const p = ${JSON.stringify(`${targetDir(cfg)}/manifest.json`)};
          if (!(await app.vault.adapter.exists(p))) return null;
          return JSON.parse(await app.vault.adapter.read(p)).version;
        `);
        check(
          "C13 der Zeilen-CTA oeffnet denselben Confirm — „Cancel“ schreibt nichts",
          ausZeile && zeilenModal !== null && zeilenModal.title.includes("1.0.0 → 1.1.0") && nachAbbruch === "1.0.0",
          `Klick getroffen: ${ausZeile} · Confirm: „${zeilenModal?.title ?? "(keiner)"}“ · ` +
            `manifest.json nach Cancel: ${nachAbbruch ?? "(fehlt)"}`,
        );
        await closeModals(stelle.cdp);

        const updates = await sektion(stelle, "Updates");
        const updateZeile = updates?.find((r) => r.name === TARGET_PLUGIN_ID);
        check(
          "C10 Updates-Sektion fuehrt das Plugin mit „alt → neu“",
          updateZeile !== undefined && updateZeile.desc.includes("1.0.0") && updateZeile.desc.includes("1.1.0"),
          updateZeile ? `„${updateZeile.desc}“ · Knoepfe: ${updateZeile.knoepfe.join(",")}` : `keine Zeile · ${updates?.map((r) => r.name || r.desc.slice(0, 30)).join(" | ") ?? "-"}`,
        );

        await closeModals(stelle.cdp);
        await klickInZeile(stelle, "Updates", TARGET_PLUGIN_ID, "Update");
        const updateModal = await waitForModal(stelle.cdp, "Update");
        if (updateModal) await clickModalButton(stelle.cdp, "Update");
        const neuesManifest = await pollUntil<string>(
          cdp,
          `
            const p = ${JSON.stringify(`${targetDir(cfg)}/manifest.json`)};
            if (!(await app.vault.adapter.exists(p))) return null;
            const t = await app.vault.adapter.read(p);
            return JSON.parse(t).version === "1.1.0" ? t : null;
          `,
          20_000,
          300,
        );
        check(
          "C11 Update-Confirm nennt „1.0.0 → 1.1.0“ und schreibt die neue Version",
          updateModal !== null && updateModal.title.includes("1.0.0 → 1.1.0") && neuesManifest !== null,
          updateModal ? `Titel: „${updateModal.title}“ · manifest.json danach: ${neuesManifest ? "1.1.0" : "unveraendert"}` : "kein Update-Confirm",
        );
        // `updateInstalled` (flows.ts) schreibt die Datei per `await`, laeuft danach aber noch
        // WEITER in `reloadIfEnabled()` — disablePlugin + enablePlugin fuer genau das Plugin,
        // das C12 im naechsten Schritt anklickt. Der obige Poll sieht nur die DATEI, nicht den
        // Abschluss des Reloads; ohne diese Wartephase kann C12s Remove-Klick auf eine Zeile
        // treffen, die der Reload gerade neu zeichnet (Verdacht aus der Owner-Task — Race
        // zwischen C11 und C12, gemessen in Welle 3: 41/42 im Volllauf, 13/13 isoliert).
        await pollUntil<boolean>(
          cdp,
          `return app.plugins.plugins[${JSON.stringify(TARGET_PLUGIN_ID)}]?.manifest?.version === "1.1.0" ? true : null;`,
          10_000,
          200,
        );
        return true;
      });

      // ── Remove: destruktives Confirm, data.json ueberlebt ────────────────
      await cdp.evaluate(`
        await app.vault.adapter.write(${JSON.stringify(`${targetDir(cfg)}/data.json`)}, '{"nutzerdaten":"bleiben"}');
        return true;
      `);
      await mitSettings(cdp, verbindung, async (stelle) => {
        await closeModals(stelle.cdp);
        await sektionBis(stelle, "Installed plugins", (z) => z.some((r) => r.name === TARGET_PLUGIN_ID));
        // Entfernen sitzt als Icon-Knopf in der Zeile (kein <button>) — ueber das Tooltip
        // greifen, nicht ueber den Text.
        const geklickt = await clickReal(
          stelle.cdp,
          stelle.el(`(() => {
            const items = [...root.querySelectorAll(".setting-item")];
            const zeile = items.find((i) => i.querySelector(".setting-item-name")?.textContent?.trim() === ${JSON.stringify(TARGET_PLUGIN_ID)});
            return zeile?.querySelector('[aria-label="Remove"], [aria-label^="Remove"]') ?? null;
          })()`),
          150,
        );
        const removeModal = await waitForModal(stelle.cdp, "Remove");
        const destruktiv = removeModal?.destructive.includes("Remove") === true;
        if (removeModal) await clickModalButton(stelle.cdp, "Remove");
        const weg = await pollUntil<boolean>(
          cdp,
          `return (await app.vault.adapter.exists(${JSON.stringify(`${targetDir(cfg)}/main.js`)})) ? null : true;`,
          15_000,
          300,
        );
        const datenBleiben = await fileExists(cdp, `${targetDir(cfg)}/data.json`);
        check(
          "C12 Remove: destruktiv markiert, Code weg, data.json bleibt",
          geklickt && removeModal !== null && destruktiv && weg === true && datenBleiben,
          removeModal
            ? `Klick: ${geklickt} · destruktiv: ${destruktiv} (${removeModal.buttonClasses.join(" | ")}) · main.js weg: ${weg === true} · data.json da: ${datenBleiben}`
            : `Klick: ${geklickt} · kein Remove-Confirm`,
        );
        return true;
      });
    },
  },

  {
    key: "adoption",
    title: "G — Adoption: installierte Plugins sichtbar machen und uebernehmen",
    run: async (cdp, forge, cfg, verbindung) => {
      // Der Fall, der das Plugin bis 0.1.1 blind machte: im Vault liegt ein Plugin, das der
      // Katalog kennt — aber `settings.plugins` ist leer, also bot der Store „Install“ an
      // und der Update-Lauf kannte es nicht (gemessen an zwei produktiven Vaults: ~20
      // installiert, 0 verwaltet).
      await removeTargetPlugin(cdp, cfg);
      await writeSettings(cdp, { catalogs: [forge.catalogUrl], plugins: [], hostSecrets: {} });
      forge.setVersion("1.0.0");
      await cdp.evaluate(`
        const dir = ${JSON.stringify(targetDir(cfg))};
        const a = app.vault.adapter;
        await a.mkdir(dir);
        await a.write(dir + "/manifest.json", ${JSON.stringify(
          JSON.stringify({ id: TARGET_PLUGIN_ID, name: TARGET_PLUGIN_NAME, version: "0.9.0" }),
        )});
        await a.write(dir + "/main.js", "// vorhanden");
        return true;
      `);
      // Der Tab muss die Aenderung MITBEKOMMEN: Obsidian cacht `getSettingDefinitions()`,
      // und die Dateien entstehen hier NACH dem letzten Aufbau. `writeSettings` mit leerem
      // Patch loest genau das aus (siehe dort) — im echten Ablauf tut das der
      // „Reload catalogs“-Knopf oder die naechste Bedienung.
      await writeSettings(cdp, {});

      await mitSettings(cdp, verbindung, async (stelle) => {
        const browse = await sektionBis(stelle, "Browse catalogs", (z) => z.some((r) => r.name === TARGET_PLUGIN_NAME));
        const zeile = browse?.find((r) => r.name === TARGET_PLUGIN_NAME);
        check(
          "G1 installiertes, nicht verwaltetes Plugin wird als solches erkannt",
          zeile !== undefined &&
            zeile.statusText.includes("0.9.0") &&
            zeile.knoepfe.some((b) => b.includes("Track")) &&
            !zeile.knoepfe.includes("Install"),
          zeile ? `Status: ${zeile.status} „${zeile.statusText}“ · Knoepfe: ${zeile.knoepfe.join(",")}` : "keine Zeile",
        );

        const sammel = browse?.find((r) => r.knoepfe.some((b) => b.startsWith("Track all")));
        check(
          "G2 „Alle verwalten“ erscheint und nennt die Anzahl",
          sammel?.knoepfe.some((b) => /Track all 1 installed/.test(b)) === true,
          `Sammelknopf: ${sammel?.knoepfe.join(",") ?? "(keiner)"}`,
        );

        await klickInZeile(stelle, "Browse catalogs", TARGET_PLUGIN_NAME, "Track for updates");
        const verwaltet = await pollUntil<{ id: string; installedVersion: string }>(
          cdp,
          `
            const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.plugins[0];
            return p ? { id: p.id, installedVersion: p.installedVersion } : null;
          `,
          15_000,
          300,
        );
        check(
          "G3 „Verwalten“ traegt es mit der Version VON DER PLATTE ein",
          verwaltet?.id === TARGET_PLUGIN_ID && verwaltet.installedVersion === "0.9.0",
          verwaltet ? `${verwaltet.id} @ ${verwaltet.installedVersion}` : "settings.plugins blieb leer",
        );
        return true;
      });

      // Jetzt findet der Update-Lauf das Plugin — genau das ging vorher nicht.
      forge.setVersion("1.0.0");
      await mitSettings(cdp, verbindung, async (stelle) => {
        // „Check now“ steht VOR der ersten Sektion — `klickInZeile` sucht innerhalb einer
        // Sektion und findet ihn deshalb nicht. Hier ueber den Knopftext im ganzen Tab.
        await clickReal(
          stelle.cdp,
          stelle.el(`[...root.querySelectorAll("button")].find((b) => b.textContent.trim() === "Check now")`),
          150,
        );
        const gefunden = await pollUntil<string>(
          cdp,
          `
            const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.plugins[0];
            return p && p.availableVersion ? p.availableVersion : null;
          `,
          25_000,
          400,
        );
        const notice = await notices(stelle.cdp);
        check(
          "G4 der Pruef-Knopf findet den Rueckstand des uebernommenen Plugins",
          gefunden === "1.0.0",
          `availableVersion: ${gefunden ?? "(keine)"} · Notice: „${notice.slice(0, 70)}“`,
        );

        // Und der Katalog sagt es jetzt auch — Version von der Platte, Rueckstand daneben.
        const browse = await sektionBis(
          stelle,
          "Browse catalogs",
          (z) => z.some((r) => r.name === TARGET_PLUGIN_NAME && r.statusText.includes("available")),
        );
        const zeile = browse?.find((r) => r.name === TARGET_PLUGIN_NAME);
        check(
          "G5 die Katalog-Zeile zeigt installiert + verfuegbar statt „Install“",
          zeile?.statusText === "Installed 0.9.0 — 1.0.0 available",
          `Status-Text: „${zeile?.statusText ?? "(keiner)"}“`,
        );
        return true;
      });

      await removeTargetPlugin(cdp, cfg);
      await writeSettings(cdp, { plugins: [] });
    },
  },
  {
    key: "url",
    title: "D — Install per URL (Befehl + Modal) und Sicherheitskanten",
    run: async (cdp, forge, cfg) => {
      await removeTargetPlugin(cdp, cfg);
      await writeSettings(cdp, { plugins: [] });
      await closeModals(cdp);
      await clearNotices(cdp);

      // Task C1 aus dem Final-Review: „Install from URL“ war dreifach dokumentiert und
      // hatte keine Bedienung. Geprüft wird der Befehl, nicht die Modal-Klasse.
      const geoeffnet = await cdp.evaluate<boolean>(`
        const ok = app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:install-from-url`)});
        await new Promise((r) => setTimeout(r, 500));
        return Boolean(ok);
      `);
      const modal = await currentModal(cdp);
      const hatFeld = await cdp.evaluate<boolean>(`
        const c = [...document.querySelectorAll(".modal-container")].pop();
        return Boolean(c?.querySelector(".modal input[type='text'], .modal input:not([type])"));
      `);
      check(
        "D1 Befehl „Install plugin from URL“ öffnet ein Modal mit Eingabefeld",
        geoeffnet && modal?.title === "Install plugin from URL" && hatFeld,
        modal ? `Titel: „${modal.title}“ · Feld: ${hatFeld} · Knöpfe: ${modal.buttons.join("/")}` : "kein Modal",
      );

      // Ungültige Quelle: seit dem Kit-Dialog `promptText` erklärt der Dialog selbst unter dem Feld und bleibt offen (keine Notice,
      // 0.6.x). Gemessen wird die Meldung, dass das Fenster noch steht und dass nichts geschrieben wurde.
      await cdp.evaluate(`
        const c = [...document.querySelectorAll(".modal-container")].pop();
        const input = c?.querySelector(".modal input");
        input.value = "not-a-url";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 150));
        return true;
      `);
      await clickModalButton(cdp, "Install");
      const invalid = await pollUntil<{ meldung: string; offen: boolean; ordner: boolean }>(
        cdp,
        `
          const c = [...document.querySelectorAll(".modal-container")].pop();
          const meldung = c?.querySelector(".okit-prompt-error")?.textContent?.trim() ?? "";
          if (!meldung.includes("Could not detect a supported source")) return null;
          return { meldung, offen: Boolean(c.querySelector(".modal input")), ordner: await app.vault.adapter.exists(${JSON.stringify(targetDir(cfg))}) };
        `,
        10_000,
        200,
      );
      check(
        "D2 unbrauchbare Adresse meldet „no supported source“, ohne etwas zu schreiben",
        invalid !== null && invalid.offen && !invalid.ordner,
        invalid ? `Meldung im Dialog: „${invalid.meldung.slice(0, 90)}“ · Dialog offen: ${invalid.offen} · Ordner angelegt: ${invalid.ordner}` : "keine Meldung im Dialog",
      );

      // Overwrite-Guard (Task C2): ein Ordner mit dieser id existiert, gehört aber keinem
      // verwalteten Plugin. Erst-Install darf ihn nicht still überschreiben.
      await cdp.evaluate(`
        const dir = ${JSON.stringify(targetDir(cfg))};
        await app.vault.adapter.mkdir(dir);
        await app.vault.adapter.write(dir + "/manifest.json", '{"id":"${TARGET_PLUGIN_ID}","name":"Fremd","version":"9.9.9"}');
        return true;
      `);
      await closeModals(cdp);
      await clearNotices(cdp);
      await cdp.evaluate(`
        app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:install-from-url`)});
        await new Promise((r) => setTimeout(r, 400));
        const c = [...document.querySelectorAll(".modal-container")].pop();
        const input = c?.querySelector(".modal input");
        input.value = ${JSON.stringify(forge.repoUrl(REPOS.target))};
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 150));
        return true;
      `);
      await clickModalButton(cdp, "Install");
      if (await waitForModal(cdp, "Install")) await clickModalButton(cdp, "Install"); // HTTP-Warnung
      const overwrite = await waitForModal(cdp, "Install");
      const nenntId = overwrite?.text.includes(TARGET_PLUGIN_ID) === true;
      const warnt = overwrite?.destructive.includes("Install") === true;
      check(
        "D3 fremder Plugin-Ordner: destruktives Overwrite-Confirm, das die id nennt",
        overwrite !== null && nenntId && warnt && overwrite.title.toLowerCase().includes("overwrite"),
        overwrite
          ? `Titel: „${overwrite.title}“ · id genannt: ${nenntId} · destruktiv: ${warnt} ` +
            `(${overwrite.buttonClasses.join(" | ")})`
          : "kein Overwrite-Confirm",
      );
      await clickModalButton(cdp, "Cancel");
      const fremdesManifest = await readFile(cdp, `${targetDir(cfg)}/manifest.json`);
      check(
        "D4 Abbruch am Overwrite-Confirm lässt das fremde Plugin unangetastet",
        fremdesManifest !== null && fremdesManifest.includes('"version":"9.9.9"'),
        `manifest.json danach: ${fremdesManifest?.slice(0, 70) ?? "(weg)"}`,
      );
      await removeTargetPlugin(cdp, cfg);

      // Checksummen: „mismatch“ muss VOR jedem Schreiben abbrechen.
      await closeModals(cdp);
      await clearNotices(cdp);
      await cdp.evaluate(`
        app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:install-from-url`)});
        await new Promise((r) => setTimeout(r, 400));
        const c = [...document.querySelectorAll(".modal-container")].pop();
        const input = c?.querySelector(".modal input");
        input.value = ${JSON.stringify(forge.repoUrl(REPOS.badsum))};
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 150));
        return true;
      `);
      await clickModalButton(cdp, "Install");
      if (await waitForModal(cdp, "Install")) await clickModalButton(cdp, "Install"); // HTTP-Warnung
      const mismatch = await waitForNotice(cdp, "Checksum mismatch", 20_000);
      const nichtsGeschrieben = !(await fileExists(cdp, `${targetDir(cfg)}/main.js`));
      check(
        "D5 falsche Prüfsumme bricht ab, bevor irgendetwas geschrieben wird",
        mismatch.includes("Checksum mismatch") && nichtsGeschrieben,
        `Notice: „${mismatch.slice(0, 90)}“ · main.js auf Platte: ${!nichtsGeschrieben}`,
      );

      // Release ohne Prüfsummen-Datei: kein Abbruch, aber eine ehrliche Zusatzzeile.
      await closeModals(cdp);
      await clearNotices(cdp);
      await cdp.evaluate(`
        app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:install-from-url`)});
        await new Promise((r) => setTimeout(r, 400));
        const c = [...document.querySelectorAll(".modal-container")].pop();
        const input = c?.querySelector(".modal input");
        input.value = ${JSON.stringify(forge.repoUrl(REPOS.nosums))};
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 150));
        return true;
      `);
      await clickModalButton(cdp, "Install");
      if (await waitForModal(cdp, "Install")) await clickModalButton(cdp, "Install"); // HTTP-Warnung
      const absent = await waitForModal(cdp, "Install");
      check(
        "D6 Release ohne checksums.sha256 sagt das im Confirm",
        absent !== null && absent.text.includes("carries no checksum file"),
        absent ? `Text: „${absent.text.slice(0, 130)}“` : "kein Install-Confirm",
      );
      await clickModalButton(cdp, "Cancel");
      await closeModals(cdp);
    },
  },

  {
    key: "settings",
    title: "E — Settings-Tab: Kataloge, Token-Hosts, SecretComponent",
    run: async (cdp, forge, _cfg, verbindung) => {
      await writeSettings(cdp, { catalogs: [], hostSecrets: {}, checkOnStartup: true });
      await cdp.evaluate(`
        app.setting.open();
        await new Promise((r) => setTimeout(r, 500));
        app.setting.openTabById(${JSON.stringify(PLUGIN_ID)});
        await new Promise((r) => setTimeout(r, 900));
        return true;
      `);

      const tabId = await cdp.evaluate<string>(`return app.setting?.activeTab?.id ?? "(kein aktiver Tab)";`);
      if (tabId !== PLUGIN_ID) {
        unmeasured(PUNKTE_JE_SEKTION.settings[0], `Settings-Tab des Plugins ist nicht aktiv (activeTab: ${tabId})`);
        return;
      }

      // Ab Obsidian 1.13 sind die Einstellungen ein eigenes FENSTER: `activeTab.id` stimmt,
      // aber ihr DOM liegt nicht in diesem Renderer. Beide Lagen offen halten und aus der
      // Sache ableiten, welche vorliegt — nie über den (lokalisierten) Fenstertitel.
      const stelle = await settingsStelle(cdp, verbindung);
      if (!stelle) {
        unmeasured(
          PUNKTE_JE_SEKTION.settings[0],
          "Settings-DOM nicht erreichbar: weder ein .modal.mod-settings im Workspace-Fenster noch ein Einstellungen-Fenster auf dem Debug-Port",
        );
        return;
      }
      console.log(`  (Einstellungen ${stelle.eigenesFenster ? "als eigenes Fenster" : "als Modal im Workspace-Fenster"})`);

      try {
        if (stelle.eigenesFenster) await requireVisible(stelle.cdp).catch(() => undefined);

        const felder = await stelle.cdp.evaluate<{ namen: string[]; toggles: number } | null>(
          stelle.inRoot(`
            const items = [...root.querySelectorAll(".setting-item")];
            return {
              namen: items.map((i) => i.querySelector(".setting-item-name")?.textContent?.trim() ?? "").filter(Boolean),
              toggles: root.querySelectorAll(".checkbox-container").length,
            };
          `),
        );
        check(
          "E1 alle drei Einstellungen sind gezeichnet",
          felder !== null &&
            felder.namen.includes("Check for updates on startup") &&
            felder.namen.includes("Catalogs") &&
            felder.namen.includes("Connection") &&
            felder.toggles >= 1,
          felder ? `Namen: ${felder.namen.join(" | ").slice(0, 140)} · Toggles: ${felder.toggles}` : "kein Settings-DOM",
        );

        // E10 (UI-STANDARD §8): die Hilfe-Zeile ist die ERSTE Zeile des Tabs und trägt beide
        // Bedienelemente — den Text-Knopf und den Icon-Knopf (`bug`) mit Tooltip als Namen.
        const hilfe = await stelle.cdp.evaluate<{ name: string; knoepfe: string[]; icon: string | null } | null>(
          stelle.inRoot(`
            const erste = root.querySelector(".setting-item");
            if (!erste) return null;
            return {
              name: erste.querySelector(".setting-item-name")?.textContent?.trim() ?? "",
              knoepfe: [...erste.querySelectorAll("button")].map((b) => b.textContent.trim()).filter(Boolean),
              icon: erste.querySelector(".extra-setting-button")?.getAttribute("aria-label") ?? null,
            };
          `),
        );
        check(
          "E10 die Hilfe-Zeile steht als erste Zeile im Tab, mit „Open documentation“ und Icon-Knopf",
          hilfe !== null && hilfe.name === "Help" && hilfe.knoepfe.includes("Open documentation") && hilfe.icon === "Report an issue",
          hilfe ? `erste Zeile: „${hilfe.name}“ · Knöpfe: ${hilfe.knoepfe.join(",") || "keine"} · Icon: ${hilfe.icon ?? "keiner"}` : "kein Settings-DOM",
        );

        // Die beiden Listen-Einstellungen werden über eine `render`-Hatch gezeichnet
        // (`SettingDefinitionRender`, seit 1.13.0). Gemessen wird, ob dabei eine BEDIENUNG
        // entsteht — nicht, ob der Name dasteht: ein Item mit Namen und ohne Knopf sieht
        // im Screenshot vollständig aus und ist es nicht.
        const bedienung = await stelle.cdp.evaluate<{ listRows: number; knoepfe: string[]; leereItems: string[] } | null>(
          stelle.inRoot(`
            const items = [...root.querySelectorAll(".setting-item")];
            return {
              listRows: root.querySelectorAll(".anysource-sideloader-list-row").length,
              knoepfe: [...root.querySelectorAll("button")].map((b) => b.textContent.trim()).filter(Boolean),
              leereItems: items
                .filter((i) => (i.querySelector(".setting-item-control")?.childElementCount ?? 0) === 0)
                .map((i) => i.querySelector(".setting-item-name")?.textContent?.trim() ?? "(ohne Namen)"),
            };
          `),
        );
        const katalogBedienbar = await stelle.cdp.evaluate<boolean>(
          stelle.inRoot(`return Boolean(${ADD_CATALOG});`),
        );
        const tokenBedienbar = bedienung !== null && bedienung.knoepfe.includes("Add host");
        const diagnose = bedienung
          ? `Zeilen: ${bedienung.listRows} · Knöpfe: ${bedienung.knoepfe.join(",") || "keine"} · ` +
            `Items ohne Bedienelement: ${bedienung.leereItems.join(", ") || "keins"}`
          : "kein Settings-DOM";

        check("E2 „Subscribed catalogs“ ist bedienbar (Knopf „Add catalog URL“)", katalogBedienbar, diagnose);
        check("E3 „Connection“ ist bedienbar (Host-Feld + „Add host“)", tokenBedienbar, diagnose);

        if (katalogBedienbar) {
          // Seit der Einstellungs-Angleichung ist die Katalogliste die Kit-Liste: „+“ oeffnet ein Fenster mit einem Feld.
          await clickReal(stelle.cdp, stelle.el(ADD_CATALOG), 150);
          await stelle.cdp.evaluate(`
            await new Promise((r) => setTimeout(r, 300));
            const fenster = [...document.querySelectorAll(".modal:not(.mod-settings)")].pop();
            const input = fenster?.querySelector("input");
            if (!input) return false;
            input.value = ${JSON.stringify(forge.catalogUrl)};
            input.dispatchEvent(new Event("input", { bubbles: true }));
            await new Promise((r) => setTimeout(r, 200));
            fenster.querySelector("button.mod-cta")?.click();
            return true;
          `);
          const nachAdd = await pollUntil<string[]>(
            cdp,
            `
              const c = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.catalogs;
              return c.length > 0 ? c.slice() : null;
            `,
            8000,
            250,
          );
          check(
            "E4 „Add catalog URL“ trägt den Katalog in die Einstellungen ein",
            Array.isArray(nachAdd) && nachAdd[0] === forge.catalogUrl,
            `catalogs: ${JSON.stringify(nachAdd ?? [])}`,
          );
        } else {
          unmeasured(
            "E4 „Add catalog URL“ trägt den Katalog in die Einstellungen ein",
            "die Bedienung fehlt bereits (E2 rot) — der Ablauf hätte keinen Gegenstand",
          );
        }

        if (tokenBedienbar) {
          const host = new URL(forge.giteaBaseUrl).host;
          const eingabeSpur = await stelle.cdp.evaluate<{ nachEingabe: string; nachBlur: string; selbesFeld: boolean; versuche: number } | false>(
            stelle.inRoot(`
              const row = [...root.querySelectorAll(".anysource-sideloader-list-row")]
                .find((r) => [...r.querySelectorAll("button")].some((b) => b.textContent.trim() === "Add host"));
              // Der Wert wird gesetzt, BIS er stehen bleibt.
              //
              // Gemessen 2026-09-02: zwischen Eingabe und Klick zeichnet der Tab die Zeile
              // neu (der in E4 eingetragene Katalog wird geladen und stoesst refresh() an).
              // Danach ist das Eingabefeld ein ANDERES, leeres Element — der Klick auf
              // "Add host" traf dann ein leeres Feld, und E5 war rot, obwohl am Pruefling
              // nichts fehlte. Sichtbar wurde das erst an selbesFeld: false; die naechst-
              // liegende Erklaerung (die Liste uebernehme erst bei blur) war falsch und ist
              // widerlegt: ohne blur passiert genau dasselbe.
              //
              // ⚠️ Der Produktbefund dahinter steht als eigene Aufgabe: ein Neuzeichnen
              // verwirft eine laufende Eingabe — das trifft auch einen Nutzer, der tippt,
              // waehrend der Katalog fertig laedt.
              const setze = () => {
                const r = [...root.querySelectorAll(".anysource-sideloader-list-row")]
                  .find((x) => [...x.querySelectorAll("button")].some((b) => b.textContent.trim() === "Add host"));
                const i = r?.querySelector("input");
                if (!i) return null;
                i.value = ${JSON.stringify(`https://${host}/owner/repo`)};
                i.dispatchEvent(new Event("input", { bubbles: true }));
                return i;
              };
              let feld = setze();
              if (!feld) return false;
              let versuche = 0;
              for (; versuche < 10; versuche++) {
                await new Promise((r) => setTimeout(r, 150));
                const noch = [...root.querySelectorAll(".anysource-sideloader-list-row")]
                  .find((x) => [...x.querySelectorAll("button")].some((b) => b.textContent.trim() === "Add host"))
                  ?.querySelector("input");
                if (noch === feld && noch.value) break;   // stabil — jetzt darf geklickt werden
                feld = setze();
                if (!feld) return false;
              }
              return { nachEingabe: feld.value, nachBlur: feld.value, selbesFeld: true, versuche };
            `),
          );
          // ⚠️ Warten, BIS der Tab ruhig ist — und zwar ausdruecklich.
          //
          // Bis 2026-09-02 uebernahm die Schleife oben das nebenbei: sie setzte den Wert
          // neu, solange ein Neuzeichnen ihn verwarf, und war damit unbeabsichtigt auch
          // die Wartephase. Seit der Wert das Neuzeichnen ueberlebt, bricht sie sofort ab
          // (`versuche: 0`) — und `clickReal` traf in drei von drei Laeufen einen Knopf,
          // den das laufende Neuzeichnen unter der Maus austauschte: `pendingHost` stand
          // korrekt im Tab, `hostSecrets` blieb leer. Ein Wettrennen, das vorher ein
          // Symptom zudeckte.
          //
          // Gemessen wird die IDENTITAET des Knopfes ueber zwei Proben: bleibt dasselbe
          // DOM-Element ueber 300 ms bestehen, laeuft gerade kein Aufbau.
          const ruhig = await pollUntil<boolean>(
            stelle.cdp,
            stelle.inRoot(`
              const btnVon = () => [...root.querySelectorAll(".anysource-sideloader-list-row")]
                .find((r) => [...r.querySelectorAll("button")].some((b) => b.textContent.trim() === "Add host"))
                ?.querySelector("button");
              const a = btnVon();
              if (!a) return null;
              await new Promise((r) => setTimeout(r, 300));
              return btnVon() === a ? true : null;
            `),
            8000,
            200,
          );
          void ruhig;
          await clickReal(
            stelle.cdp,
            stelle.el(`[...root.querySelectorAll("button")].find((b) => b.textContent.trim() === "Add host")`),
            150,
          );
          const hosts = await pollUntil<string[]>(
            cdp,
            `
              const h = Object.keys(app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.hostSecrets);
              return h.length > 0 ? h : null;
            `,
            8000,
            250,
          );
          // Der Schlüsselbund wird bewusst NICHT beschrieben (das änderte den Wirt);
          // geprüft wird, dass die Zeile keinen Geheimwert im Klartext zeigt.
          const zeile = await stelle.cdp.evaluate<{ text: string; klartext: boolean } | null>(
            stelle.inRoot(`
              const row = [...root.querySelectorAll(".anysource-sideloader-list-row")]
                .find((r) => r.querySelector(".setting-item-name")?.textContent?.trim() === ${JSON.stringify(host)});
              if (!row) return null;
              const inputs = [...row.querySelectorAll("input")];
              return {
                text: row.textContent.trim().slice(0, 80),
                klartext: inputs.some((i) => i.type === "text" && i.value.length > 0),
              };
            `),
          );
          // Bleibt die Liste leer, sagt „hostSecrets: []" nicht, WORAN es lag. Die drei
          // Stufen davor trennen: gab es die Zeile, kam der Wert im Feld an, hat der Klick
          // getroffen. Ohne das ist ein roter E5 nicht diagnostizierbar (gemessen
          // 2026-09-02: im --section-settings-Lauf rot, im vollen Lauf gruen).
          const spur =
            Array.isArray(hosts) && hosts.length > 0
              ? null
              : await stelle.cdp
                  .evaluate<{ zeilen: number; mitAddHost: number; feldWert: string | null }>(
                    stelle.inRoot(`
                      const rows = [...root.querySelectorAll(".anysource-sideloader-list-row")];
                      const row = rows.find((r) => [...r.querySelectorAll("button")].some((b) => b.textContent.trim() === "Add host"));
                      return {
                        zeilen: rows.length,
                        mitAddHost: rows.filter((r) => [...r.querySelectorAll("button")].some((b) => b.textContent.trim() === "Add host")).length,
                        feldWert: row?.querySelector("input")?.value ?? null,
                      };
                    `),
                  )
                  .catch(() => null);
          // Der Wert IM FELD sagt nicht, ob der Tab ihn kennt — genau diese Luecke liess
          // einen roten E5 zweimal wie ein Klick-Problem aussehen. `pendingHost` wird
          // ueber die WORKSPACE-Verbindung gelesen: das Einstellungs-Fenster ist ein
          // eigener Renderer und hat kein `app`.
          const tabWert = Array.isArray(hosts) && hosts.length > 0
            ? null
            : await cdp
                .evaluate<{ pendingHost: unknown; pendingCatalog: unknown }>(`
                  const t = app.setting.activeTab;
                  return { pendingHost: t?.pendingHost ?? null, pendingCatalog: t?.pendingCatalog ?? null };
                `)
                .catch(() => null);
          check(
            "E5 Token-Host normalisiert (nur host:port), Zeile ohne Klartext-Token",
            Array.isArray(hosts) && hosts[0] === host && zeile !== null && !zeile.klartext,
            `hostSecrets: ${JSON.stringify(hosts ?? [])} · Zeile: „${zeile?.text ?? "(fehlt)"}“ · ` +
              `Klartext: ${zeile?.klartext ?? "?"}` +
              (spur ? ` · Spur: ${spur.zeilen} Listen-Zeilen, davon ${spur.mitAddHost} mit „Add host“, Feld: ${JSON.stringify(spur.feldWert)}` : "") +
              (spur ? ` · Eingabe: ${JSON.stringify(eingabeSpur)}` : "") +
              (tabWert ? ` · im Tab: pendingHost=${JSON.stringify(tabWert.pendingHost)}` : ""),
          );
        } else {
          unmeasured(
            "E5 Token-Host normalisiert (nur host:port), Zeile ohne Klartext-Token",
            "die Bedienung fehlt bereits (E3 rot) — der Ablauf hätte keinen Gegenstand",
          );
        }

        const ueberschrift = await stelle.cdp.evaluate<{ text: string; sichtbar: boolean; vorSuche: boolean } | null>(
          stelle.inRoot(`
            const kopf = root.querySelector(".asl-browse .setting-item-heading .setting-item-name");
            if (!kopf) return null;
            const suche = root.querySelector(".asl-browse .asl-search-row");
            return {
              text: kopf.textContent.trim(),
              sichtbar: kopf.getClientRects().length > 0,
              vorSuche: suche === null || Boolean(kopf.compareDocumentPosition(suche) & Node.DOCUMENT_POSITION_FOLLOWING),
            };
          `),
        );
        check(
          "E11 die Überschrift „Browse catalogs“ steht sichtbar über der Katalog-Suche",
          ueberschrift !== null && ueberschrift.text === "Browse catalogs" && ueberschrift.sichtbar && ueberschrift.vorSuche,
          JSON.stringify(ueberschrift),
        );
        const geheim = await stelle.cdp.evaluate<{ typ: string; knoepfe: number; breite: number; rand: number } | null>(
          stelle.inRoot(`
            const row = root.querySelector(".asl-secret-row");
            if (!row) return null;
            const feld = row.querySelector("input");
            const control = row.querySelector(".setting-item-control");
            return {
              typ: feld?.type ?? "(kein Feld)",
              knoepfe: control ? control.querySelectorAll("button, .extra-setting-button").length : 0,
              breite: Math.round(feld?.getBoundingClientRect().width ?? 0),
              rand: Math.round(control.getBoundingClientRect().right - row.getBoundingClientRect().right),
            };
          `),
        );
        check(
          "E12 die Token-Zeile ist die Geheimnis-Zeile (verdecktes Feld, Zeigen-Knopf, Papierkorb)",
          geheim !== null && geheim.typ === "password" && geheim.knoepfe === 2 && geheim.breite > 0 && geheim.rand <= 0,
          JSON.stringify(geheim),
        );
        const httpZeilen = await stelle.cdp.evaluate<{ name: string; an: boolean }[]>(
          stelle.inRoot(`
            return [...root.querySelectorAll(".setting-item")]
              .map((z) => ({ name: z.querySelector(".setting-item-name")?.textContent?.trim() ?? "", schalter: z.querySelector(".checkbox-container") }))
              .filter((z) => z.name.startsWith("Allow unencrypted on the home network"))
              .map((z) => ({ name: z.name, an: z.schalter === null || z.schalter.classList.contains("is-enabled") }));
          `),
        );
        // `app` gibt es nur im Hauptfenster, nicht im Einstellungs-Fenster.
        const httpStand = await cdp.evaluate<{ hosts: number; gespeichert: string[] }>(`
          const s = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings;
          return { hosts: Object.keys(s.hostSecrets).length, gespeichert: s.insecureHttpHosts.slice() };
        `);
        check(
          "E14 je Token-Host steht der Schalter „Allow unencrypted on the home network“, ab Werk aus",
          httpStand.hosts > 0 && httpZeilen.length === httpStand.hosts && httpZeilen.every((z) => !z.an) && httpStand.gespeichert.length === 0,
          JSON.stringify({ ...httpStand, zeilen: httpZeilen }),
        );
        if (BILDER_ARG) {
          mkdirSync(BILDER_ARG, { recursive: true });
          for (const [datei, ziel] of [["browse-heading.png", ".asl-browse"], ["token-row.png", ".asl-secret-row"]] as const) {
            await stelle.cdp.evaluate(stelle.inRoot(`root.querySelector(${JSON.stringify(ziel)})?.scrollIntoView({ block: "center" }); await new Promise((r) => setTimeout(r, 400)); return true;`));
            writeFileSync(join(BILDER_ARG, datei), await capture(stelle.cdp));
          }
        }

        // Der Toggle läuft über den deklarativen Pfad und ist damit die Gegenprobe zu
        // E2/E3: er zeigt, dass am Settings-Tab als solchem nichts kaputt ist.
        // Gemessen wird die PLATTE, nicht das Objekt im Speicher.
        const toggleEl = stelle.el(`
          [...root.querySelectorAll(".setting-item")]
            .find((i) => i.querySelector(".setting-item-name")?.textContent?.trim() === "Check for updates on startup")
            ?.querySelector(".checkbox-container")
        `);
        const zustand = async (): Promise<string> =>
          stelle.cdp.evaluate<string>(
            stelle.inRoot(`
              const cb = root.querySelector(".checkbox-container");
              return cb ? (cb.classList.contains("is-enabled") ? "an" : "aus") : "(kein Toggle)";
            `),
          );
        const vorher = await zustand();
        const getroffen = await clickReal(stelle.cdp, toggleEl, 150);
        const nachher = await zustand();
        const imSpeicher = await pollUntil<boolean>(
          cdp,
          `return app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.checkOnStartup === false ? true : null;`,
          5000,
          250,
        );
        const persistiert = await pollUntil<string>(
          cdp,
          `
            const p = app.vault.configDir + "/plugins/" + ${JSON.stringify(PLUGIN_ID)} + "/data.json";
            if (!(await app.vault.adapter.exists(p))) return null;
            const t = await app.vault.adapter.read(p);
            return JSON.parse(t).checkOnStartup === false ? t : null;
          `,
          8000,
          300,
        );
        // Die drei Stufen getrennt melden: „Klick kam nicht an“, „kam an, Speicher folgt
        // nicht“ und „Speicher folgt, Platte nicht“ sind drei verschiedene Befunde und
        // schicken die Fehlersuche an drei verschiedene Enden.
        // E7 misst, was E1–E6 alle uebersehen haben: dass die App den Klick UEBERLEBT.
        // Der „Check now“-Knopf fror am 2026-09-01 die gesamte App ein — beide Renderer
        // antworteten nicht mehr, ohne Exception und ohne Konsolenmeldung. Kein einziger
        // Pruefpunkt sah das, weil keiner den Knopf drueckte: gemessen wurde, dass die
        // Bedienelemente DA sind, nie, was ihr Gebrauch anrichtet.
        //
        // Der Prueflauf lebt danach weiter — genau das ist die Zusicherung: ein
        // eingefrorener Renderer laesst JEDES folgende `evaluate` in seine Frist laufen,
        // der Punkt wird also rot, ohne dass man ihm etwas beibringen muss.
        await clearNotices(cdp);

        // ── Vorbereitung fuer E8: der Lade-Zustand ist nur sichtbar, solange wirklich
        // abgerufen wird. Ohne getrackte Plugins kehrt der Flow ohne einen einzigen
        // Netzabruf zurueck ("nothing tracked") — der Spinner existierte dann fuer den
        // Bruchteil eines Frames, und ein gruener Punkt hiesse gar nichts.
        const owner = new URL(forge.giteaBaseUrl).pathname.split("/").filter(Boolean)[0] ?? "smoke";
        await writeSettings(cdp, {
          // Vier sequenzielle Abrufe, nicht mehr: ab 20 Zeilen zeichnet die Kit-Uebersicht Unterseiten
          // (seit 0.10.0), dann stehen „Check now“ und das Host-Feld nicht mehr auf der Seite. Gemessen
          // mit zwoelf Plugins: E7, E8 und E9 rot, weil die Knoepfe nicht im DOM waren.
          plugins: [0, 1].flatMap((runde) =>
            ["target", "nosums", "rawplugin"].map((repo) => ({
            id: `asl-probe-${runde}-${repo}`,
            repoUrl: forge.repoUrl(repo),
            ref: { kind: "gitea", baseUrl: forge.giteaBaseUrl, owner, repo },
            installedVersion: "0.0.1",
            availableVersion: null,
            addedFrom: "url",
            })),
          ).slice(0, 4),
        });

        // Sampler VOR dem Klick, engmaschig: gegen die lokale Gegenstelle ist die Pruefung
        // in Millisekunden durch. Ein einzelner Blick "waehrend des Laufs" trifft entweder
        // den Zustand davor oder den danach und meldet beides Mal gruen bzw. rot, ohne den
        // Vorgang gesehen zu haben (Lesson 2026-09-02, mailstone). Gemessen wird deshalb
        // der ganze Verlauf.
        await stelle.cdp.evaluate(
          stelle.inRoot(`
            window.__aslProbe = [];
            window.__aslProbeTimer = setInterval(() => {
              const el = root.querySelector(".asl-check-status .asl-status");
              if (!el) { window.__aslProbe.push(null); return; }
              const svg = el.querySelector("svg");
              // Die Form steckt in der Lucide-Klasse des SVG, nicht in einem Attribut:
              // setIcon setzt im echten Obsidian KEIN data-icon (das tut nur der
              // Test-Mock) — die erste Fassung dieses Punkts mass deshalb loader: 0,
              // waehrend das richtige Symbol dastand.
              window.__aslProbe.push({
                checking: el.classList.contains("is-checking"),
                icon: svg ? String(svg.getAttribute("class") ?? "") : "",
                anim: svg ? getComputedStyle(svg).animationName : null,
                aria: el.getAttribute("aria-label"),
              });
            }, 5);
            return true;
          `),
        );

        const geklickt = await clickReal(
          stelle.cdp,
          stelle.el(`[...root.querySelectorAll("button")].find((b) => b.textContent.trim() === "Check now")`),
          150,
        );
        // ⚠️ NACH dem Flow messen, nicht direkt nach dem Klick. Die erste Fassung dieses
        // Punkts pruefte sofort und blieb im Defektzustand GRUEN: der Freeze tritt erst ein,
        // wenn der Netzabruf zurueckkommt — Sekunden nach dem Klick. Gefunden hat das die
        // Gegenprobe, nicht der Lauf: sie zeigte E7 gruen, waehrend das Zurueckschreiben der
        // Einstellungen am Ende desselben Laufs an einem toten Renderer scheiterte
        // („nachher: (Fehler)“). Gewartet wird auf der NODE-Seite, weil ein `setTimeout` im
        // Renderer bei genau diesem Defekt nie zurueckkaeme.
        await new Promise((r) => setTimeout(r, 9000));
        const lebtSettings = await stelle.cdp
          .evaluate<string>(`return "ja";`)
          .catch(() => "(keine Antwort)");
        const lebtWorkspace = await cdp.evaluate<string>(`return "ja";`).catch(() => "(keine Antwort)");
        check(
          "E7 der Klick auf „Check now“ friert die App nicht ein",
          geklickt && lebtSettings === "ja" && lebtWorkspace === "ja",
          `Klick getroffen: ${geklickt} · Einstellungen antwortet: ${lebtSettings} · ` +
            `Workspace antwortet: ${lebtWorkspace}`,
        );

        // ── E8: der Lade-Zustand (UI-STANDARD §8, `is-checking`).
        //
        // Die strukturelle Haelfte steht in `tests/obsidian/settings-tab.test.ts` — sie
        // beweist, dass der Tab den Indikator BAUT. Ob Obsidian ihn zeichnet und ob er
        // sich bewegt, kann nur hier gemessen werden.
        //
        // Vier getrennte Fragen, weil sie an vier verschiedene Enden schicken: war er da,
        // trug er die richtige Form, bewegte er sich, und ist er danach wieder weg. Der
        // letzte Punkt ist kein Detail: ein Spinner, der stehen bleibt, behauptet dauerhaft
        // einen laufenden Abruf und ist schlimmer als gar keine Anzeige.
        interface ProbeFrame { checking: boolean; icon: string | null; anim: string | null; aria: string | null }
        const verlauf = await stelle.cdp
          .evaluate<{ frames: number; mitZustand: number; loader: number; animiert: number; ariaFehlt: number; endeLeer: boolean }>(
            `
            clearInterval(window.__aslProbeTimer);
            const p = (window.__aslProbe ?? []);
            const an = p.filter((f) => f && f.checking);
            return {
              frames: p.length,
              mitZustand: an.length,
              loader: an.filter((f) => /loader/.test(f.icon ?? "")).length,
              animiert: an.filter((f) => f.anim && f.anim !== "none").length,
              ariaFehlt: an.filter((f) => !f.aria).length,
              endeLeer: p.length > 0 && p[p.length - 1] === null,
            };
          `,
          )
          .catch(() => null);
        void ({} as ProbeFrame);
        check(
          "E8 „Check now“ zeigt waehrend des Laufs einen bewegten is-checking-Indikator und raeumt ihn wieder ab",
          verlauf !== null &&
            verlauf.mitZustand > 0 &&
            verlauf.loader === verlauf.mitZustand &&
            verlauf.ariaFehlt === 0 &&
            verlauf.animiert > 0 &&
            verlauf.endeLeer,
          verlauf === null
            ? "der Renderer antwortete nicht (siehe E7)"
            : `Frames: ${verlauf.frames} · davon mit Zustand: ${verlauf.mitZustand} · ` +
              `davon loader: ${verlauf.loader} · animiert: ${verlauf.animiert} · ` +
              `ohne aria-label: ${verlauf.ariaFehlt} · am Ende abgeraeumt: ${verlauf.endeLeer}`,
        );

        check(
          "E6 Toggle „Check on startup“ landet in data.json, nicht nur im Speicher",
          persistiert !== null,
          `Klick getroffen: ${getroffen} · Toggle: ${vorher} → ${nachher} · ` +
            `im Speicher false: ${imSpeicher === true} · in data.json false: ${persistiert !== null}`,
        );

        // ── E9: eine laufende Eingabe ueberlebt ein Neuzeichnen ────────────
        //
        // Der Produktfehler, den E5 lange als Werkzeugfehler auslegte: der Tab zeichnet
        // sich waehrend des Tippens neu (Katalog fertig geladen, Platten-Bestand geaendert,
        // nach jedem Flow), und danach war das Eingabefeld ein anderes, LEERES Element.
        //
        // ⚠️ E5 ist gegen das Symptom abgesichert (es setzt den Wert, bis er stehen
        // bleibt) und wird deshalb NICHT rot, wenn der Fehler zurueckkommt. Ohne diesen
        // eigenen Punkt waere der Fix ungemessen.
        //
        // Das Neuzeichnen wird hier bewusst DIREKT ausgeloest (`activeTab.aktualisieren()`)
        // statt ueber einen Katalog-Ladevorgang: derselbe Codepfad, aber ohne Netz-Timing —
        // ein Pruefpunkt, der ein Wettrennen nachstellt, misst am Ende das Wettrennen.
        //
        // Drei getrennte Aussagen, weil sie an drei Enden schicken: der WERT (Datenverlust,
        // strukturell auch in tests/obsidian/settings-tab.test.ts abgedeckt), der FOKUS
        // (nach einem Zeichen nicht mehr weitertippen zu koennen trifft vor allem die
        // Suche, die bei JEDEM Tastendruck neu zeichnet) und die CURSORPOSITION (ein
        // Cursor, der ans Ende springt, zerhackt eine Korrektur in der Wortmitte).
        // Gemessen wird in ZWEI Renderern, und das ist kein Umweg: das Einstellungs-
        // Fenster ist ein eigener Renderer OHNE `app` (erster Lauf: „app is not defined").
        // Der Redraw wird deshalb vom Workspace-Fenster ausgeloest, gemessen wird im
        // Fenster, in dem das Feld steht. Im Modal-Fall sind beide dieselbe Verbindung.
        await writeSettings(cdp, { plugins: [] });
        const gesetzt = await stelle.cdp
          .evaluate<boolean>(
            stelle.inRoot(`
              const feldVon = () => [...root.querySelectorAll(".anysource-sideloader-list-row")]
                .find((r) => [...r.querySelectorAll("button")].some((b) => b.textContent.trim() === "Add host"))
                ?.querySelector("input");
              const feld = feldVon();
              if (!feld) return false;
              feld.focus();
              feld.value = "https://git.example.com/owner/repo";
              feld.dispatchEvent(new Event("input", { bubbles: true }));
              // Cursor in die WORTMITTE, nicht ans Ende — nur so ist eine echte
              // Wiederherstellung von einem schlichten „ans Ende springen" zu trennen.
              feld.setSelectionRange(8, 8);
              window.__aslE9 = feld;
              // Scrollstand: den Rollbereich der Seite klein machen, sonst passt sie ganz ins Fenster und 0 === 0 misst nichts.
              let sc = feld.parentElement;
              while (sc && !/auto|scroll/.test(sc.ownerDocument.defaultView.getComputedStyle(sc).overflowY)) sc = sc.parentElement;
              if (!sc) return false;
              sc.style.flex = "none";
              sc.style.height = "220px";
              feld.scrollIntoView({ block: "center" });
              window.__aslE9Top = sc.scrollTop;
              return true;
            `),
          )
          .catch(() => false);
        const angestossen = await cdp
          .evaluate<boolean>(`
            const tab = app.setting.activeTab;
            if (!tab || typeof tab.aktualisieren !== "function") return false;
            tab.aktualisieren();
            await new Promise((r) => setTimeout(r, 400));
            return true;
          `)
          .catch(() => false);
        const eingabeUeberlebt = await stelle.cdp
          .evaluate<{ wert: string; fokus: boolean; cursor: number; selbesFeld: boolean; topVorher: number; topNachher: number } | null>(
            stelle.inRoot(`
              const feld = [...root.querySelectorAll(".anysource-sideloader-list-row")]
                .find((r) => [...r.querySelectorAll("button")].some((b) => b.textContent.trim() === "Add host"))
                ?.querySelector("input");
              if (!feld) return null;
              let sc = feld.parentElement;
              while (sc && !/auto|scroll/.test(sc.ownerDocument.defaultView.getComputedStyle(sc).overflowY)) sc = sc.parentElement;
              const topNachher = sc ? sc.scrollTop : -1;
              if (sc) { sc.style.flex = ""; sc.style.height = ""; }
              return {
                topVorher: window.__aslE9Top ?? -1,
                topNachher,
                wert: feld.value,
                fokus: feld.ownerDocument.activeElement === feld,
                cursor: feld.selectionStart ?? -1,
                selbesFeld: feld === window.__aslE9,
              };
            `),
          )
          .catch(() => null);
        check(
          "E9 ein Neuzeichnen waehrend der Eingabe verwirft weder Wert noch Fokus, Cursorposition oder Scrollstand",
          gesetzt &&
            angestossen &&
            eingabeUeberlebt !== null &&
            eingabeUeberlebt.wert === "https://git.example.com/owner/repo" &&
            eingabeUeberlebt.fokus &&
            eingabeUeberlebt.cursor === 8 &&
            eingabeUeberlebt.topVorher > 0 &&
            Math.abs(eingabeUeberlebt.topNachher - eingabeUeberlebt.topVorher) <= 2,
          !gesetzt
            ? "die „Add host“-Zeile war nicht bedienbar (siehe E3)"
            : !angestossen
              ? "das Neuzeichnen liess sich nicht ausloesen (app.setting.activeTab.aktualisieren fehlt)"
              : eingabeUeberlebt === null
                ? "nach dem Neuzeichnen war die Zeile weg"
                : `Wert: ${JSON.stringify(eingabeUeberlebt.wert)} · Fokus: ${eingabeUeberlebt.fokus} · ` +
                  `Cursor: ${eingabeUeberlebt.cursor} (erwartet 8) · Scrollstand: ${eingabeUeberlebt.topVorher} → ${eingabeUeberlebt.topNachher} · ` +
                  `dasselbe DOM-Element: ${eingabeUeberlebt.selbesFeld}`,
        );
      } finally {
        if (stelle.eigenesFenster) {
          await releaseAlwaysOnTop(stelle.cdp).catch(() => undefined);
          stelle.cdp.close();
        }
        await schliesseEinstellungen(cdp);
      }

      // Der Stand einer Installation von vor der Geheimnis-Zeile: `hostSecrets` zeigt auf einen selbst gewaehlten Eintrag, es gibt kein Salz.
      // Danach laedt das Plugin neu, wie nach einem Update. Die Werte sind erfunden, der Schluesselbund ist der des Wegwerf-Profils.
      const uebernahme = await cdp.evaluate<{ neueId: boolean; salz: boolean; neu: string | null; alt: string | null; gelesen: string | null }>(`
        const id = ${JSON.stringify(PLUGIN_ID)};
        const host = "forge.example.test";
        const pfad = app.vault.configDir + "/plugins/" + id + "/data.json";
        await app.plugins.disablePlugin(id);
        app.secretStorage.setSecret("smoke-picked", "invented-token");
        await app.vault.adapter.write(pfad, JSON.stringify({ plugins: [], catalogs: [], hostSecrets: { [host]: "smoke-picked" }, checkOnStartup: false }));
        await app.plugins.enablePlugin(id);
        await new Promise((r) => setTimeout(r, 1500));
        const c = app.plugins.plugins[id].controller;
        const neueId = c.settings.hostSecrets[host];
        const ergebnis = {
          neueId: typeof neueId === "string" && neueId !== "smoke-picked",
          salz: typeof c.settings.vaultSalt === "string" && c.settings.vaultSalt !== "",
          neu: app.secretStorage.getSecret(neueId),
          alt: app.secretStorage.getSecret("smoke-picked"),
          gelesen: c.secretStore.get(neueId),
        };
        // deleteSecret statt setSecret(id, leer): das Leeren lässt den Meta-Eintrag im Schlüsselbund stehen.
        for (const eintrag of ["smoke-picked", neueId]) {
          if (typeof app.secretStorage.deleteSecret === "function") await app.secretStorage.deleteSecret(eintrag);
          else await app.secretStorage.setSecret(eintrag, "");
        }
        c.settings.hostSecrets = {};
        c.settings.hostSecretsBefore = {};
        await c.saveSettings();
        return ergebnis;
      `);
      check(
        "E13 ein frueher gewaehlter Schluesselbund-Eintrag wird nach dem Update weiter gelesen (kopiert, nicht geloescht)",
        uebernahme.neueId && uebernahme.salz && uebernahme.neu === "invented-token" && uebernahme.alt === "invented-token" && uebernahme.gelesen === "invented-token",
        JSON.stringify(uebernahme),
      );
    },
  },
  {
    key: "transport",
    title: "F — Transport: die zwei Pflicht-Messpunkte aus dem Final-Review",
    run: async (cdp, forge, cfg) => {
      await removeTargetPlugin(cdp, cfg);
      await writeSettings(cdp, { plugins: [] });
      await closeModals(cdp);
      await clearNotices(cdp);
      forge.setVersion("1.0.0");

      // ── F1: folgt `requestUrl` dem 303 auf dem Raw-Pfad? ──────────────────
      // Gemessen wird über den ECHTEN Install-Weg (der Task verlangt „einmal durch
      // requestUrl installieren"), nicht über einen nackten requestUrl-Aufruf: nur so
      // ist auch belegt, dass die Bytes am Ende korrekt auf der Platte landen.
      forge.clearLog();
      const rawUrl = `${forge.rawBaseUrl}/${OWNER}/rawplugin`;
      await cdp.evaluate(`
        app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:install-from-url`)});
        await new Promise((r) => setTimeout(r, 400));
        const c = [...document.querySelectorAll(".modal-container")].pop();
        const input = c?.querySelector(".modal input");
        input.value = ${JSON.stringify(rawUrl)};
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 150));
        return true;
      `);
      await clickModalButton(cdp, "Install");
      if (await waitForModal(cdp, "Install")) await clickModalButton(cdp, "Install"); // HTTP-Warnung
      const rawConfirm = await waitForModal(cdp, "Install");
      if (rawConfirm) await clickModalButton(cdp, "Install");
      const rawManifest = await pollUntil<string>(
        cdp,
        `
          const p = ${JSON.stringify(`${targetDir(cfg)}/manifest.json`)};
          if (!(await app.vault.adapter.exists(p))) return null;
          return app.vault.adapter.read(p);
        `,
        15_000,
        300,
      );
      if (await waitForModal(cdp, "Enable")) await clickModalButton(cdp, "Later");

      const rawLog = forge.log().filter((e) => e.role === "raw");
      const sahRedirect = rawLog.some((e) => e.status === 303);
      const sahZiel = rawLog.some((e) => e.path.startsWith("/resolved/") && e.status === 200);
      check(
        "F1 requestUrl folgt dem 303 der Gitea/Forgejo-Raw-Form (Pflicht-Messpunkt)",
        sahRedirect && sahZiel && rawManifest !== null,
        `Server sah: ${rawLog.map((e) => `${e.status} ${e.path}`).join(" · ") || "(nichts)"} · ` +
          `manifest.json geschrieben: ${rawManifest !== null}`,
      );
      if (!sahZiel && sahRedirect) {
        measured(
          "F1-Befund",
          "requestUrl hat den 303 NICHT verfolgt — die Raw-Quelle ist damit im Produktivbetrieb tot",
        );
      }
      await removeTargetPlugin(cdp, cfg);
      await writeSettings(cdp, { plugins: [] });
      await closeModals(cdp);

      // ── F2: reicht `requestUrl` `Authorization` über eine Host-Grenze weiter? ──
      // Das ist eine MESSUNG, kein Soll/Ist: beide Ausgänge sind zulässige Antworten,
      // sie stehen nur für verschiedene Sätze in den README Known limitations. Rot ist
      // dieser Punkt nur, wenn der fremde Host gar nicht erreicht wurde — dann ist die
      // Frage unbeantwortet geblieben.
      //
      // Der SecretStore wird für die Dauer durch einen In-Memory-Store ersetzt. Der echte
      // Weg ginge über `app.secretStorage` — und der schreibt in den Schlüsselbund des
      // Rechners. Ein Messwerkzeug, das dort etwas hinterlässt, ändert seinen Wirt
      // (Skill-Falle); der SecretStore ist ein injizierter Port, genau dafür gebaut.
      const giteaHost = new URL(forge.giteaBaseUrl).host;
      await cdp.evaluate(`
        const plugin = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller;
        plugin.__smokeSecretStore = plugin.secretStore;
        plugin.secretStore = {
          get: (id) => (id === "smoke-secret" ? "smoke-token-value" : null),
          set: () => {},
          has: (id) => id === "smoke-secret",
        };
        plugin.settings.hostSecrets = { ${JSON.stringify(giteaHost)}: "smoke-secret" };
        await plugin.saveSettings();
        return true;
      `);

      // Beide Redirect-Codes einzeln messen. 303 ist die Forgejo-Raw-Form, 302 die
      // GitHub-Asset-Form — und aus dem einen folgt fuer den anderen nichts (303 schreibt
      // die Methode auf GET um, 302 nicht). Genau diese Verwechslung waere „den
      // Nachbarzweig belegen statt den Fall“.
      const hopFaelle: Array<{ code: number; repo: string; pfad: string }> = [
        { code: 303, repo: REPOS.crosshost, pfad: "/hop/" },
        { code: 302, repo: REPOS.crosshost302, pfad: "/hop302/" },
      ];
      const befunde: string[] = [];
      let alleGemessen = true;

      for (const fall of hopFaelle) {
        forge.clearLog();
        await clearNotices(cdp);
        await closeModals(cdp);
        await cdp.evaluate(`
          app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:install-from-url`)});
          await new Promise((r) => setTimeout(r, 400));
          const c = [...document.querySelectorAll(".modal-container")].pop();
          const input = c?.querySelector(".modal input");
          input.value = ${JSON.stringify(forge.repoUrl(fall.repo))};
          input.dispatchEvent(new Event("input", { bubbles: true }));
          await new Promise((r) => setTimeout(r, 150));
          return true;
        `);
        await clickModalButton(cdp, "Install");
        if (await waitForModal(cdp, "Install")) await clickModalButton(cdp, "Install"); // HTTP-Warnung
        const crossConfirm = await waitForModal(cdp, "Install");
        if (crossConfirm) await clickModalButton(cdp, "Cancel");
        await closeModals(cdp);

        const alle = forge.log();
        const ersterHop = alle.find((e) => e.role === "gitea" && e.path.startsWith(fall.pfad));
        const fremde = alle.filter((e) => e.role === "other");
        const mitAuth = fremde.filter((e) => e.authorization !== null);
        if (ersterHop === undefined || fremde.length === 0) {
          alleGemessen = false;
          befunde.push(
            `${fall.code}: NICHT MESSBAR (Hop gesehen: ${ersterHop ? "ja" : "nein"}, ` +
              `Zugriffe auf den fremden Host: ${fremde.length})`,
          );
          continue;
        }
        befunde.push(
          mitAuth.length > 0
            ? `${fall.code}: WEITERGEREICHT (${mitAuth.length}/${fremde.length} Zugriffe mit Header)`
            : `${fall.code}: abgestreift (0/${fremde.length} Zugriffe mit Header)`,
        );
      }

      check(
        "F2 Cross-Host-Redirect ist für 303 UND 302 gemessen worden",
        alleGemessen,
        befunde.join(" · "),
      );
      measured("F2 Authorization über die Host-Grenze", befunde.join(" · "));
      if (alleGemessen) {
        const weitergereicht = befunde.some((b) => b.includes("WEITERGEREICHT"));
        measured(
          "F2 Folge für die Known limitations",
          weitergereicht
            ? "requestUrl reicht den Authorization-Header über die Host-Grenze WEITER. Für private " +
              "GitHub-Assets heißt das: der Bearer-Token landet an der signierten S3-URL, und die lehnt " +
              "doppelte Auth typischerweise ab — die in `forge/github.ts::assetRequest` vermutete Kante " +
              "ist real. ⚠️ NICHT gemessen ist die zweite Hälfte (wie S3 darauf antwortet); dafür " +
              "braucht es weiterhin ein echtes privates GitHub-Repo."
            : "requestUrl streift den Header beim Host-Wechsel ab — private GitHub-Assets können dann " +
              "funktionieren, weil die signierte S3-URL ihre Autorisierung selbst trägt.",
        );
      }

      // SecretStore zurück — sofort, nicht erst im finally: der Rest des Laufs soll wieder
      // gegen den echten Port messen.
      await cdp.evaluate(`
        const plugin = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller;
        if (plugin.__smokeSecretStore) { plugin.secretStore = plugin.__smokeSecretStore; delete plugin.__smokeSecretStore; }
        plugin.settings.hostSecrets = {};
        await plugin.saveSettings();
        return true;
      `);
      await removeTargetPlugin(cdp, cfg);
    },
  },

  {
    key: "live",
    title: "L — echte Forge (netzabhängig; mit --ohne-netz abgewählt)",
    run: async (cdp, _forge, _cfg, verbindung) => {
      if (verbindung.ohneNetz) {
        for (const punkt of PUNKTE_JE_SEKTION.live) bilanz.skipped(punkt, "mit --ohne-netz abgewählt");
        return;
      }
      // Der einzige Abschnitt, der das Netz braucht. Er ist die Gegenprobe zur lokalen
      // Forge: dass die Annahmen über die Gitea-Raw-Form und die API-Antwortform nicht
      // nur für den eigenen Server gelten. Kein Netz ohne --ohne-netz = nichts gemessen (Exit 1), nicht rot und nicht still übersprungen.
      const erreichbar = await cdp.evaluate<{ ok: boolean; status: number; detail: string }>(`
        try {
          const r = await requestUrl({ url: "https://git.jkaindl.de/api/v1/version", throw: false });
          return { ok: r.status === 200, status: r.status, detail: (r.text ?? "").slice(0, 80) };
        } catch (e) {
          return { ok: false, status: 0, detail: String(e && e.message ? e.message : e).slice(0, 120) };
        }
      `);
      if (!erreichbar.ok) {
        const grund = `git.jkaindl.de nicht erreichbar (${erreichbar.status}: ${erreichbar.detail})`;
        for (const punkt of PUNKTE_JE_SEKTION.live) unmeasured(punkt, grund);
        return;
      }
      check(
        "L1 Gitea-API der echten Forge antwortet in erwarteter Form",
        erreichbar.detail.includes("version"),
        `HTTP ${erreichbar.status} · „${erreichbar.detail}“`,
      );

      // Der 303-Befund aus dem Final-Review, diesmal am Original: die Raw-Form
      // /raw/branch/<ref>/ muss über requestUrl bei 200 und echtem Inhalt landen.
      const raw = await cdp.evaluate<{ status: number; ist_json: boolean; detail: string }>(`
        try {
          // Kanonisch seit 9a3c629 (2026-09-06) — "obsidian-plugin-catalog" ist seit
          // 2026-09-07 auf der Forge archiviert (read-only). Muss mit DEFAULT_CATALOG_URL
          // in src/core/settings.ts uebereinstimmen, sonst prueft dieser Checkpoint den
          // falschen (aufgegebenen) Katalog, waehrend er dabei durchweg gruen bleibt.
          const url = "https://git.jkaindl.de/jkaindl/obsidian-catalog/raw/branch/main/catalog.json";
          const r = await requestUrl({ url, throw: false });
          let ist_json = false;
          try { ist_json = typeof JSON.parse(r.text).catalogVersion !== "undefined"; } catch (e) { ist_json = false; }
          return { status: r.status, ist_json, detail: (r.text ?? "").slice(0, 80) };
        } catch (e) {
          return { status: 0, ist_json: false, detail: String(e && e.message ? e.message : e).slice(0, 120) };
        }
      `);
      check(
        "L2 Raw-Form der echten Forgejo-Instanz liefert über requestUrl den Katalog",
        raw.status === 200 && raw.ist_json,
        `HTTP ${raw.status} · JSON erkannt: ${raw.ist_json} · „${raw.detail}“`,
      );
    },
  },

  {
    key: "w48",
    title: "W — W48 b-klein: Token-Weiterleitung, Aktivieren nach Erstinstallation, Prüfsummen, CLI",
    run: async (cdp, forge, cfg, verbindung) => {
      const installViaUrl = async (repo: string, bis: "confirm" | "fertig"): Promise<void> => {
        await closeModals(cdp);
        await clearNotices(cdp);
        await cdp.evaluate(`
          app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:install-from-url`)});
          await new Promise((r) => setTimeout(r, 400));
          const c = [...document.querySelectorAll(".modal-container")].pop();
          const input = c?.querySelector(".modal input");
          input.value = ${JSON.stringify(forge.repoUrl(repo))};
          input.dispatchEvent(new Event("input", { bubbles: true }));
          await new Promise((r) => setTimeout(r, 150));
          return true;
        `);
        await clickModalButton(cdp, "Install");
        if (await waitForModal(cdp, "Install")) await clickModalButton(cdp, "Install"); // HTTP-Warnung
        if (bis === "fertig") {
          const confirm = await waitForModal(cdp, "Install", 8_000);
          if (confirm) await clickModalButton(cdp, "Install");
        }
      };
      await removeTargetPlugin(cdp, cfg);
      await writeSettings(cdp, { catalogs: [], plugins: [], hostSecrets: {}, insecureHttpHosts: [] });
      const giteaHost = new URL(forge.giteaBaseUrl).host;
      await cdp.evaluate(`
        const c = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller;
        c.secretStore.set("w48-token-id", "w48-secret-token");
        c.settings.hostSecrets = { [${JSON.stringify(giteaHost)}]: "w48-token-id" };
        await c.saveSettings();
        return c.secretStore.get("w48-token-id");
      `).then((v) => measured("W-Token im Speicher", String(v)));

      // W1: Token über 303 und 302
      const w1: string[] = [];
      let w1ok = true;
      for (const repo of [REPOS.crosshost, REPOS.crosshost302]) {
        forge.clearLog();
        await installViaUrl(repo, "confirm");
        const fertigC = await waitForModal(cdp, "Install", 8_000);
        if (fertigC) await clickModalButton(cdp, "Install");
        if (await waitForModal(cdp, "Enable", 4_000)) await clickModalButton(cdp, "Later");
        await new Promise((r) => setTimeout(r, 800));
        const log = forge.log();
        const aufForge = log.filter((e) => e.role === "gitea" && e.path.startsWith("/api/v1/repos"));
        const forgeSahToken = aufForge.length > 0 && aufForge.every((e) => e.authorization === "Bearer w48-secret-token" || e.authorization === "token w48-secret-token");
        const fremd = log.filter((e) => e.role === "other");
        const fremdOhne = fremd.length > 0 && fremd.every((e) => e.authorization === null);
        const geschrieben = await fileExists(cdp, `${targetDir(cfg)}/main.js`);
        w1ok = w1ok && forgeSahToken && fremdOhne && geschrieben;
        w1.push(`${repo}: Forge-Anfragen ${aufForge.length} (Kopf: ${[...new Set(aufForge.map((e) => e.authorization))].join("|")}) · fremder Host ${fremd.length} Anfragen, Köpfe ${JSON.stringify([...new Set(fremd.map((e) => e.authorization))])} · main.js geschrieben ${geschrieben}`);
        await removeTargetPlugin(cdp, cfg);
        if (repo === REPOS.crosshost) {
          // W6: der Eintrag aus dieser Quelle steht noch; eine zweite Quelle mit derselben id muss warnen und darf abgebrochen nichts ändern.
          await installViaUrl(REPOS.crosshost302, "confirm");
          const warnung = await waitForModal(cdp, "Install", 8_000);
          if (warnung) await clickModalButton(cdp, "Cancel");
          await new Promise((r) => setTimeout(r, 800));
          const quellen = await cdp.evaluate<string>(`return JSON.stringify(app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.plugins.map((p) => p.ref.repo));`);
          const da = await fileExists(cdp, `${targetDir(cfg)}/main.js`);
          check(
            "W6 zweite Quelle mit bekannter id warnt vor dem Quellentausch; Abbrechen ändert nichts",
            warnung !== null && /Change the source/.test(warnung.title) && /is tracked from/.test(warnung.text) && !quellen.includes("crosshost302") && !da,
            `Dialog: ${warnung ? warnung.title : "keiner"} · verfolgt: ${quellen} · main.js geschrieben: ${da}`,
          );
        }
        // Jede Quelle beginnt ohne verfolgten Eintrag, sonst steht vor „Install“ die Quellentausch-Warnung.
        await writeSettings(cdp, { plugins: [] });
      }
      check("W1 Token geht an die Forge, nicht an den fremden Host (303 und 302, Weg der Installation)", w1ok, w1.join(" || "));
      await cdp.evaluate(`
        const c = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller;
        c.settings.hostSecrets = {}; await c.saveSettings(); c.secretStore.set("w48-token-id", ""); return true;
      `);

      // W2: Aktivieren direkt nach Erstinstallation
      await installViaUrl(REPOS.target, "confirm");
      const w2c = await waitForModal(cdp, "Install", 8_000);
      if (w2c) await clickModalButton(cdp, "Install");
      const enableModal = await waitForModal(cdp, "Enable");
      const vorher = await cdp.evaluate<boolean>(`return !!app.plugins.plugins[${JSON.stringify(TARGET_PLUGIN_ID)}];`);
      if (enableModal) await clickModalButton(cdp, "Enable");
      const aktiv = await pollUntil<boolean>(cdp, `return app.plugins.plugins[${JSON.stringify(TARGET_PLUGIN_ID)}] ? true : null;`, 10_000, 300);
      const inListe = await cdp.evaluate<boolean>(`return app.plugins.enabledPlugins.has(${JSON.stringify(TARGET_PLUGIN_ID)});`);
      check(
        "W2 „Aktivieren“ direkt nach der Erstinstallation schaltet das Plugin ohne Neustart ein",
        enableModal !== null && vorher === false && aktiv === true && inListe,
        `Dialog: ${enableModal ? enableModal.buttons.join("/") : "keiner"} · vor dem Klick geladen: ${vorher} · danach geladen: ${aktiv} · in enabledPlugins: ${inListe}`,
      );

      if (verbindung.ohneCli) {
        bilanz.skipped("W5 CLI outdated, release-notes, preview-update laufen gegen die Dummy-Forge", "mit --ohne-cli abgewählt");
      } else {
        // W5: CLI gegen die Dummy-Forge (Plugin ist jetzt verfolgt, Forge meldet 1.0.0)
        // Die Handler nimmt das Plugin beim Laden an (`registerCliHandler`); deshalb wird die Methode der Klasse für ein Neuladen mitgeschnitten.
        await cdp.evaluate(`
          const id = ${JSON.stringify(PLUGIN_ID)};
          const proto = Object.getPrototypeOf(Object.getPrototypeOf(app.plugins.plugins[id]));
          const orig = proto.registerCliHandler;
          window.__w48cli = {};
          proto.registerCliHandler = function (command, description, flags, handler) { window.__w48cli[command] = handler; return orig.call(this, command, description, flags, handler); };
          try { await app.plugins.disablePlugin(id); await app.plugins.enablePlugin(id); } finally { proto.registerCliHandler = orig; }
          await new Promise((r) => setTimeout(r, 800));
          return true;
        `);
        const ausKeys = await cdp.evaluate<string>(`return Object.keys(window.__w48cli ?? {}).join(",");`);
        const cli = async (name: string, params: Record<string, string>): Promise<string> =>
          cdp.evaluate<string>(`
            const reg = window.__w48cli ?? {};
            const key = Object.keys(reg).find((k) => k === ${JSON.stringify(name)} || k.endsWith(":" + ${JSON.stringify(name)}) || k.endsWith("-" + ${JSON.stringify(name)}));
            if (!key) return "KEIN HANDLER: " + Object.keys(reg).join(",");
            return String(await reg[key](${JSON.stringify(params)}));
          `);
        const tracked = await cdp.evaluate<string>(`return JSON.stringify(app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.plugins.map((p) => p.id));`);
        const aktuell = await cli("outdated", {});
        forge.setVersion("1.1.0");
        const veraltet = await cli("outdated", {});
        const notes = await cli("release-notes", { id: TARGET_PLUGIN_ID });
        const vorschau = await cli("preview-update", { id: TARGET_PLUGIN_ID });
        forge.setVersion("1.0.0");
        const w5ok = veraltet.includes("1.1.0") && !aktuell.includes("1.1.0") && /1\.1\.0/.test(notes) && /1\.1\.0/.test(vorschau) && !veraltet.startsWith("KEIN HANDLER");
        check(
          "W5 CLI outdated, release-notes, preview-update laufen gegen die Dummy-Forge",
          w5ok,
          `Handler: ${ausKeys} · verfolgt: ${tracked} · outdated(1.0.0): ${aktuell.replace(/\s+/g, " ").slice(0, 120)} · outdated(1.1.0): ${veraltet.replace(/\s+/g, " ").slice(0, 160)} · notes: ${notes.replace(/\s+/g, " ").slice(0, 120)} · preview: ${vorschau.replace(/\s+/g, " ").slice(0, 160)}`,
        );
      }
      await removeTargetPlugin(cdp, cfg);
      await writeSettings(cdp, { plugins: [] });

      // W3: Prüfsummen gelistet, nicht ladbar
      // Kein installViaUrl: die Fehlermeldung steht nur wenige Sekunden, ein Warten auf einen Dialog, der nie kommt, würde sie verpassen.
      await closeModals(cdp);
      await clearNotices(cdp);
      await cdp.evaluate(`
        app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:install-from-url`)});
        await new Promise((r) => setTimeout(r, 400));
        const c = [...document.querySelectorAll(".modal-container")].pop();
        const input = c?.querySelector(".modal input");
        input.value = ${JSON.stringify(forge.repoUrl(REPOS.sumlost))};
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 150));
        [...c.querySelectorAll(".modal button")].find((b) => b.textContent.trim() === "Install")?.click();
        return true;
      `);
      const erstesEreignis3 = `
        const t = [...document.querySelectorAll(".notice")].map((n) => n.textContent.trim()).join(" | ");
        if (t.length > 0) return "NOTICE: " + t;
        const m = [...document.querySelectorAll(".modal-container")].pop()?.querySelector(".modal");
        if (m && ![...m.querySelectorAll("input")].length) return "MODAL: " + m.textContent.trim().slice(0, 200);
        return null;
      `;
      let confirm3 = await pollUntil<string>(cdp, erstesEreignis3, 15_000, 50);
      // Die Dummy-Forge spricht http: das Kit fragt vor dem Laden einmal nach („plain HTTP“). Mit „Install“ bestätigen, dann kommt die Meldung.
      if (confirm3?.startsWith("MODAL:") && /plain HTTP/i.test(confirm3)) {
        await clickModalButton(cdp, "Install");
        confirm3 = await pollUntil<string>(cdp, erstesEreignis3, 15_000, 50);
      }
      const notes3 = confirm3 ?? "";
      await closeModals(cdp);
      const w3geschrieben = await fileExists(cdp, `${targetDir(cfg)}/main.js`);
      check(
        "W3 Prüfsummen-Datei gelistet, aber nicht ladbar: Installation bricht mit Meldung ab, nichts geschrieben",
        notes3.startsWith("NOTICE:") && !w3geschrieben,
        `Erstes Ereignis nach „Install“: „${notes3.slice(0, 240)}“ · main.js auf Platte: ${w3geschrieben}`,
      );
      await removeTargetPlugin(cdp, cfg);

      // W4: Großbuchstaben
      await installViaUrl(REPOS.sumupper, "confirm");
      const w4c = await waitForModal(cdp, "Install", 8_000);
      const w4text = w4c?.text ?? "";
      if (w4c) await clickModalButton(cdp, "Install");
      if (await waitForModal(cdp, "Enable", 4_000)) await clickModalButton(cdp, "Later");
      const w4geschrieben = await fileExists(cdp, `${targetDir(cfg)}/main.js`);
      const w4notice = await cdp.evaluate<string>(`return [...document.querySelectorAll(".notice")].map((n) => n.textContent.trim()).join(" | ");`);
      check(
        "W4 Prüfsummen in Großbuchstaben werden angenommen",
        w4geschrieben && !/mismatch/i.test(w4notice + w4text),
        `Confirm: „${w4text.slice(0, 140)}“ · Meldungen: „${w4notice.slice(0, 100)}“ · main.js geschrieben: ${w4geschrieben}`,
      );
      await removeTargetPlugin(cdp, cfg);
      await writeSettings(cdp, { plugins: [], hostSecrets: {} });
      await closeModals(cdp);
    },
  },

  {
    key: "zugang",
    title: "Z — Host entfernen, Prüfsummen-Datei mit Lücke, Übernahme aus der veröffentlichten Fassung",
    run: async (cdp, forge, cfg, verbindung) => {
      /** Adresse über den Befehl eingeben, bis zum Install-Dialog gehen, dort abbrechen. Liefert den Dialog. */
      const abrufViaUrl = async (url: string): Promise<ModalInfo | null> => {
        await closeModals(cdp);
        await clearNotices(cdp);
        await cdp.evaluate(`
          app.commands.executeCommandById(${JSON.stringify(`${PLUGIN_ID}:install-from-url`)});
          await new Promise((r) => setTimeout(r, 400));
          const input = [...document.querySelectorAll(".modal-container")].pop()?.querySelector(".modal input");
          input.value = ${JSON.stringify(url)};
          input.dispatchEvent(new Event("input", { bubbles: true }));
          await new Promise((r) => setTimeout(r, 150));
          return true;
        `);
        await clickModalButton(cdp, "Install");
        let dialog: ModalInfo | null = null;
        // Vor dem Install-Dialog fragt das Plugin bei http nach; erst der Dialog nennt die Plugin-id.
        for (let i = 0; i < 4 && dialog === null; i++) {
          const m = await waitForModal(cdp, "Install", 8_000);
          if (!m) break;
          if (m.text.includes(TARGET_PLUGIN_ID)) dialog = m;
          else await clickModalButton(cdp, "Install");
        }
        if (dialog) await clickModalButton(cdp, "Cancel");
        await closeModals(cdp);
        return dialog;
      };

      /** Host und Token über die Einstellungen eingeben, wie von Hand: „Add host“, dann das Feld der Geheimnis-Zeile. */
      const tokenEingeben = async (stelle: SettingsStelle, host: string, token: string): Promise<boolean> => {
        const zeile = `[...root.querySelectorAll(".asl-secret-row")].find((z) => z.querySelector(".setting-item-name")?.textContent?.trim() === ${JSON.stringify(host)})`;
        await stelle.cdp.evaluate(stelle.inRoot(`
          if (${zeile}) return true;
          const r = [...root.querySelectorAll(".anysource-sideloader-list-row")]
            .find((x) => [...x.querySelectorAll("button")].some((b) => b.textContent.trim() === "Add host"));
          const input = r?.querySelector("input");
          if (!input) return false;
          input.value = ${JSON.stringify(host)};
          input.dispatchEvent(new Event("input", { bubbles: true }));
          [...r.querySelectorAll("button")].find((b) => b.textContent.trim() === "Add host").click();
          return true;
        `));
        const da = await pollUntil<boolean>(stelle.cdp, stelle.inRoot(`return ${zeile} ? true : null;`), 8_000, 200);
        if (da !== true) return false;
        await new Promise((r) => setTimeout(r, 500));
        await stelle.cdp.evaluate(stelle.inRoot(`
          const input = ${zeile}?.querySelector("input");
          if (!input) return false;
          input.value = ${JSON.stringify(token)};
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
          return true;
        `));
        const gespeichert = await pollUntil<boolean>(cdp, `
          const id = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.hostSecrets[${JSON.stringify(host)}];
          return id && app.secretStorage.getSecret(id) === ${JSON.stringify(token)} ? true : null;
        `, 8_000, 200);
        return gespeichert === true;
      };

      /** Beschriftung des Papierkorbs der Token-Zeile: sie unterscheidet die beiden Fassungen am laufenden Code. */
      const papierkorbText = async (): Promise<string> =>
        (await mitSettings(cdp, verbindung, (stelle) =>
          stelle.cdp.evaluate<string>(stelle.inRoot(`
            return [...root.querySelectorAll(".asl-secret-row [aria-label]")].map((e) => e.getAttribute("aria-label")).find((l) => l.startsWith("Remove this host")) ?? "";
          `)),
        )) ?? "";

      /** Jeden Schlüsselbund-Eintrag des Profils mit einem dieser Werte entfernen (die Werte sind erfunden). */
      const raeumeSchluesselbund = async (werte: string[]): Promise<void> => {
        await cdp.evaluate(`
          const werte = ${JSON.stringify(werte)};
          for (const id of app.secretStorage.listSecrets?.() ?? []) {
            if (!werte.includes(app.secretStorage.getSecret(id))) continue;
            if (typeof app.secretStorage.deleteSecret === "function") await app.secretStorage.deleteSecret(id);
            else await app.secretStorage.setSecret(id, "");
          }
          return true;
        `);
      };

      await removeTargetPlugin(cdp, cfg);
      forge.setVersion("1.0.0");

      // ── Z3: Übernahme ────────────────────────────────────────────────────
      // Zuerst und gegen eine eigene Gegenstelle: neue Ports, also Hosts, die der neue Build in diesem Profil nie gesehen hat.
      const z3 = "Z3 Token je Host aus der veröffentlichten Fassung: die neue Fassung sendet ihn ohne neue Eingabe";
      if (verbindung.alt === undefined) {
        bilanz.skipped(z3, "ohne --alt <Build der veröffentlichten Fassung>");
      } else {
        const DATEIEN = ["main.js", "manifest.json", "styles.css"];
        const basis = await cdp.evaluate<string>(`return app.vault.adapter.basePath;`);
        const pluginDir = join(basis, cfg, "plugins", PLUGIN_ID);
        const neu = DATEIEN.map((n) => readFileSync(join(pluginDir, n)));
        const alt = DATEIEN.map((n) => readFileSync(join(verbindung.alt as string, n)));
        const tausche = async (inhalte: Buffer[]): Promise<void> => {
          await cdp.evaluate(`await app.plugins.disablePlugin(${JSON.stringify(PLUGIN_ID)}); return true;`);
          DATEIEN.forEach((n, i) => { writeFileSync(join(pluginDir, n), inhalte[i] as Buffer); });
          await cdp.evaluate(`
            await app.plugins.enablePlugin(${JSON.stringify(PLUGIN_ID)});
            await new Promise((r) => setTimeout(r, 1500));
            return true;
          `);
        };
        const zweite = await startForge();
        const ziele = [
          { base: zweite.giteaBaseUrl, host: new URL(zweite.giteaBaseUrl).host, token: "zt-erfunden-gitea-4711" },
          { base: zweite.rawBaseUrl, host: new URL(zweite.rawBaseUrl).host, token: "zt-erfunden-raw-4712" },
        ];
        /** Je Host ein Abruf; gemessen wird, welche Köpfe an der Gegenstelle ankamen. */
        const abrufe = async (): Promise<{ ok: boolean; spur: string }> => {
          let ok = true;
          const spur: string[] = [];
          for (const ziel of ziele) {
            zweite.clearLog();
            const dialog = await abrufViaUrl(`${ziel.base}/${OWNER}/${REPOS.target}`);
            const koepfe = zweite.log().map((e) => e.authorization);
            const mitToken = koepfe.filter((k) => k !== null && k.endsWith(` ${ziel.token}`)).length;
            const fremd = koepfe.filter((k) => k !== null && !k.endsWith(` ${ziel.token}`)).length;
            ok = ok && dialog !== null && mitToken > 0 && fremd === 0;
            spur.push(`${ziel.host}: Dialog ${dialog !== null}, ${koepfe.length} Anfragen, ${mitToken} mit dem Token dieses Hosts, ${fremd} mit einem anderen`);
          }
          return { ok, spur: spur.join("; ") };
        };
        try {
          await writeSettings(cdp, { catalogs: [], plugins: [], hostSecrets: {}, insecureHttpHosts: [] });
          await tausche(alt);
          const eingegeben = await mitSettings(cdp, verbindung, async (stelle) => {
            let ok = true;
            for (const ziel of ziele) ok = (await tokenEingeben(stelle, ziel.host, ziel.token)) && ok;
            return ok;
          });
          const textAlt = await papierkorbText();
          const vorher = await abrufe();
          await tausche(neu);
          const textNeu = await papierkorbText();
          const nachher = await abrufe();
          check(
            z3,
            eingegeben === true && textAlt !== "" && textNeu !== "" && textAlt !== textNeu && vorher.ok && nachher.ok,
            `eingegeben: ${eingegeben} · Papierkorb alt „${textAlt}“ / neu „${textNeu}“ · alt: ${vorher.spur} · neu: ${nachher.spur}`,
          );
        } finally {
          // Der neue Build gehört zurück, auch nach einem Abbruch: sonst misst alles Weitere die alte Fassung.
          await tausche(neu);
          await writeSettings(cdp, { hostSecrets: {}, hostSecretsBefore: {}, plugins: [] });
          await raeumeSchluesselbund(ziele.map((z) => z.token));
          await zweite.stop();
        }
      }

      // ── Z1: Host entfernen ───────────────────────────────────────────────
      const host = "entfernen.example.test";
      const token = "zt-erfunden-entfernen-4713";
      await writeSettings(cdp, { catalogs: [], plugins: [], hostSecrets: {}, insecureHttpHosts: [] });
      await mitSettings(cdp, verbindung, async (stelle) => {
        const eingegeben = await tokenEingeben(stelle, host, token);
        const id = await cdp.evaluate<string>(`return app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.hostSecrets[${JSON.stringify(host)}] ?? "";`);
        await new Promise((r) => setTimeout(r, 500));
        const geklickt = await clickReal(
          stelle.cdp,
          stelle.el(`[...root.querySelectorAll(".asl-secret-row")]
            .find((z) => z.querySelector(".setting-item-name")?.textContent?.trim() === ${JSON.stringify(host)})
            ?.querySelector('[aria-label^="Remove this host"]')`),
          150,
        );
        const rueckfrage = await waitForModal(stelle.cdp, "Remove", 8_000);
        if (rueckfrage) await clickModalButton(stelle.cdp, "Remove");
        await pollUntil<boolean>(cdp, `
          return ${JSON.stringify(host)} in app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.hostSecrets ? null : true;
        `, 8_000, 200);
        await new Promise((r) => setTimeout(r, 500));
        const danach = await cdp.evaluate<{ hostWeg: boolean; eintragLeer: boolean; halter: number }>(`
          const id = ${JSON.stringify(id)};
          return {
            hostWeg: !(${JSON.stringify(host)} in app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.hostSecrets),
            eintragLeer: id !== "" && !app.secretStorage.getSecret(id),
            halter: (app.secretStorage.listSecrets?.() ?? []).filter((e) => app.secretStorage.getSecret(e) === ${JSON.stringify(token)}).length,
          };
        `);
        const nennt = /token this plugin stored on this device is deleted/i.test(rueckfrage?.text ?? "");
        check(
          "Z1 „Host entfernen“: die Rückfrage nennt das Löschen des gespeicherten Tokens, danach ist der Schlüsselbund-Eintrag leer",
          eingegeben && geklickt && rueckfrage !== null && nennt && danach.hostWeg && danach.eintragLeer && danach.halter === 0,
          `eingegeben: ${eingegeben} · Klick: ${geklickt} · Rückfrage: „${rueckfrage?.text.slice(0, 320) ?? "keine"}“ · Host weg: ${danach.hostWeg} · Eintrag ${id} leer: ${danach.eintragLeer} · Einträge mit dem Wert: ${danach.halter}`,
        );
        return true;
      });
      await raeumeSchluesselbund([token]);

      // ── Z2: Prüfsummen-Datei nennt eine Datei nicht ──────────────────────
      await writeSettings(cdp, { catalogs: [], plugins: [], hostSecrets: {} });
      const dialog = await abrufViaUrl(forge.repoUrl(REPOS.sumpartial));
      const geschrieben = await fileExists(cdp, `${targetDir(cfg)}/main.js`);
      check(
        "Z2 Prüfsummen-Datei ohne Zeile für eine Datei: der Install-Dialog nennt die Datei",
        dialog !== null && /checksum file of this release does not list/i.test(dialog.text) && dialog.text.includes("styles.css") && !geschrieben,
        `Dialog: „${dialog?.text.slice(0, 400) ?? "keiner"}“ · main.js geschrieben: ${geschrieben}`,
      );
      await removeTargetPlugin(cdp, cfg);
    },
  },

];

// --- Vault-Aufbau ------------------------------------------------------------

/** Staging-Vault aus dem getrackten Fixture herstellen. Eigener Modus, weil Obsidian den
 *  Vault danach neu öffnen muss: `buildVault` setzt `workspace.json` und `data.json`
 *  zurück, und eine laufende Instanz hält beides im Speicher. */
function setupVault(): void {
  const vaultDir = stagingVaultDir(REPO_NAME);
  const log = buildVault({ repoRoot: REPO_ROOT, vaultDir, fixtureDir: FIXTURE_DIR, pluginId: PLUGIN_ID });
  for (const zeile of log) console.log(`  ${zeile}`);
  console.log(
    `\nVault: ${vaultDir}\n` +
      "Ist er Obsidian noch unbekannt, einmal von Hand als Vault öffnen (danach genügt der Link).\n" +
      `  open "obsidian://open?vault=${REPO_NAME}"\n` +
      `  npm run smoke:gui -- --vault ${REPO_NAME}`,
  );
}

// --- Lauf --------------------------------------------------------------------

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.has("setup")) {
    setupVault();
    return;
  }

  const portArg = args.value("port");
  if (!portArg) {
    throw new Error(
      "--port fehlt. Der Treiber hat keinen Standardport: 9222 ist die reguläre Instanz, an der andere Sessions hängen. " +
        "Zweitinstanz mit eigenem Profil und Port starten (Kopf dieser Datei).",
    );
  }
  const port = Number(portArg);
  const vault = args.value("vault") ?? REPO_NAME;
  const keep = args.has("keep");
  const ohneNetz = args.has("ohne-netz");
  const ohneCli = args.has("ohne-cli");
  const alt = args.value("alt");
  const sectionArg = args.value("section");

  const sections = sectionArg ? SECTIONS.filter((s) => s.key === sectionArg) : SECTIONS;
  if (sections.length === 0) {
    throw new Error(`Unbekannter --section ${sectionArg}. Bekannt: ${SECTIONS.map((s) => s.key).join(", ")}`);
  }

  const forge = await startForge();
  console.log(
    `Lokale Forge: gitea ${forge.giteaBaseUrl} · raw ${forge.rawBaseUrl} · fremder Host ${forge.otherBaseUrl}`,
  );
  console.log(`GUI-Smoke — Obsidian auf Port ${port}, Vault „${vault}“`);

  const cdp = await attachTo("workspace", port, vault);
  if (!cdp) {
    await forge.stop();
    throw new Error(
      `Kein Obsidian-Workspace-Fenster auf Port ${port} für Vault „${vault}“. ` +
        `Läuft die Zweitinstanz mit --remote-debugging-port=${port} und ist der Vault in ihrer obsidian.json eingetragen ` +
        "(Rezept im Kopf dieser Datei)?",
    );
  }

  // Außerhalb des `try`, damit das `finally` auch nach einem Abbruch mitten im Lauf
  // zurückschreiben kann.
  let previousSettings: string | null = null;
  let configDir = ".obsidian";
  /** `ungeklaert` bricht nicht ab, darf aber auch nicht im Protokoll nach oben rutschen —
   *  die Warnung gehoert neben die Bilanz, wo sie noch gelesen wird. */
  const herkunftsWarnungen: string[] = [];

  // Dieselbe Aufraeumarbeit wie im `finally` unten — als eigene Funktion, damit der
  // SIGINT/SIGTERM-Handler sie aufrufen kann, ohne Code zu duplizieren. Ein Ctrl-C mitten
  // im Lauf ueberspringt das `finally` NICHT (try/catch-Semantik), sondern beendet den
  // Node-Prozess sofort — ohne eigenen Handler bleibt der Smoke-Zielordner
  // `.obsidian/plugins/asl-smoke-target` im Vault stehen und die umgestellten Settings
  // ebenso (gemessen: der naechste Lauf liest den Rest als "im Vault bereits installiertes
  // Plugin" und ueberspringt seinen ganzen Installations-Zweig, still).
  const cleanupState = async (): Promise<void> => {
    await closeModals(cdp).catch(() => undefined);
    if (!keep) {
      await removeTargetPlugin(cdp, configDir).catch(() => undefined);
      await cdp
        .evaluate(`
          for (const leaf of app.workspace.getLeavesOfType(${JSON.stringify(VIEW_TYPE)})) leaf.detach();
          return true;
        `)
        .catch(() => undefined);
    }
    if (previousSettings !== null) {
      const endstand = await cdp
        .evaluate<string>(`
          const plugin = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller;
          if (!plugin) return "(Plugin weg)";
          for (const key of Object.keys(plugin.settings)) delete plugin.settings[key];
          Object.assign(plugin.settings, JSON.parse(${JSON.stringify(previousSettings)}));
          if (plugin.__smokeSecretStore) { plugin.secretStore = plugin.__smokeSecretStore; delete plugin.__smokeSecretStore; }
          await plugin.saveSettings();
          await new Promise((r) => setTimeout(r, ${istAbgebrochen() ? 0 : 600}));
          const pfad = app.vault.configDir + "/plugins/" + ${JSON.stringify(PLUGIN_ID)} + "/data.json";
          return JSON.stringify(JSON.parse(await app.vault.adapter.read(pfad)));
        `)
        .catch(() => "(Fehler)");
      const soll = JSON.stringify(JSON.parse(previousSettings) as unknown);
      console.log(
        endstand === soll
          ? "Einstellungen zurückgeschrieben: data.json byte-gleich"
          : `Einstellungen ABWEICHUNG in data.json:\n  vorher:  ${soll}\n  nachher: ${endstand}`,
      );
    }
    await releaseAlwaysOnTop(cdp).catch(() => undefined);
  };

  // Vor der ersten Mutation anmelden; derselbe Schritt laeuft im Normalweg (`zustand.schliesse()` im `finally`).
  const zustand = beimAbbruch(async () => {
    await cleanupState();
    await forge.stop().catch(() => undefined);
  }, "Wirt-Zustand zuruecksetzen");

  try {
    await cdp.mitschnitt((zeile) => { console.log(`  [renderer] ${zeile}`); });

    // Ohne Fokus drosselt Chromium den Renderer: der DOM bleibt leer, während die App-API den Zustand
    // korrekt meldet. `requireVisible` holt das Fenster dieser Instanz nach vorn — ein `osascript activate`
    // träfe stattdessen die reguläre Obsidian-Instanz (gemessen von kl-w19, 2026-10-12).
    await requireVisible(cdp);

    const vaultName = await cdp.evaluate<string>(`return window.app ? app.vault.getName() : "";`);
    if (!vaultName) throw new Error("Obsidians `app` ist im Renderer nicht erreichbar.");
    if (vaultName !== vault) {
      throw new Error(
        `Verbunden mit Vault „${vaultName}“, erwartet war „${vault}“. Der Smoke läuft nur gegen ` +
          "seinen Staging-Vault — gegen einen Arbeitsvault gemessen wäre das Ergebnis unbelegt " +
          "(Dach-AGENTS.md § Staging-Vaults).",
      );
    }
    console.log(`Vault: ${vaultName}`);

    // ── Laeuft dieser Lauf ueberhaupt gegen den eigenen Stand? ────────────
    //
    // VOR dem Neuladen, damit ein Abbruch den Vault unberuehrt laesst.
    //
    // `manifest.version` ist dafuer strukturell blind: der Arbeitsstand traegt dieselbe
    // Nummer wie der zuletzt deployte. Gemessen am 2026-09-02 in genau diesem Repo —
    // `npm run smoke:gui` deployt NICHT (nur `--setup` tut das), der Vault trug noch das
    // alte `main.js`, und der neue Pruefpunkt E9 blieb rot, obwohl der Fix im Quelltext
    // stand. Die Zeit ging fuer die Suche nach einem Fehler drauf, den es nicht gab.
    //
    // ⚠️ Der Pfad kommt aus der LAUFENDEN Instanz, nicht aus `stagingVaultDir(REPO_NAME)`:
    // der Treiber dockt per `--vault` an ein beliebiges Fenster an, und ein Check gegen den
    // Staging-Pfad pruefte dann eine Datei, die mit dem Lauf nichts zu tun hat. Geprueft
    // wird, was gemessen wird.
    const ort = await cdp.evaluate<{ basePath: string; configDir: string }>(`
      return { basePath: app.vault.adapter.basePath, configDir: app.vault.configDir };
    `);
    requireEigenerBuild(
      join(ort.basePath, ort.configDir, "plugins", PLUGIN_ID, "main.js"),
      // Der zweite Pfad ist der Unterschied zwischen "belegt" und "nicht widerlegt": ohne
      // ihn kann der Guard nur eine Store-Installation ausschliessen, nicht den eigenen
      // Stand nachweisen.
      join(REPO_ROOT, "main.js"),
      (meldung) => { herkunftsWarnungen.push(meldung); },
    );

    // Das Plugin NEU LADEN, bevor irgendetwas gemessen wird. `npm run deploy` ersetzt nur
    // die Dateien; die laufende Instanz behält den alten Code im Speicher — ohne diesen
    // Schritt meldet der Smoke den zuletzt geladenen Stand als Ergebnis für den gerade
    // gebauten.
    // Frisches Profil: Vertrauensdialog bestätigen, Restricted Mode aufheben, Plugin laden — erst danach
    // gibt es überhaupt etwas neu zu laden.
    const vorbereitet = await bereiteInstanzVor(cdp, { pluginIds: [PLUGIN_ID], nurVault: REPO_NAME, sprache: "en" });
    console.log(`Instanz: ${vorbereitet.hinweis}`);
    const plugin = await cdp.evaluate<{ ok: boolean; version?: string }>(`
      const id = ${JSON.stringify(PLUGIN_ID)};
      if (app.plugins.plugins[id]) {
        await app.plugins.disablePlugin(id);
        await new Promise((r) => setTimeout(r, 400));
      }
      await app.plugins.enablePlugin(id);
      await new Promise((r) => setTimeout(r, 1500));
      const p = app.plugins.plugins[id];
      return p ? { ok: true, version: p.manifest.version } : { ok: false };
    `);
    if (!plugin.ok) {
      throw new Error(
        `Plugin ${PLUGIN_ID} ist nicht aktiv (${vorbereitet.hinweis}). ` +
          "Fehlt es im Vault: `npm run build && npm run smoke:gui -- --setup`.",
      );
    }
    // Die Version aus der DEPLOYTEN Datei, nicht aus `plugin.manifest`: Obsidian liest die
    // Manifeste beim Start und behält sie im Speicher — ein Deploy danach aktualisiert den
    // geladenen Code, aber nicht diese Angabe (json_viewer-Befund 2026-08-22).
    configDir = await configDirOf(cdp);
    const deployt = await cdp.evaluate<string>(`
      try {
        const pfad = app.vault.configDir + "/plugins/" + ${JSON.stringify(PLUGIN_ID)} + "/manifest.json";
        return JSON.parse(await app.vault.adapter.read(pfad)).version ?? "?";
      } catch (e) { return "?"; }
    `);
    console.log(`Plugin-Version: ${deployt} deployt, ${plugin.version ?? "?"} beim App-Start registriert\n`);

    // Der Smoke-Zielordner traegt IMMER die feste id `asl-smoke-target` (scripts/forge-server.ts)
    // — ein Rest aus einem per SIGINT/SIGTERM abgebrochenen frueheren Lauf ist daran erkennbar,
    // BEVOR dieser Lauf selbst etwas installiert. Ohne diesen Punkt liest ein spaeterer
    // Abschnitt den Rest als "im Vault bereits installiertes Plugin" und ueberspringt seinen
    // Installations-Zweig still.
    const leftoverTarget = await cdp.evaluate<boolean>(`
      return app.vault.adapter.exists(${JSON.stringify(targetDir(configDir))});
    `);
    check(
      "Kein liegen gebliebener Smoke-Zielordner aus einem abgebrochenen frueheren Lauf",
      !leftoverTarget,
      leftoverTarget
        ? `${targetDir(configDir)} gefunden und entfernt — vermutlich Ctrl-C/Crash im vorigen Lauf vor dessen Aufraeumen; dieser Lauf faehrt normal weiter`
        : "kein Rest im Vault",
    );
    if (leftoverTarget) await removeTargetPlugin(cdp, configDir);

    await closeExtraLeaves(cdp).catch(() => undefined);
    previousSettings = await cdp.evaluate<string>(
      `return JSON.stringify(app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings ?? {});`,
    );

    for (const section of sections) {
      console.log(`── ${section.title}`);
      await section.run(cdp, forge, configDir, { port, vault, ohneNetz, ohneCli, alt });
      console.log("");
    }
  } finally {
    // Aufräumen hängt nie am Ergebnis: auch ein abgebrochener Lauf gibt den Vault so
    // zurück, wie er ihn vorgefunden hat. Derselbe Schritt wie beim Abbruch (`beimAbbruch` oben).
    if (keep) console.log(`(--keep: ${TARGET_PLUGIN_ID} bleibt im Vault stehen)`);
    await zustand.schliesse();
    if (istAbgebrochen()) return;   // das Modul druckt die Bilanz und beendet den Prozess selbst
    cdp.close();
  }

  for (const w of herkunftsWarnungen) console.log(w);
  bilanz.abschluss();
  if (SEKTION_ARG) {
    console.log(`Teillauf: Sektion ${SEKTION_ARG}, ${PUNKTE.length} von ${PUNKTE_ALLE.length} Punkten im Soll — kein Beleg für die übrigen.`);
  }
}

runDriver(main);
