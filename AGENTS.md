# AGENTS — anysource-sideloader

Beschaffung und Update von Plugin-Artefakten aus Git-Forges (GitHub, GitLab, Forgejo, Gitea, raw URLs), inklusive subscribable Kataloge. Spec: `../../docs/superpowers/specs/2026-09-01-anysource-sideloader-design.md` (Dach).

## Zuschnitt

Dieses Plugin **besitzt** Beschaffung & Update von Plugin-Artefakten — Erkennung des Forge-Typs, Release-/Asset-Abfrage, Checksummen-Prüfung, Installation. Es **bewertet keine Plugin-Inhalte** (kein Code-Review, kein Ranking, kein Store-Ersatz) und besitzt **kein Retrieval/keine Abläufe anderer Plugins** — es liefert nur das Artefakt.

## Architektur

Der ganze Code liegt als App im Kit: `obsidian-kit` `src/apps/anysource-sideloader/`, hier vendort unter `src/vendor/kit-app/anysource-sideloader/`. Eigen sind nur `src/main.ts` (Klasse `extends Plugin`, ruft `mountAnysourceSideloader`), Manifest, `styles.css`, Doku, GUI-Smoke und der Verdrahtungstest `tests/obsidian/wiring.test.ts`. Eigener Plugin-Code trägt die Beweislast (Dach-`AGENTS.md`).

- App `core/` ist obsidian-/DOM-/node-frei; Netzwerk läuft ausschließlich über einen injizierten `HttpPort`, Forge-Adapter (`core/forge/`) sind pure URL-Bau-/Parse-Funktionen (`npm run check:pure` prüft die vendorte Kopie).
- App `obsidian/` ist die dünne Schale: `controller.ts` (Zustand, Befehle, Startprüfung), `http.ts` (`requestWithTimeout`, Frist 60 s), die Geheimnis-Zeile des Kits (`secret-setting`, Kennung je Host mit Vault-Salz) für Tokens im Schlüsselbund, Settings-Tab, Flows. GUI-Smoke und Aufnahmen greifen über `app.plugins.plugins["anysource-sideloader"].controller` zu.

Befehle am Obsidian-CLI gebaut und bewiesen (2026-12-04, 41 von 41 Aufrufen in einer Zweitinstanz, `plugin-check` sechs von sechs), ungetaggt; Release liegt beim Dach. Sie leben in der App (`obsidian/cli.ts`) und lesen nur: Installieren, Aktualisieren, Entfernen und das Eintragen eines Prüfergebnisses bleiben in der Oberfläche; README § „Command line“.

## Kit-Vendoring

Kit-Module kommen ausschließlich über `tools/sync-kit.sh`, nie von Hand kopiert oder editiert. Eine Fachänderung heißt: im Kit ändern (`src/apps/anysource-sideloader/`, Tests unter `tests/apps/anysource-sideloader/`), Kit-Tag abwarten, hier den Pin in `tools/kit-sync.json` heben, `sh tools/sync-kit.sh`, `npm run styles`, Gate. `styles.css` ist die erzeugte Kopie von `ANYSOURCE_SIDELOADER_CSS` plus `SETTING_BODY_HOST_CSS` (kommt mit dem `settings_walker` herein und wird vom Kit-Vertrag verlangt, obwohl die App `settingBodyHost` nicht ruft).

## Release-Notes: fremder Text im Modal

Das Modal `ReleaseNotesModal` rendert Release-Notes aus dem Katalog, also fremden Text, in zwei Schichten: davor `neutralizeModelMarkdown` (code-kit `safe-markdown`: entfernt Code-Elemente, macht `<` zu `&lt;` und Bilder zu Text), danach läuft das Rendern über `renderMarkdownGuarded` (obsidian-kit `dom-guard`), das am DOM Fernquellen entfernt und gefährliche Link-Ziele (`javascript:`, `data:`, `file:`, `app:`, `obsidian:`) kappt. `allowObsidianLinks` bleibt aus. Gemessen im echten Obsidian (Zweitinstanz, 1.15.1, 2026-12-02): ohne den Wächter bleiben `obsidian://`-, `file://`- und `app://`-Links im Modal anklickbar, mit ihm haben sie kein `href`, `https` bleibt. Ein gekappter Link verliert nur das `href`, `styles.css` nimmt ihm Farbe und Unterstrich.

Die Linearitätsprobe im Kit (`tests/apps/anysource-sideloader/release-notes-modal-render.test.ts`) misst mit `pruefeLinear` den Quotienten statt einer absoluten Zeitgrenze, weil eine feste Grenze unter Last kippt (7 s bei Load 320).

## UI-Sprache

EN/DE nach PROF-OBS-07: die App-Texte stehen in `strings.ts` der App (`ANYSOURCE_SIDELOADER_STRINGS_EN/DE`, kein `obsidian`-Import); EN ist kanonisch, jeder Schlüssel steht in beiden Sprachen mit denselben Platzhaltern (Kit-Test `tests/apps/anysource-sideloader/strings.test.ts`). Die Sprache setzt `mountAnysourceSideloader` als Erstes (`initPluginLanguage`), eine Einstellung dafür gibt es nicht (wie docs-mirror); ein Wechsel der Obsidian-Sprache greift nach dem Neuladen des Plugins. Befehlsnamen sind `cmd.*`-Schlüssel nach UI-STANDARD §11 (Dialog-Befehl endet auf „…“), die Ids bleiben. Die Hilfe-Zeile kommt mit Kit-Texten aus `helpSettingDefinitionFor`. Neuer Nutzertext kommt als Schlüssel in beide Wörterbücher, nie als Literal an die Aufrufstelle.

## UI-Abweichungen

Deklarationspflicht nach `../../UI-STANDARD.md` §1a: abweichen ist erlaubt, stillschweigend abweichen nicht.

### Listen im Settings-Tab als Gruppe statt über `settingBodyHost`

**Abweichung:** Kataloge und Token-Hosts werden als `type: "group"` mit **je einer Definition pro Zeile** gezeichnet (`catalogItems()`/`tokenItems()`), nicht über `settingBodyHost(setting)` aus dem Kit — den nutzen Nachbar-Repos, und er ist hier sogar schon vendored.

**Grund:** Eine Liste aus echten Setting-Zeilen ist das, wofür Obsidian 1.13 `SettingDefinitionGroup.items` eingeführt hat — sie erbt natives Styling und wird von der Settings-Suche gefunden. `settingBodyHost` leert die Zeile und nimmt ihr die `setting-item`-Klasse; für die Suche ist der Inhalt danach ein blinder Fleck.

`gilt-solange:` Obsidian `SettingDefinitionGroup.items` unterstützt **und** die Settings-Suche Gruppen-Items indiziert. Fällt eines davon weg, ist `settingBodyHost(setting)` der Rückweg; der Umbau ist auf die beiden `*Items()`-Methoden begrenzt.

## Verweise

- Dach-Regeln: `../../AGENTS.md` (Kit-first, Zuständigkeits-Zuschnitt, REGISTRY, UI-STANDARD, Release-/Store-Prozess).
- Lösungs-Registry: `../../REGISTRY.md`.
- UI-Bausteine (Hub-Tabs, Confirm-Modal, Geheimnis-Zeile): `../../UI-STANDARD.md`.
