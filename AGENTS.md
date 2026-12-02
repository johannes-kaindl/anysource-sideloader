# AGENTS — anysource-sideloader

Beschaffung und Update von Plugin-Artefakten aus Git-Forges (GitHub, Forgejo, Gitea, raw URLs), inklusive subscribable Kataloge. Spec: `../docs/superpowers/specs/2026-09-01-anysource-sideloader-design.md` (Dach).

## Zuschnitt

Dieses Plugin **besitzt** Beschaffung & Update von Plugin-Artefakten — Erkennung des Forge-Typs, Release-/Asset-Abfrage, Checksummen-Prüfung, Installation. Es **bewertet keine Plugin-Inhalte** (kein Code-Review, kein Ranking, kein Store-Ersatz) und besitzt **kein Retrieval/keine Abläufe anderer Plugins** — es liefert nur das Artefakt.

## Architektur

- `src/core/**` ist obsidian-/DOM-/node-frei; Netzwerk läuft ausschließlich über einen injizierten `HttpPort`, Forge-Adapter (`src/core/forge/`) sind pure URL-Bau-/ Parse-Funktionen.
- `src/obsidian/**` ist die dünne Schale: `requestUrl`-Transport, `SecretComponent` für Tokens im Schlüsselbund (`secrets.ts`, übernommen aus `calendar-notes`), Settings-Tab, Hub-UI.

## Kit-Vendoring

Kit-Module kommen ausschließlich über `tools/sync-kit.sh`, nie von Hand kopiert oder editiert.

## Release-Notes: fremder Text im Modal

Das Modal `ReleaseNotesModal` rendert Release-Notes aus dem Katalog, also fremden Text, in zwei Schichten: davor `neutralizeModelMarkdown` (code-kit `safe-markdown`: entfernt Code-Elemente, macht `<` zu `&lt;` und Bilder zu Text), danach läuft das Rendern über `renderMarkdownGuarded` (obsidian-kit `dom-guard`), das am DOM Fernquellen entfernt und gefährliche Link-Ziele (`javascript:`, `data:`, `file:`, `app:`, `obsidian:`) kappt. `allowObsidianLinks` bleibt aus. Gemessen im echten Obsidian (Zweitinstanz, 1.15.1, 2026-12-02): ohne den Wächter bleibt ein `obsidian://`-Link im Modal anklickbar, mit ihm hat er kein `href`; Bericht im Dach-Cockpit (Welle 40, Besuch). Ein gekappter Link verliert nur das `href`, `styles.css` nimmt ihm Farbe und Unterstrich.

Die Linearitätsprobe `tests/obsidian/release-notes-modal-render.test.ts` misst mit `pruefeLinear` den Quotienten statt einer absoluten Zeitgrenze, weil eine feste Grenze unter Last kippt (7 s bei Load 320).

## UI-Sprache

EN/DE nach PROF-OBS-07: `src/i18n/strings.ts` ist rein (kein `obsidian`-Import) und hält beide Wörterbücher; EN ist kanonisch, jeder Schlüssel steht in beiden Sprachen mit denselben Platzhaltern (`tests/i18n/strings.test.ts`). Die Sprache setzt `main.ts` einmalig als erste Zeile in `onload` (`initPluginLanguage`), eine Einstellung dafür gibt es nicht (wie docs-mirror); ein Wechsel der Obsidian-Sprache greift nach dem Neuladen des Plugins. Befehlsnamen sind `cmd.*`-Schlüssel nach UI-STANDARD §11 (Dialog-Befehl endet auf „…“), die Ids bleiben. Die Hilfe-Zeile kommt mit Kit-Texten aus `helpSettingDefinitionFor`. Neuer Nutzertext kommt als Schlüssel in beide Wörterbücher, nie als Literal an die Aufrufstelle.

## UI-Abweichungen

Deklarationspflicht nach `../UI-STANDARD.md` §1a: abweichen ist erlaubt, stillschweigend abweichen nicht.

### Listen im Settings-Tab als Gruppe statt über `settingBodyHost`

**Abweichung:** Kataloge und Token-Hosts werden als `type: "group"` mit **je einer Definition pro Zeile** gezeichnet (`catalogItems()`/`tokenItems()`), nicht über `settingBodyHost(setting)` aus dem Kit — den nutzen Nachbar-Repos, und er ist hier sogar schon vendored.

**Grund:** Eine Liste aus echten Setting-Zeilen ist das, wofür Obsidian 1.13 `SettingDefinitionGroup.items` eingeführt hat — sie erbt natives Styling und wird von der Settings-Suche gefunden. `settingBodyHost` leert die Zeile und nimmt ihr die `setting-item`-Klasse; für die Suche ist der Inhalt danach ein blinder Fleck.

`gilt-solange:` Obsidian `SettingDefinitionGroup.items` unterstützt **und** die Settings-Suche Gruppen-Items indiziert. Fällt eines davon weg, ist `settingBodyHost(setting)` der Rückweg; der Umbau ist auf die beiden `*Items()`-Methoden begrenzt.

## Verweise

- Dach-Regeln: `../AGENTS.md` (Kit-first, Zuständigkeits-Zuschnitt, REGISTRY, UI-STANDARD, Release-/Store-Prozess).
- Lösungs-Registry: `../REGISTRY.md`.
- UI-Bausteine (Hub-Tabs, Confirm-Modal, SecretComponent-Zeile): `../UI-STANDARD.md`.
