# AnySource Sideloader

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/LICENSE) [![Release](https://img.shields.io/github/v/release/johannes-kaindl/anysource-sideloader)](https://github.com/johannes-kaindl/anysource-sideloader/releases/latest) ![Obsidian](https://img.shields.io/badge/obsidian-1.16.2%2B%20%C2%B7%20desktop%20%26%20mobile-7c3aed)

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/anysource-sideloader/main/docs/images/hero.png" width="820" alt="The plugin's settings tab: two pending updates with Update and Release notes buttons, and a list of installed plugins with their versions and forge hosts"></p>

Install and update Obsidian plugins from any git forge — GitHub, GitLab, Forgejo, Gitea, or raw URLs — including subscribable plugin catalogs, without waiting on the Community Store.

*Auch auf Deutsch verfügbar: [`README.de.md`](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/README.de.md).*

## Why this exists

Not every plugin you want to use is in the Community Store: your own plugins, an organisation's internal plugins in a private repository, and plugins that live on a self-hosted forge such as Forgejo or Gitea. AnySource Sideloader installs and updates these straight from their release pages, and keeps them up to date the way the Store does for its own plugins — with a visible check, release notes and a confirmation before anything is applied. It is a complement to the Store, not a replacement: plugins you already have from the Store are left alone unless you choose to track them.

It also removes a single point of failure. The Store depends on GitHub, and when a maintainer's account is flagged, their plugins can become uninstallable overnight — one such flag made 21 plugins disappear in a single day, none of them with a code problem. A plugin whose release also lives on another forge stays installable.

Why that second path matters, and what it costs, is in [Why releases should not depend on one place](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/explanation/why-one-channel.md).

## Features

- **Any git forge as a source** — GitHub, GitLab (gitlab.com or your own instance, also below a subpath), Forgejo, Gitea, or a plain raw-file URL. The forge type is detected from a pasted repo URL; nothing needs to be configured per source.
- **Subscribable catalogs** — a catalog is one JSON file listing plugins. Versions always come live from each plugin's own forge, never from the catalog.
- **Everything lives in the settings tab**, where Obsidian manages plugins anyway — no extra sidebar view, and the layout is Obsidian's own.
- **Tracks plugins you already have.** Installed but unmanaged plugins are recognised and can be adopted with one click, or all at once — no reinstall, no version loss.
- **Checksum verification**: when a release carries a `checksums.sha256` file, the downloaded assets are checked against it before anything is written. Without one, the dialog says so and you decide.
- **A second source cannot quietly take over**: installing or tracking a plugin id that you already track from another repository asks first, naming both addresses.
- **Private repositories** via per-host access tokens kept in Obsidian's keychain.
- **Nothing happens without confirmation** — every install and update is a deliberate, visible action, and updates are never applied automatically.

## Requirements

- Obsidian **1.16.2** or newer.
- Works on **desktop and mobile**; no Node, no runtime dependencies, no external binaries.
- A network connection to whichever forge hosts the plugins you install, and to the hosts of your catalogs (one catalog on `git.jkaindl.de` is subscribed out of the box; you can remove it). The plugin sends nothing anywhere else; a forge may redirect a download to its file storage.

## Install

**Community plugin list (recommended):** *Settings* → *Community plugins* → *Browse* → search for **AnySource Sideloader** → install and enable. Obsidian then keeps it up to date.

**Manual install**, for when the Store cannot deliver it: the steps below. A copy installed this way updates itself once you choose **Track for updates** for it.

The steps are the same on **macOS, Linux and Windows**. You do not need to find your vault on disk and you do not need to unhide hidden folders.

1. **Allow community plugins.** Settings → Community plugins; if it offers **Exit Restricted mode**, click that first. A plugin sitting in exactly the right place never loads while Restricted mode is on, with no error to tell you so.
2. **Download the three files** from the [latest GitHub release](https://github.com/johannes-kaindl/anysource-sideloader/releases/latest): [`main.js`](https://github.com/johannes-kaindl/anysource-sideloader/releases/latest/download/main.js), [`manifest.json`](https://github.com/johannes-kaindl/anysource-sideloader/releases/latest/download/manifest.json) and [`styles.css`](https://github.com/johannes-kaindl/anysource-sideloader/releases/latest/download/styles.css). Those links always point at the newest release.
3. **Open the plugins folder from inside Obsidian** — still under Community plugins, click the folder icon next to *Installed plugins* (*Open plugins folder*). Your file manager opens in `<vault>/.obsidian/plugins/`.
4. **Create a folder named `anysource-sideloader` there** and put the three files directly into it.
5. **Click *Reload plugins*** and switch **AnySource Sideloader** on. No restart needed.

Longer version with the folder layout and what to do if something does not load: [Install by hand](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/manual-install.md).

## Usage

**Add a plugin.** Run the command **Install plugin from URL…** and paste a repository URL — the front page of the repo, not a release or file link:

```
https://github.com/user/repo
https://git.jkaindl.de/jkaindl/some-plugin
```

The forge type is detected automatically. → [Add sources and catalogs](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/add-sources-and-catalogs.md)

<a href="https://raw.githubusercontent.com/johannes-kaindl/anysource-sideloader/main/docs/images/install-url.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/anysource-sideloader/main/docs/images/thumbs/install-url.png" width="380" alt="The Install plugin from URL dialog with a repository address entered"></a><br><sub>Click the preview for the full-size dialog</sub>


**Subscribe to a catalog.** A catalog is one JSON file listing several plugins, subscribable by URL under **Catalogs** in the plugin's settings. One is subscribed out of the box so the browse list is not empty; the plugins maintained by this repo's author are published as:

```
https://git.jkaindl.de/jkaindl/obsidian-catalog/raw/branch/main/catalog.json
```

It lives in its own repository rather than in this one: a catalog lists what exists, and that is not tied to this client's release cycle. → [Catalog format](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/reference/catalog-format.md)

<img src="https://raw.githubusercontent.com/johannes-kaindl/anysource-sideloader/main/docs/images/catalog.png" width="820" alt="The Browse catalogs section: entries shown as installed with an update available, installed and current, installed but not tracked, and not installed">


**Already have plugins installed?** They are recognised, not ignored. A catalog entry whose plugin is already present offers **Track for updates** instead of Install, and **Track all N installed** does the whole set. This matters because update checks only cover *tracked* plugins. → [Adopt existing plugins](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/adopt-existing-plugins.md)

**Check and update.** **Check now**, the `check-updates` command, or once on startup. Each row carries its own button — **Check** while nothing is pending, **Update to `<version>`** once a newer release is known. Release notes are shown before anything is applied, and nothing is applied without confirmation. The Sideloader updates itself the same way. → [Keep plugins up to date](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/update-plugins.md)

**Private repositories.** Tokens are stored per forge host in Obsidian's keychain — never in `data.json`, never in plain text. → [Private repositories](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/private-repositories.md)

<img src="https://raw.githubusercontent.com/johannes-kaindl/anysource-sideloader/main/docs/images/tokens.png" width="820" alt="The Connection section: one forge host with a masked token field, a button to show it, a trash button to remove the host, and a field to add another host">

## Command line

The plugin adds commands to Obsidian's command line interface (it has to be switched on in Obsidian's general settings; the interface exists since Obsidian 1.12.2, and this plugin needs 1.16.2 anyway). They run as `obsidian <command>`, work against the running desktop app and answer in English. For a vault that is not the default one, put `vault=<name>` **in front of** the command, otherwise the answer is `Error: Command … not found`. The exit code of the command line tool is 0 even when a command fails: an error is a line that starts with `Error: `, or with `format=json` an answer with `ok: false`.

**All commands but `check-updates` only read.** Installing, updating and removing plugins, tracking them and changing the catalog list stay in the app, where the risky steps are confirmed. `check-updates` writes one thing: which tracked plugins have a newer release, in the plugin's own settings.

| Command | Parameters | What it does |
|---|---|---|
| `anysource-sideloader:status` | | Lists the commands, counts of tracked plugins, known updates and catalogs, and whether the check on startup is on |
| `anysource-sideloader:list` | `id=`, `limit=` (default 50) | The tracked plugins: version on disk, recorded version, update known from the last check, source. Local, no request |
| `anysource-sideloader:outdated` | `id=` | Asks the source of every tracked plugin (or of one) for its latest release and names those that are newer |
| `anysource-sideloader:release-notes` | `id=` (required), `limit=` (default 10) | The notes of every release newer than the recorded version |
| `anysource-sideloader:preview-update` | `id=` (required) | What an update would bring: release version, checksum verdict, a changed plugin id, a release exchanged under the same version |
| `anysource-sideloader:check-updates` | `id=`, `dry-run` | Like **Check now**: asks the sources and records which plugins have a newer release. Installs nothing |
| `anysource-sideloader:preview-install` | `url=` (required), `id=` | What installing from a repository address would bring: plugin id and version, checksum verdict, what the app would ask first |
| `anysource-sideloader:catalog-list` | `query=`, `limit=` (default 50) | The entries of the subscribed catalogs, each with what the vault already has of it |

The examples come from a test run with invented plugins and a stand-in forge on the same machine.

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

With `format=json` (answers shortened to the fields that carry the result). A release that was exchanged under the same version, a source that now delivers another plugin, and a source that fails:

```text
$ obsidian anysource-sideloader:preview-update id=beta format=json
{"ok":true,"effect":"none","data":{"release_version":"2.0.0","newer":false,"checksums":"absent","release_replaced":true,"would_refuse":null,"app_asks":["release exchanged under the same version","update"], …}, …}

$ obsidian anysource-sideloader:preview-update id=delta format=json
{"ok":true,"effect":"none","data":{"delivered_id":"stranger","would_refuse":"id-changed","app_asks":[], …}, …}

$ obsidian anysource-sideloader:preview-update id=broken format=json
{"ok":false,"error":{"code":"failed","message":"could not read the source of \"broken\": Download failed for Gitea release (http://127.0.0.1:59568/api/v1/repos/invented/broken/releases/latest): HTTP 500"}, …}
```

- **What leaves your machine:** `outdated`, `check-updates`, `release-notes` and `preview-update` ask the forge of the plugins concerned, with the access token you entered for that host, exactly as the app does. `preview-install` asks the host of the address you give, and `catalog-list` the hosts of your catalogs, with their tokens. Over plain `http`, `preview-install` sends no token, because nobody is there to confirm it. `preview-update` and `preview-install` also download the release files, into memory only. No command writes a vault file; `check-updates` records its result in the plugin's settings.
- **Waiting:** the commands that ask a forge wait up to 240 seconds and then answer with an error; `check-updates` then records nothing. How long they take against a real forge from the command line has not been measured; with many tracked plugins or a slow forge, name one plugin with `id=`. `outdated` and `check-updates` report a source that fails and go on; it is an error only when no source could be asked. `check-updates` leaves an update found earlier for such a source in place.
- **Access tokens** never appear in an answer: no command prints them, and what a forge sends back is searched for them first.
- **Release notes are text written by whoever publishes the release.** Treat them as untrusted input, especially if a script or an assistant reads the answer.

## Configuration

Two things are configurable, both in the plugin's settings tab:

- **Access tokens**, per forge host. Private repos and private catalogs need one. You type the token into a masked field; it goes into Obsidian's own keychain — never into `data.json`, never in plain text. The plugin attaches a token only to requests addressed to the host it belongs to (for GitHub: `api.github.com`). GitLab takes it as `PRIVATE-TOKEN`. If that host answers with a redirect to another origin, the desktop app follows the redirect itself and drops the token header. **On a phone or tablet the system follows redirects itself, so no token is sent there by default**: requests go out without it, public repositories and catalogs keep working, and private ones fail with a message that says so. You can allow it for one host, on one device, for a limited time (1 hour, 24 hours or 7 days): switch on **Send the token without redirect protection** for that host (section **Connection**, shown on mobile only) and type “Yes”. The permission stays on that device, does not sync, ends by itself and can be withdrawn there ([Limitations](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/explanation/limitations.md)). Over unencrypted `http` a token is sent only to this computer (`localhost`, `127.0.0.1`, `[::1]`). **If your forge on the home network is reached over `http` and needs a token, turn on “Allow unencrypted on the home network” for that host** (section **Connection**, off by default); without it those requests are not sent. With it on, anyone on that network can read the token, so prefer `https`. This is what makes the organisation case work: a private Forgejo/Gitea instance with internal plugins and one catalog, and members authenticating with a host-scoped token.
- **Check for updates on startup** (on by default). Runs one check shortly after Obsidian starts. It reads only; nothing is ever applied without confirmation.

Full list of settings, commands and what is written to `data.json`: [Settings and commands](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/reference/settings-and-commands.md).

## How it works

- When a release carries a `checksums.sha256` file, every downloaded asset is verified against it before installation; a mismatch blocks the install.
- No silent auto-updates: every update is a deliberate, visible action, preceded by the release notes of the new version.
- An id-change guard prevents a malicious or misconfigured release from silently swapping out the plugin id an install is bound to.

What checksums do and do not prove is set out in [the security model](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/explanation/security-model.md) — worth reading before installing anything you did not write.

## Documentation

- **[Documentation index](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/README.md)** — tutorial, how-to guides, reference and explanation.
- **[Getting started](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/tutorial.md)** — from nothing to your first sideloaded plugin.
- **[Troubleshooting](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/how-to/troubleshooting.md)** — a message or symptom, its cause, and what to do.

## Known limitations

Installing a plugin runs third-party code with full Obsidian API access, and the install dialog is the only gate; checksums prove transport integrity, not authenticity. Private GitHub sources are experimental for a measured reason, and the raw fallback only knows the branch names `main` and `master`.

The complete list, with what is measured and what is not, is in [Known limitations](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/explanation/limitations.md) and [the security model](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/docs/explanation/security-model.md).

## License

- **Code:** AGPL-3.0-or-later ([`LICENSE`](https://github.com/johannes-kaindl/anysource-sideloader/blob/main/LICENSE)).
- **No runtime dependencies.** The plugin's code lives in the author's own `obsidian-kit` (with `code-kit`) and is vendored into `src/vendor/`; every file carries its provenance header.
