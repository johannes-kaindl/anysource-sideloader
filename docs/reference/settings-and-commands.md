---
plugin: anysource-sideloader
bereich: reference
summary: "Everything lives in the plugin's own tab under Settings → AnySource Sideloader."
---

# Reference — settings and commands

> **Diátaxis: Reference.** Information-oriented.

Everything lives in the plugin's own tab under **Settings → AnySource Sideloader**. There is no sidebar view to open.

## Commands

Available from the command palette; bind hotkeys as you like. The names below are the English ones; with Obsidian set to German the palette shows German names (`Einstellungen öffnen`, `Auf Updates prüfen`, `Plugin von URL installieren…`). The ids stay the same, so hotkeys survive a language change. A trailing `…` marks a command that opens a dialog first.

| Command id | Name in the palette | Does |
|---|---|---|
| `open-store` | Open settings | Opens the plugin's settings tab. |
| `check-updates` | Check for updates | Runs an update check across all tracked plugins. |
| `install-from-url` | Install plugin from URL… | Prompts for a repository URL and installs from it. |

## Command line

The plugin also adds commands to Obsidian's command line interface. All but `check-updates` only read: installing, updating and removing plugins stay in the app. How to call them, with example output: [README, section Command line](../../README.md#command-line).

| Command | Parameters | Does |
|---|---|---|
| `anysource-sideloader:status` | | Lists the commands, counts of tracked plugins, known updates and catalogs, and whether the check on startup is on. |
| `anysource-sideloader:list` | `id=`, `limit=` (default 50) | The tracked plugins with version on disk, recorded version, known update and source. No request. |
| `anysource-sideloader:outdated` | `id=` | Asks the source of every tracked plugin (or of one) for its latest release and names those that are newer. |
| `anysource-sideloader:release-notes` | `id=` (required), `limit=` (default 10) | The notes of every release newer than the recorded version. |
| `anysource-sideloader:preview-update` | `id=` (required) | What an update would bring: release version, checksum verdict, a changed plugin id, a release exchanged under the same version. |
| `anysource-sideloader:check-updates` | `id=`, `dry-run` | Asks the sources and records which tracked plugins have a newer release (`availableVersion`), like **Check now**. A source that does not answer keeps an update found earlier. |
| `anysource-sideloader:preview-install` | `url=` (required), `id=` (expected plugin id) | What installing from the address would bring, without installing. Sends no token over plain `http`. |
| `anysource-sideloader:catalog-list` | `query=`, `limit=` (default 50) | The entries of the subscribed catalogs with their state in the vault: `not-installed`, `installed-untracked`, `tracked`. |

## Settings

| Setting | Default | Does |
|---|---|---|
| Check for updates on startup | on | Runs one check shortly after Obsidian starts. Applies nothing; only reports. |
| Catalogs | one entry | Subscribed catalog URLs. Removable, including the preinstalled one. |
| Access tokens | none | Per **host**, stored in Obsidian's keychain. |
| Allow unencrypted on the home network | off, per host | Lets the token of that host travel over `http` to another machine. Not needed for `https` or for this computer. |
| Send the token without redirect protection | off, per host and device (mobile only) | Allows the token to leave a phone or tablet for 1 hour, 24 hours or 7 days, after typing “Yes”. Not synced. |

## Stored data

`data.json` in the plugin folder holds:

| Key | Contents |
|---|---|
| `plugins` | Tracked plugins: `id`, `repoUrl`, resolved `ref`, `installedVersion`, last seen `availableVersion`, and whether it came from a URL or a catalog. |
| `catalogs` | Subscribed catalog URLs. |
| `hostSecrets` | Host → **keychain entry id**. Never the token itself. The plugin writes to one fixed id per host and vault. |
| `hostSecretsBefore` | Host → the id of an entry you had picked in an earlier version, so that another device can take its value over. Never a token. |
| `secretConflictsNotified` | Hosts for which the notice about two differing keychain values has already been shown. |
| `vaultSalt` | Random value that makes the keychain entry ids unique per vault. Not a secret. |
| `checkOnStartup` | Boolean. |
| `insecureHttpHosts` | Hosts for which the token may go over unencrypted `http`. Empty by default. |

### Entries are validated on load

A tracked-plugin entry that does not validate completely is **dropped silently** when settings load. This matters if you ever hand-edit `data.json`: an entry missing `repoUrl` or `addedFrom` disappears, which looks exactly like data loss.

## Plugin ids

An id must be safe as a folder name: ASCII letters and digits, with `-`, `_` and `.` from the second character on; at most 128 characters; no `..`, no dot at the end, no Windows device name (`con`, `nul`, `com1` …). Uppercase letters are fine. A manifest whose id does not fit is rejected rather than installed under a corrected name.

Ids are compared the way the file system sees them, without regard to case: `Vault-Rag` and `vault-rag` are the same folder on macOS and Windows, so they count as the same plugin when the sideloader checks whether one is already installed. The id guard below is exact: a release that changes the id, even only its case, is refused.

An install is bound to the id it was made with: a release that changes the id is refused rather than silently swapping out what you installed.
