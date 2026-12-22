// vendored from obsidian-kit@0.161.0, src/apps/anysource-sideloader/strings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { defineStrings, t as kitT } from "../../code-kit/i18n";

/**
 * Alle Nutzertexte (PROF-OBS-07, UI-STANDARD §10). EN ist kanonisch und Store-Publikum, DE vollständig;
 * die Schlüsselmengen und Platzhalter prüft `tests/apps/anysource-sideloader/strings.test.ts`. Platzhalter sind positional ({0}, {1}, …), wie im Kit-`t`.
 * Zählformen: `<base>.one` bei genau 1, sonst `<base>.many`; die Aufrufstelle wählt.
 * Kein Fachbegriff ohne Auflösung in `desc` (Dach-AGENTS.md §10).
 *
 * `errors.*` erscheinen als Notice („The action failed: …“) und werden im Plugin-Repo in `docs/how-to/troubleshooting.md`
 * wörtlich (englisch) zitiert — beides gemeinsam ändern.
 * Befehlsnamen `cmd.*` folgen UI-STANDARD §11 (Verb plus Gegenstand, Dialog-Befehle enden auf „…“); die Ids bleiben.
 */
export const ANYSOURCE_SIDELOADER_STRINGS_EN = {
  "cmd.openStore": "Open settings",
  "cmd.checkUpdates": "Check for updates",
  "cmd.installFromUrl": "Install plugin from URL…",

  "settings.checkOnStartup.name": "Check for updates on startup",
  "settings.checkOnStartup.desc": "Compares installed versions against the newest release of each source when Obsidian starts. Updates are never installed automatically.",
  "settings.catalogs.name": "Catalogs",
  "settings.catalogs.desc": "Catalog URLs this vault subscribes to. A catalog is a JSON list of plugins; versions always come live from each plugin's own forge.",
  "settings.catalogAdd": "Add catalog URL",
  "settings.catalogs.list": "Subscribed catalogs",
  "settings.catalogs.empty": "No catalog subscribed yet.",
  "settings.catalogs.field": "Catalog URL",
  "settings.catalogs.invalid": "Enter a full address, e.g. https://example.com/catalog.json.",
  "settings.catalogs.new": "Add catalog",
  "settings.catalogs.edit": "Edit catalog",
  "settings.tokens.desc": "One token per forge host, stored in the Obsidian keychain (not synced with the vault). Needed for private repositories and private catalogs.",
  "settings.tokenHost": "Host, e.g. git.example.com",
  "settings.tokenAdd": "Add host",
  "settings.tokenRemove": "Remove this host (the keychain entry itself is kept by Obsidian)",
  "settings.insecureHttp": "Allow unencrypted on the home network ({0})",
  "settings.insecureHttpDesc": "Warning: the token then travels unencrypted over http, and anyone on the network can read it. Only for a server in your own home network. Addresses on this computer work without it.",
  "errors.insecureToken": "The token for {0} was not sent over unencrypted http. If this is a server in your own home network, turn on “Allow unencrypted on the home network” for this host under Settings → AnySource Sideloader → Tokens.",
  "errors.gitlabTokenMobile": "The access token for {0} was not sent: on mobile, AnySource Sideloader does not use tokens with GitLab yet. Public GitLab projects work without a token; use the desktop app for private ones.",
  "settings.checkUpdates.name": "Check for updates now",
  "settings.checkUpdates.desc": "Compares every tracked plugin against the newest release of its source. Only plugins you track are checked — track them under \"Browse catalogs\".",
  "settings.checkUpdatesButton": "Check now",
  "settings.checkRunning": "Checking for updates…",
  "settings.area.updates": "Updates",
  "settings.area.updatesDesc": "Look for newer versions and install them",
  "settings.area.installed": "Installed plugins",
  "settings.area.installedDesc": "Plugins this one keeps up to date",
  "settings.area.catalogsDesc": "Where to find plugins",
  "settings.sectionBrowse": "Browse catalogs",
  "settings.catalogLoading": "Loading catalogs…",
  "settings.catalogReload": "Reload catalogs",

  "errors.downloadFailed": "Download failed for {0}: HTTP {1}",
  "errors.downloadFailedAt": "Download failed for {0} ({1}): HTTP {2}",
  "errors.what.githubRelease": "GitHub release",
  "errors.what.gitlabRelease": "GitLab release",
  "errors.what.githubReleaseList": "GitHub release list",
  "errors.what.gitlabReleaseList": "GitLab release list",
  "errors.what.giteaRelease": "Gitea release",
  "errors.what.giteaReleaseList": "Gitea release list",
  "errors.requiredAssetMissing": "Required asset missing from the release: {0}",
  "errors.manifestNotLoaded": "manifest.json could not be loaded",
  "errors.manifestInvalidId": "Manifest has no valid id",
  "errors.manifestMissingFields": "Manifest has no name/version",
  "errors.invalidPluginId": "Invalid plugin id: {0}",
  "errors.notJson": "Response is not JSON",
  "errors.notARelease": "Response is not a release (tag_name missing)",
  "errors.notAReleaseList": "Response is not a release list",
  "errors.catalogNotObject": "Catalog: not an object",
  "errors.catalogVersionUnsupported": "Catalog: catalogVersion {0} is not supported",
  "errors.catalogNameMissing": "Catalog: name is missing",
  "errors.checksumVerificationFailed": "Checksum verification failed for {0}: the downloaded files are not written",
  "errors.unexpectedFileName": "Unexpected file name in the release, not written: {0}",
  "errors.manifestMismatch": "manifest.json does not match the plugin ({0}), nothing written",
  "errors.pluginWriteFailed": "Writing the plugin files failed, previous version restored: {0}",

  "notices.updatesAvailable.one": "{0} plugin update available — see the AnySource Sideloader settings",
  "notices.updatesAvailable.many": "{0} plugin updates available — see the AnySource Sideloader settings",
  "notices.upToDate": "All sideloaded plugins are up to date.",
  "notices.installed": "Installed {0} {1}.",
  "notices.updated": "Updated {0} to {1}.",
  "notices.checksumMismatch": "Checksum mismatch — installation aborted.",
  "notices.secretConflict": "AnySource Sideloader: enter the access token for {0} again in the settings. The keychain already holds a different value under the plugin's own entry, so the entry you picked earlier stays in use.",
  "notices.invalidSource": "Could not detect a supported source (GitHub, GitLab, Forgejo/Gitea, or a raw file URL) from this address.",
  "notices.checkFailed": "Update check for \"{0}\" failed: {1}",
  "notices.checkFailedMany": "{0} update checks failed (first: \"{1}\" — {2})",
  "notices.actionFailed": "The action failed: {0}",
  "notices.adopted": "Now tracking {0} {1} for updates.",
  "notices.adoptedAll.one": "Now tracking {0} installed plugin for updates.",
  "notices.adoptedAll.many": "Now tracking {0} installed plugins for updates.",
  "notices.adoptFailed": "Could not track {0}: {1}",
  "notices.nothingTracked": "No plugins are tracked yet — track your installed ones under \"Browse catalogs\" in these settings.",

  "confirm.installTitle": "Install {0}?",
  "confirm.updateTitle": "Update {0} {1} → {2}?",
  "confirm.checksumAbsent": "This release carries no checksum file; the download cannot be verified.",
  "confirm.httpSource": "This source uses plain HTTP; the download is not encrypted in transit.",
  "confirm.idChanged": "The source now serves a plugin with id \"{1}\" instead of \"{0}\". This would overwrite a different plugin — aborted.",
  "confirm.install": "Install",
  "confirm.update": "Update",
  "confirm.cancel": "Cancel",
  "confirm.enableNow": "Enable the plugin now?",
  "confirm.enable": "Enable",
  "confirm.later": "Later",
  "confirm.sourceLine": "Source: {0}",
  "confirm.idLine": "ID: {0}",
  "confirm.versionLine": "Version: {0}",
  "confirm.releaseChangedTitle": "{0} {1} has changed since you installed it",
  "confirm.releaseChangedMessage": "The source now serves different files under the same version number than the ones installed here. Either the release was rebuilt, or it was replaced. Only continue if you expect that.",
  "confirm.removeCatalogTitle": "Remove this catalog?",
  "confirm.removeCatalogMessage": "{0}\nThe plugins of this catalog no longer appear under \"Browse catalogs\". Plugins you already installed stay installed.",
  "confirm.removeHostTitle": "Remove the token entry for \"{0}\"?",
  "confirm.removeHostMessage": "Requests to this host go out without a token from now on, which fails for private repositories. The keychain entry itself is kept by Obsidian.",
  "confirm.removeTitle": "Remove \"{0}\"?",
  "confirm.removeMessage": "This turns the plugin off and deletes its files from this vault. Its stored data (data.json) is kept.",
  "confirm.remove": "Remove",
  "confirm.overwriteTitle": "Overwrite existing plugin \"{0}\"?",
  "confirm.overwriteWarning": "A plugin folder for id \"{0}\" already exists but is not tracked by AnySource Sideloader as one of its installs. Continuing will overwrite it with the files from this source.",

  "installUrl.title": "Install plugin from URL",
  "installUrl.placeholder": "https://github.com/owner/repo",
  "installUrl.fieldDesc": "The front page of the repository, not a link to a release or a file. GitHub, GitLab, Forgejo, Gitea and raw file URLs are recognised.",

  "releaseNotes.empty": "This release has no notes.",

  "store.searchPlaceholder": "Search name, description, or tag…",
  "store.noCatalogs": "No catalogs are configured yet. Add one under \"Subscribed catalogs\" above.",
  "store.noCatalogEntries": "No catalog could be loaded ({0}).",
  "store.noMatches": "No plugins match this search.",
  "store.byAuthor": "by {0}",
  "store.install": "Install",
  "store.releaseNotesAction": "Release notes",
  "store.check": "Check",
  "store.reportIssue": "Report an issue",
  "store.remove": "Remove",
  "store.noInstalled": "No plugins are sideloaded yet. Install one from \"Browse catalogs\", or with the \"Install plugin from URL…\" command.",
  "store.upToDateStatus": "Up to date",
  "store.update": "Update",
  "store.updateTo": "Update to {0}",
  "store.noUpdates": "Everything up to date.",
  "store.manage": "Track for updates",
  "store.manageAll": "Track all {0} installed",
  "store.installedUnmanaged": "Installed {0} — not tracked",
  "store.installedCurrent": "Installed {0}",
  "store.installedOutdated": "Installed {0} — {1} available",
} as const;

export type StringKey = keyof typeof ANYSOURCE_SIDELOADER_STRINGS_EN;

export const ANYSOURCE_SIDELOADER_STRINGS_DE: Record<StringKey, string> = {
  "cmd.openStore": "Einstellungen öffnen",
  "cmd.checkUpdates": "Auf Updates prüfen",
  "cmd.installFromUrl": "Plugin von URL installieren…",

  "settings.checkOnStartup.name": "Beim Start auf Updates prüfen",
  "settings.checkOnStartup.desc": "Vergleicht beim Start von Obsidian die installierten Versionen mit dem neuesten Release jeder Quelle. Updates werden nie automatisch installiert.",
  "settings.catalogs.name": "Kataloge",
  "settings.catalogs.desc": "Katalog-URLs, die dieser Vault abonniert. Ein Katalog ist eine JSON-Liste von Plugins; die Versionen kommen immer live von der Forge des jeweiligen Plugins.",
  "settings.catalogAdd": "Katalog-URL hinzufügen",
  "settings.catalogs.list": "Abonnierte Kataloge",
  "settings.catalogs.empty": "Noch kein Katalog abonniert.",
  "settings.catalogs.field": "Katalog-URL",
  "settings.catalogs.invalid": "Gib eine vollständige Adresse an, z. B. https://example.com/catalog.json.",
  "settings.catalogs.new": "Katalog hinzufügen",
  "settings.catalogs.edit": "Katalog bearbeiten",
  "settings.tokens.desc": "Ein Token pro Forge-Host, abgelegt im Schlüsselbund von Obsidian (wird nicht mit dem Vault synchronisiert). Nötig für private Repositories und private Kataloge.",
  "settings.tokenHost": "Host, z. B. git.example.com",
  "settings.tokenAdd": "Host hinzufügen",
  "settings.tokenRemove": "Diesen Host entfernen (den Schlüsselbund-Eintrag selbst behält Obsidian)",
  "settings.insecureHttp": "Unverschlüsselt im Heimnetz erlauben ({0})",
  "settings.insecureHttpDesc": "Warnung: Der Token geht dann unverschlüsselt über http, jeder im selben Netz kann ihn mitlesen. Nur für einen Server im eigenen Heimnetz. Adressen auf diesem Rechner gehen auch ohne.",
  "errors.insecureToken": "Der Token für {0} wurde nicht unverschlüsselt über http geschickt. Ist das ein Server im eigenen Heimnetz, schalte unter Einstellungen → AnySource Sideloader → Tokens bei diesem Host „Unverschlüsselt im Heimnetz erlauben“ ein.",
  "errors.gitlabTokenMobile": "Der Token für {0} wurde nicht geschickt: Mobil nutzt AnySource Sideloader bei GitLab noch keine Token. Öffentliche GitLab-Projekte gehen ohne Token; für private nimm die Desktop-App.",
  "settings.checkUpdates.name": "Jetzt auf Updates prüfen",
  "settings.checkUpdates.desc": "Vergleicht jedes verfolgte Plugin mit dem neuesten Release seiner Quelle. Geprüft werden nur Plugins, die du verfolgst — das richtest du unter „Kataloge durchsuchen“ ein.",
  "settings.checkUpdatesButton": "Jetzt prüfen",
  "settings.checkRunning": "Suche nach Updates…",
  "settings.area.updates": "Updates",
  "settings.area.updatesDesc": "Neue Versionen suchen und installieren",
  "settings.area.installed": "Installierte Plugins",
  "settings.area.installedDesc": "Plugins, die dieses Plugin aktuell hält",
  "settings.area.catalogsDesc": "Wo es Plugins zu finden gibt",
  "settings.sectionBrowse": "Kataloge durchsuchen",
  "settings.catalogLoading": "Kataloge werden geladen…",
  "settings.catalogReload": "Kataloge neu laden",

  "errors.downloadFailed": "Download von {0} fehlgeschlagen: HTTP {1}",
  "errors.downloadFailedAt": "Download von {0} ({1}) fehlgeschlagen: HTTP {2}",
  "errors.what.githubRelease": "GitHub-Release",
  "errors.what.gitlabRelease": "GitLab-Release",
  "errors.what.githubReleaseList": "GitHub-Release-Liste",
  "errors.what.gitlabReleaseList": "GitLab-Release-Liste",
  "errors.what.giteaRelease": "Gitea-Release",
  "errors.what.giteaReleaseList": "Gitea-Release-Liste",
  "errors.requiredAssetMissing": "Im Release fehlt eine benötigte Datei: {0}",
  "errors.manifestNotLoaded": "manifest.json konnte nicht geladen werden",
  "errors.manifestInvalidId": "Das Manifest enthält keine gültige ID",
  "errors.manifestMissingFields": "Das Manifest enthält keinen Namen oder keine Version",
  "errors.invalidPluginId": "Ungültige Plugin-ID: {0}",
  "errors.notJson": "Die Antwort ist kein JSON",
  "errors.notARelease": "Die Antwort ist kein Release (tag_name fehlt)",
  "errors.notAReleaseList": "Die Antwort ist keine Release-Liste",
  "errors.catalogNotObject": "Katalog: kein Objekt",
  "errors.catalogVersionUnsupported": "Katalog: catalogVersion {0} wird nicht unterstützt",
  "errors.catalogNameMissing": "Katalog: Name fehlt",
  "errors.checksumVerificationFailed": "Prüfsummenkontrolle für {0} fehlgeschlagen: Die heruntergeladenen Dateien werden nicht geschrieben",
  "errors.unexpectedFileName": "Unerwarteter Dateiname im Release, nicht geschrieben: {0}",
  "errors.manifestMismatch": "manifest.json passt nicht zum Plugin ({0}), nichts geschrieben",
  "errors.pluginWriteFailed": "Die Plugin-Dateien ließen sich nicht schreiben, die vorige Fassung steht wieder: {0}",

  "notices.updatesAvailable.one": "{0} Plugin-Update verfügbar — siehe die Einstellungen von AnySource Sideloader",
  "notices.updatesAvailable.many": "{0} Plugin-Updates verfügbar — siehe die Einstellungen von AnySource Sideloader",
  "notices.upToDate": "Alle verfolgten Plugins sind aktuell.",
  "notices.installed": "{0} {1} installiert.",
  "notices.updated": "{0} auf {1} aktualisiert.",
  "notices.checksumMismatch": "Prüfsumme stimmt nicht überein — Installation abgebrochen.",
  "notices.secretConflict": "AnySource Sideloader: Gib den Zugriffstoken für {0} in den Einstellungen neu ein. Im Schlüsselbund steht unter dem eigenen Eintrag des Plugins schon ein anderer Wert, deshalb gilt weiter der früher ausgewählte.",
  "notices.invalidSource": "Aus dieser Adresse ließ sich keine unterstützte Quelle erkennen (GitHub, GitLab, Forgejo/Gitea oder eine rohe Datei-URL).",
  "notices.checkFailed": "Update-Prüfung für „{0}“ fehlgeschlagen: {1}",
  "notices.checkFailedMany": "{0} Update-Prüfungen fehlgeschlagen (erste: „{1}“ — {2})",
  "notices.actionFailed": "Die Aktion ist fehlgeschlagen: {0}",
  "notices.adopted": "{0} {1} wird jetzt auf Updates verfolgt.",
  "notices.adoptedAll.one": "{0} installiertes Plugin wird jetzt auf Updates verfolgt.",
  "notices.adoptedAll.many": "{0} installierte Plugins werden jetzt auf Updates verfolgt.",
  "notices.adoptFailed": "{0} ließ sich nicht verfolgen: {1}",
  "notices.nothingTracked": "Es werden noch keine Plugins verfolgt — richte das für deine installierten Plugins in diesen Einstellungen unter „Kataloge durchsuchen“ ein.",

  "confirm.installTitle": "{0} installieren?",
  "confirm.updateTitle": "{0} {1} → {2} aktualisieren?",
  "confirm.checksumAbsent": "Dieses Release enthält keine Prüfsummen-Datei; der Download lässt sich nicht verifizieren.",
  "confirm.httpSource": "Diese Quelle nutzt unverschlüsseltes HTTP; der Download ist unterwegs nicht verschlüsselt.",
  "confirm.idChanged": "Die Quelle liefert jetzt ein Plugin mit der ID „{1}“ statt „{0}“. Das würde ein anderes Plugin überschreiben — abgebrochen.",
  "confirm.install": "Installieren",
  "confirm.update": "Aktualisieren",
  "confirm.cancel": "Abbrechen",
  "confirm.enableNow": "Das Plugin jetzt aktivieren?",
  "confirm.enable": "Aktivieren",
  "confirm.later": "Später",
  "confirm.sourceLine": "Quelle: {0}",
  "confirm.idLine": "ID: {0}",
  "confirm.versionLine": "Version: {0}",
  "confirm.releaseChangedTitle": "{0} {1} hat sich seit der Installation geändert",
  "confirm.releaseChangedMessage": "Die Quelle liefert unter derselben Versionsnummer jetzt andere Dateien als die hier installierten. Entweder wurde das Release neu gebaut oder ersetzt. Fahre nur fort, wenn du das erwartest.",
  "confirm.removeCatalogTitle": "Diesen Katalog entfernen?",
  "confirm.removeCatalogMessage": "{0}\nDie Plugins dieses Katalogs erscheinen dann nicht mehr unter „Kataloge durchsuchen“. Bereits installierte Plugins bleiben installiert.",
  "confirm.removeHostTitle": "Den Token-Eintrag für „{0}“ entfernen?",
  "confirm.removeHostMessage": "Anfragen an diesen Host gehen künftig ohne Token hinaus; für private Repositories schlägt das fehl. Den Schlüsselbund-Eintrag selbst behält Obsidian.",
  "confirm.removeTitle": "„{0}“ entfernen?",
  "confirm.removeMessage": "Das schaltet das Plugin ab und löscht seine Dateien aus diesem Vault. Seine gespeicherten Daten (data.json) bleiben erhalten.",
  "confirm.remove": "Entfernen",
  "confirm.overwriteTitle": "Vorhandenes Plugin „{0}“ überschreiben?",
  "confirm.overwriteWarning": "Ein Plugin-Ordner für die ID „{0}“ existiert bereits, wird aber von AnySource Sideloader nicht als eigene Installation verfolgt. Wenn du fortfährst, wird er mit den Dateien dieser Quelle überschrieben.",

  "installUrl.title": "Plugin von URL installieren",
  "installUrl.placeholder": "https://github.com/owner/repo",
  "installUrl.fieldDesc": "Die Startseite des Repositorys, nicht ein Link auf ein Release oder eine Datei. GitHub, GitLab, Forgejo, Gitea und rohe Datei-URLs werden erkannt.",

  "releaseNotes.empty": "Dieses Release hat keine Release-Notes.",

  "store.searchPlaceholder": "Name, Beschreibung oder Tag suchen…",
  "store.noCatalogs": "Es ist noch kein Katalog eingerichtet. Füge oben unter „Abonnierte Kataloge“ einen hinzu.",
  "store.noCatalogEntries": "Es konnte kein Katalog geladen werden ({0}).",
  "store.noMatches": "Kein Plugin passt zu dieser Suche.",
  "store.byAuthor": "von {0}",
  "store.install": "Installieren",
  "store.releaseNotesAction": "Release-Notes",
  "store.check": "Prüfen",
  "store.reportIssue": "Problem melden",
  "store.remove": "Entfernen",
  "store.noInstalled": "Es sind noch keine Plugins per Sideload installiert. Installiere eines unter „Kataloge durchsuchen“ oder mit dem Befehl „Plugin von URL installieren…“.",
  "store.upToDateStatus": "Aktuell",
  "store.update": "Aktualisieren",
  "store.updateTo": "Auf {0} aktualisieren",
  "store.noUpdates": "Alles ist aktuell.",
  "store.manage": "Updates verfolgen",
  "store.manageAll": "Alle {0} installierten verfolgen",
  "store.installedUnmanaged": "{0} installiert — nicht verfolgt",
  "store.installedCurrent": "{0} installiert",
  "store.installedOutdated": "{0} installiert — {1} verfügbar",
};

export const ANYSOURCE_SIDELOADER_STRINGS = { en: ANYSOURCE_SIDELOADER_STRINGS_EN, de: ANYSOURCE_SIDELOADER_STRINGS_DE };


// Läuft beim ersten Import dieses Moduls und damit vor jedem `t`; die Sprache setzt erst `mountAnysourceSideloader`.
defineStrings(ANYSOURCE_SIDELOADER_STRINGS);

/** Ein Fehler der App. `message` steht in der Sprache der Oberfläche (Notice), `english` ist derselbe Text auf Englisch für das Obsidian-CLI,
 *  dessen Texte nicht über die Sprache des Plugins laufen. Ein Argument `{ key }` ist selbst ein Sprachtext und wird je Sprache eingesetzt. */
export class SideloaderError extends Error {
  constructor(message: string, readonly english: string) {
    super(message);
    this.name = "SideloaderError";
  }
}

export function appError(key: StringKey, ...args: (string | number | { key: StringKey })[]): SideloaderError {
  const message = t(key, ...args.map((a) => (typeof a === "object" ? t(a.key) : a)));
  const english = ANYSOURCE_SIDELOADER_STRINGS_EN[key].replace(/\{(\d+)\}/g, (hole, i) => {
    const a = args[Number(i)];
    if (a === undefined) return hole;
    return typeof a === "object" ? ANYSOURCE_SIDELOADER_STRINGS_EN[a.key] : String(a);
  });
  return new SideloaderError(message, english);
}

/** Typisierter Zugang zum Kit-`t`: der Schlüssel muss in `ANYSOURCE_SIDELOADER_STRINGS_EN` stehen; `{0}`, `{1}` … kommen aus `args`. */
export function t(key: StringKey, ...args: (string | number)[]): string {
  return kitT(key, ...args);
}
