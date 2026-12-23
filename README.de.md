# AnySource Sideloader

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/LICENSE) [![Release](https://img.shields.io/github/v/release/johannes-kaindl/anysource-sideloader)](https://github.com/johannes-kaindl/anysource-sideloader/releases/latest) ![Obsidian](https://img.shields.io/badge/obsidian-1.16.2%2B%20%C2%B7%20desktop%20%26%20mobile-7c3aed)

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/anysource-sideloader/main/docs/images/hero.png" width="820" alt="The plugin's settings tab: two pending updates with Update and Release notes buttons, and a list of installed plugins with their versions and forge hosts"></p>

Obsidian-Plugins von jeder Git-Forge installieren und aktualisieren — GitHub, GitLab, Forgejo, Gitea oder rohe URLs — inklusive abonnierbarer Plugin-Kataloge, ohne auf den Community Store zu warten.

*Also available in English: [`README.md`](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/README.md).*

## Warum es das gibt

Nicht jedes Plugin, das man nutzen will, steht im Community Store: eigene Plugins, interne Plugins einer Organisation in einem privaten Repository und Plugins auf einer selbst gehosteten Forge wie Forgejo oder Gitea. AnySource Sideloader installiert und aktualisiert sie direkt von ihren Release-Seiten und hält sie so aktuell, wie der Store es für seine eigenen Plugins tut — mit sichtbarer Prüfung, Release-Notes und einer Bestätigung, bevor etwas angewendet wird. Es ergänzt den Store, statt ihn zu ersetzen: Plugins, die man bereits aus dem Store hat, bleiben unangetastet, solange man sie nicht ausdrücklich verfolgen lässt.

Es nimmt außerdem einen einzelnen Ausfallpunkt heraus. Der Store hängt an GitHub, und wird das Konto eines Maintainers geflaggt, können seine Plugins über Nacht unauffindbar werden — ein solcher Flag hat an einem einzigen Tag 21 Plugins verschwinden lassen, keines davon mit einem Code-Problem. Ein Plugin, dessen Release auch auf einer anderen Forge liegt, bleibt installierbar.

Warum dieser zweite Weg zählt und was er kostet, steht in [Why releases should not depend on one place](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/explanation/why-one-channel.md) (englisch).

## Funktionen

- **Jede Git-Forge als Quelle** — GitHub, GitLab (gitlab.com oder eine eigene Instanz, auch unter einem Unterpfad), Forgejo, Gitea oder eine rohe Datei-URL. Der Forge-Typ wird aus der eingefügten Repo-URL erkannt; pro Quelle ist nichts zu konfigurieren.
- **Abonnierbare Kataloge** — ein Katalog ist eine JSON-Datei, die Plugins auflistet. Versionen kommen immer live von der Forge des jeweiligen Plugins, nie aus dem Katalog.
- **Alles liegt im Einstellungs-Tab**, wo Obsidian Plugins ohnehin verwaltet — keine zusätzliche Seitenleiste, und das Layout ist Obsidians eigenes.
- **Erkennt Plugins, die schon da sind.** Installierte, aber unverwaltete Plugins werden erkannt und lassen sich mit einem Klick übernehmen, oder alle auf einmal — ohne Neuinstallation, ohne Versionsverlust.
- **Prüfsummen-Verifikation**: Trägt ein Release eine Datei `checksums.sha256`, werden die heruntergeladenen Assets dagegen geprüft, bevor etwas geschrieben wird. Fehlt sie, sagt es der Dialog, und du entscheidest.
- **Keine stille Übernahme durch eine zweite Quelle**: Installieren oder Verfolgen einer Plugin-ID, die du schon aus einem anderen Repository verfolgst, fragt vorher und nennt beide Adressen.
- **Private Repositories** über Zugriffstokens pro Host, abgelegt in Obsidians Schlüsselbund.
- **Nichts passiert ohne Bestätigung** — jede Installation und jedes Update ist eine bewusste, sichtbare Handlung, und Updates werden nie automatisch angewendet.

## Voraussetzungen

- Obsidian **1.16.2** oder neuer.
- Läuft auf **Desktop und Mobile**; kein Node, keine Laufzeit-Abhängigkeiten, keine externen Binaries.
- Eine Netzwerkverbindung zu der Forge, die die Plugins hostet, und zu den Hosts deiner Kataloge (ein Katalog auf `git.jkaindl.de` ist ab Werk abonniert; du kannst ihn entfernen). Sonst sendet das Plugin nirgendwohin etwas; eine Forge kann einen Download an ihren Dateispeicher weiterleiten.

## Installation

**Community-Plugin-Liste (empfohlen):** *Einstellungen* → *Community-Plugins* → *Durchsuchen* → nach **AnySource Sideloader** suchen → installieren und aktivieren. Obsidian hält es dann aktuell.

**Von Hand**, falls der Store es nicht liefern kann: die Schritte unten. Eine so installierte Kopie aktualisiert sich selbst, sobald du für sie **Track for updates** wählst.

Die Schritte sind auf **macOS, Linux und Windows dieselben**. Du musst deinen Vault nicht auf der Festplatte suchen und keine versteckten Ordner sichtbar machen.

1. **Community-Plugins erlauben.** Einstellungen → Community-Plugins; bietet die Seite **„Exit Restricted mode"** an, zuerst darauf klicken. Ein Plugin, das exakt richtig liegt, lädt im eingeschränkten Modus trotzdem nicht — ohne Fehlermeldung, die das sagen würde.
2. **Die drei Dateien herunterladen** vom [neuesten GitHub-Release](https://github.com/johannes-kaindl/anysource-sideloader/releases/latest): [`main.js`](https://github.com/johannes-kaindl/anysource-sideloader/releases/latest/download/main.js), [`manifest.json`](https://github.com/johannes-kaindl/anysource-sideloader/releases/latest/download/manifest.json) und [`styles.css`](https://github.com/johannes-kaindl/anysource-sideloader/releases/latest/download/styles.css). Diese Links zeigen immer auf das neueste Release.
3. **Den Plugin-Ordner aus Obsidian heraus öffnen** — weiterhin unter Community-Plugins auf das Ordner-Symbol neben *Installed plugins* klicken (*Open plugins folder*). Der Dateimanager öffnet sich direkt in `<vault>/.obsidian/plugins/`.
4. **Dort einen Ordner `anysource-sideloader` anlegen** und die drei Dateien direkt hineinlegen.
5. **Auf *Reload plugins* klicken** und **AnySource Sideloader** einschalten. Kein Neustart nötig.

Ausführlich, mit Ordner-Aufbau und Fehlersuche: [Install by hand](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/manual-install.md) (englisch).

## Bedienung

**Ein Plugin hinzufügen.** Den Befehl **Plugin von URL installieren…** (englische Oberfläche: *Install plugin from URL…*) ausführen und eine Repository-URL einfügen — die Startseite des Repos, nicht ein Link auf ein Release oder eine Datei:

```
https://github.com/user/repo
https://git.jkaindl.de/jkaindl/some-plugin
```

Der Forge-Typ wird automatisch erkannt. → [Add sources and catalogs](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/add-sources-and-catalogs.md)

<a href="https://raw.githubusercontent.com/johannes-kaindl/anysource-sideloader/main/docs/images/install-url.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/anysource-sideloader/main/docs/images/thumbs/install-url.png" width="380" alt="Das Fenster Install plugin from URL mit eingetragener Repository-Adresse"></a><br><sub>Vorschau anklicken für die volle Größe</sub>


**Einen Katalog abonnieren.** Ein Katalog ist eine JSON-Datei, die mehrere Plugins auflistet und sich per URL abonnieren lässt (Einstellungen des Plugins, Abschnitt **Catalogs**). Einer ist ab Werk abonniert, damit die Liste beim ersten Start nicht leer ist; die vom Autor dieses Repos gepflegten Plugins erscheinen als:

```
https://git.jkaindl.de/jkaindl/obsidian-catalog/raw/branch/main/catalog.json
```

Er liegt in einem eigenen Repository statt in diesem: Ein Katalog listet, *was es gibt*, und das hängt nicht am Release-Takt dieses Clients. → [Catalog format](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/reference/catalog-format.md)

<img src="https://raw.githubusercontent.com/johannes-kaindl/anysource-sideloader/main/docs/images/catalog.png" width="820" alt="Die Sektion Browse catalogs: Einträge als installiert mit verfügbarem Update, installiert und aktuell, installiert aber nicht verfolgt und nicht installiert">


**Schon Plugins installiert?** Sie werden erkannt, nicht ignoriert. Ein Katalog-Eintrag, dessen Plugin bereits vorhanden ist, bietet **Track for updates** statt Install an, und **Track all N installed** erledigt den ganzen Satz. Das ist wichtig, weil Update-Prüfungen nur *verwaltete* Plugins abdecken. → [Adopt existing plugins](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/adopt-existing-plugins.md)

**Prüfen und aktualisieren.** **Check now**, das Kommando `check-updates` oder einmal beim Start. Jede Zeile trägt ihren eigenen Knopf — **Check**, solange nichts ansteht, **Update to `<version>`**, sobald ein neueres Release bekannt ist. Vor dem Anwenden werden die Release-Notes gezeigt, und ohne Bestätigung passiert nichts. Der Sideloader aktualisiert sich selbst auf demselben Weg. → [Keep plugins up to date](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/update-plugins.md)

**Private Repositories.** Tokens liegen pro Forge-Host in Obsidians Schlüsselbund — nie in `data.json`, nie im Klartext. → [Private repositories](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/private-repositories.md)

<img src="https://raw.githubusercontent.com/johannes-kaindl/anysource-sideloader/main/docs/images/tokens.png" width="820" alt="Die Sektion Connection: ein Forge-Host mit verdecktem Token-Feld und Zeigen-Knopf im Schlüsselbund, Papierkorb-Knopf zum Entfernen und ein Feld für einen weiteren Host">

## Kommandozeile

Das Plugin ergänzt Befehle in der Kommandozeilen-Schnittstelle von Obsidian (sie muss in den allgemeinen Einstellungen von Obsidian eingeschaltet sein; die Schnittstelle gibt es seit Obsidian 1.12.2, dieses Plugin braucht ohnehin 1.16.2). Sie laufen als `obsidian <befehl>`, arbeiten gegen die laufende Desktop-App und antworten auf Englisch. Für einen Vault, der nicht der Standard-Vault ist, steht `vault=<Name>` **vor** dem Befehl, sonst kommt `Error: Command … not found`. Der Exit-Code des Kommandozeilen-Werkzeugs ist auch bei Fehlern 0: Ein Fehler ist eine Zeile, die mit `Error: ` beginnt, oder mit `format=json` eine Antwort mit `ok: false`.

**Alle Befehle außer `check-updates` lesen nur.** Installieren, Aktualisieren, Entfernen, Verfolgen und die Katalogliste bleiben in der App, wo die heiklen Schritte bestätigt werden. `check-updates` schreibt genau eines: welche verfolgten Plugins ein neueres Release haben, in die Einstellungen des Plugins.

| Befehl | Parameter | Was er tut |
|---|---|---|
| `anysource-sideloader:status` | | Nennt die Befehle, die Zahl der verfolgten Plugins, bekannter Updates und Kataloge, und ob beim Start geprüft wird |
| `anysource-sideloader:list` | `id=`, `limit=` (Standard 50) | Die verfolgten Plugins: Version auf der Platte, notierte Version, bekanntes Update aus der letzten Prüfung, Quelle. Lokal, ohne Anfrage |
| `anysource-sideloader:outdated` | `id=` | Fragt die Quelle jedes verfolgten Plugins (oder eines) nach dem neuesten Release und nennt die neueren |
| `anysource-sideloader:release-notes` | `id=` (Pflicht), `limit=` (Standard 10) | Die Notizen aller Releases, die neuer sind als die notierte Version |
| `anysource-sideloader:preview-update` | `id=` (Pflicht) | Was ein Update brächte: Release-Version, Prüfsummen-Urteil, eine gewechselte Plugin-ID, ein unter derselben Version ausgetauschtes Release |
| `anysource-sideloader:check-updates` | `id=`, `dry-run` | Wie **Check now**: fragt die Quellen und trägt ein, welche Plugins ein neueres Release haben. Installiert nichts |
| `anysource-sideloader:preview-install` | `url=` (Pflicht), `id=` | Was eine Installation aus einer Repository-Adresse brächte: Plugin-ID und Version, Prüfsummen-Urteil, was die App vorher fragen würde |
| `anysource-sideloader:catalog-list` | `query=`, `limit=` (Standard 50) | Die Einträge der abonnierten Kataloge, je mit dem, was der Vault davon schon hat |

Die Beispiele stammen aus einem Probelauf mit erfundenen Plugins und einer nachgestellten Forge auf demselben Rechner.

```text
$ obsidian anysource-sideloader:list
5 tracked plugins; 1 with an update known from the last check.
alpha: 1.0.0 (recorded 1.0.0), update to 1.1.0 known, http://127.0.0.1:59568/invented/alpha
beta: not on disk (recorded 2.0.0), http://127.0.0.1:59568/invented/beta
gamma: manifest unreadable (recorded 1.0.0), http://127.0.0.1:59568/invented/gamma
…

$ obsidian anysource-sideloader:outdated id=alpha
Checked 1 plugin, newer releases found: 1. Nothing was recorded.
alpha: 1.0.0 -> 1.2.0

$ obsidian anysource-sideloader:release-notes id=alpha limit=1
2 releases of alpha are newer than the recorded version 1.0.0.
== 1.2.0 ==
Invented notes for 1.2.0
Second line.
1 more not shown (limit=1)

$ obsidian anysource-sideloader:preview-update id=alpha
alpha: release 1.2.0 is newer than the recorded 1.0.0; updating stays in the app.
source: http://127.0.0.1:59568/invented/alpha
recorded 1.0.0, on disk 1.0.0, release 1.2.0; checksums match
files: main.js, manifest.json
notes: Invented notes for 1.2.0 Second line.
```

Mit `format=json` (Antworten auf die tragenden Felder gekürzt). Ein unter derselben Version ausgetauschtes Release, eine Quelle, die jetzt ein anderes Plugin liefert, und eine Quelle, die ausfällt:

```text
$ obsidian anysource-sideloader:preview-update id=beta format=json
{"ok":true,"effect":"none","data":{"release_version":"2.0.0","newer":false,"checksums":"absent","release_replaced":true,"would_refuse":null,"app_asks":["release exchanged under the same version","update"], …}, …}

$ obsidian anysource-sideloader:preview-update id=delta format=json
{"ok":true,"effect":"none","data":{"delivered_id":"stranger","would_refuse":"id-changed","app_asks":[], …}, …}

$ obsidian anysource-sideloader:preview-update id=broken format=json
{"ok":false,"error":{"code":"failed","message":"could not read the source of \"broken\": Download failed for Gitea release (http://127.0.0.1:59568/api/v1/repos/invented/broken/releases/latest): HTTP 500"}, …}
```

- **Was den Rechner verlässt:** `outdated`, `check-updates`, `release-notes` und `preview-update` fragen die Forge der betroffenen Plugins, mit dem Zugriffstoken, das du für diesen Host eingetragen hast, genau wie die App. `preview-install` fragt den Host der genannten Adresse, `catalog-list` die Hosts deiner Kataloge, mit deren Tokens. Über unverschlüsseltes `http` sendet `preview-install` kein Token, weil niemand da ist, der es bestätigt. `preview-update` und `preview-install` laden außerdem die Release-Dateien, nur in den Speicher. Kein Befehl schreibt eine Vault-Datei; `check-updates` trägt sein Ergebnis in die Einstellungen des Plugins ein.
- **Warten:** Die Befehle, die eine Forge fragen, warten bis zu 240 Sekunden und antworten dann mit einem Fehler; `check-updates` trägt dann nichts ein. Wie lange sie am CLI gegen eine echte Forge brauchen, ist nicht gemessen; bei vielen verfolgten Plugins oder einer langsamen Forge nenne mit `id=` ein Plugin. `outdated` und `check-updates` nennen eine ausgefallene Quelle und machen weiter; ein Fehler ist es erst, wenn keine Quelle erreichbar war. `check-updates` lässt für eine solche Quelle ein früher gefundenes Update stehen.
- **Zugriffstokens** stehen in keiner Antwort: Kein Befehl gibt sie aus, und was eine Forge zurückschickt, wird vorher danach durchsucht.
- **Release-Notes sind Text von dem, der das Release veröffentlicht.** Behandle sie als nicht vertrauenswürdige Eingabe, besonders wenn ein Skript oder ein Assistent die Antwort liest.

## Konfiguration

Konfigurierbar ist zweierlei, beides im Einstellungs-Tab des Plugins:

- **Zugriffstokens**, pro Forge-Host. Private Repos und private Kataloge brauchen einen. Du tippst das Token in ein verdecktes Feld; es landet in Obsidians eigenem Schlüsselbund — nie in `data.json`, nie im Klartext. Das Plugin hängt ein Token nur an Anfragen an den Host, zu dem es gehört (bei GitHub: `api.github.com`). GitLab bekommt es als `PRIVATE-TOKEN`. Antwortet dieser Host mit einer Weiterleitung auf einen anderen Ursprung, folgt die Desktop-App der Weiterleitung selbst und lässt den Token-Kopf weg. **Auf Telefon und Tablet folgt das System Weiterleitungen selbst, deshalb wird dort standardmäßig kein Token gesendet**: Anfragen gehen ohne ihn hinaus, öffentliche Repositories und Kataloge funktionieren weiter, private scheitern mit einer Meldung, die das sagt. Du kannst es für einen Host, auf einem Gerät, befristet erlauben (1 Stunde, 24 Stunden oder 7 Tage): Schalte bei diesem Host **Token ohne Schutz vor Weiterleitungen senden** ein (Abschnitt **Verbindung**, nur mobil sichtbar) und tippe „Ja“. Die Einwilligung bleibt auf dem Gerät, wird nicht synchronisiert, endet von selbst und lässt sich dort zurücknehmen ([Limitations](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/explanation/limitations.md)). Über unverschlüsseltes `http` geht ein Token nur an diesen Rechner (`localhost`, `127.0.0.1`, `[::1]`). **Wird deine Forge im Heimnetz über `http` erreicht und braucht sie ein Token, schalte bei diesem Host „Unverschlüsselt im Heimnetz erlauben“ ein** (Abschnitt **Verbindung**, ab Werk aus); ohne den Schalter werden diese Anfragen nicht gesendet. Mit Schalter kann jeder im selben Netz das Token mitlesen, nimm deshalb wenn möglich `https`. Genau das trägt den Organisations-Fall: eine private Forgejo-/Gitea-Instanz mit internen Plugins und einem Katalog, und Mitglieder authentifizieren sich mit einem Token, der auf diesen Host begrenzt ist.
- **Beim Start nach Updates suchen** (standardmäßig an). Führt kurz nach dem Start eine Prüfung aus. Sie liest nur; angewendet wird ohne Bestätigung nie etwas.

Vollständige Liste der Einstellungen, Kommandos und dessen, was in `data.json` steht: [Settings and commands](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/reference/settings-and-commands.md).

## Wie es funktioniert

- Trägt ein Release eine Datei `checksums.sha256`, wird jedes heruntergeladene Asset vor der Installation dagegen geprüft; eine Abweichung blockiert die Installation.
- Keine stillen Auto-Updates: Jedes Update ist eine bewusste, sichtbare Handlung, der die Release-Notes der neuen Version vorausgehen.
- Ein ID-Wechsel-Schutz verhindert, dass ein bösartiges oder falsch konfiguriertes Release stillschweigend die Plugin-ID austauscht, an die eine Installation gebunden ist.

Was Prüfsummen belegen und was nicht, steht im [security model](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/explanation/security-model.md) — lesenswert, bevor man etwas installiert, das man nicht selbst geschrieben hat.

## Dokumentation

- **[Dokumentations-Index](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/README.md)** — Tutorial, How-to-Anleitungen, Referenz und Hintergrund (englisch, damit es nur eine Fassung gibt, die altern kann).
- **[Getting started](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/tutorial.md)** — von null zum ersten per Sideload installierten Plugin.
- **[Troubleshooting](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/troubleshooting.md)** — eine Meldung oder ein Symptom, die Ursache und was zu tun ist.

## Bekannte Grenzen

Ein Plugin zu installieren führt fremden Code mit vollem Zugriff auf die Obsidian-API aus, und der Bestätigungsdialog ist die einzige Schranke; Prüfsummen belegen Übertragungsintegrität, nicht Authentizität. Private GitHub-Quellen sind aus einem gemessenen Grund experimentell, und der Raw-Fallback kennt nur die Branch-Namen `main` und `master`.

Die vollständige Liste — mit dem, was gemessen ist, und dem, was nicht — steht in [Known limitations](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/explanation/limitations.md) und im [security model](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/explanation/security-model.md).

## Lizenz

- **Code:** AGPL-3.0-or-later ([`LICENSE`](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/LICENSE)).
- **Keine Laufzeit-Abhängigkeiten.** Der Code des Plugins liegt im eigenen `obsidian-kit` (mit `code-kit`) und ist nach `src/vendor/` kopiert; jede Datei trägt ihre Herkunftsangabe.
