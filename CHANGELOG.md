# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (without a `v` prefix).

## [Unreleased]

## [0.17.3] — 2027-01-01

### Changed

- The record of saved access tokens on each device is now kept up to date per entry. In some cases you are asked to enter one again.

## [0.17.2] — 2026-12-30

### Changed

- Each device decides for itself which keychain entry holds the access token of a host. A token stays in use when a settings file from another device or from an earlier version replaces the one here.

### Fixed

- The question before removing a host says what happens: the token the plugin stored on this device is deleted, an older keychain entry you picked yourself stays, and other devices keep theirs. Until now it said that the keychain entry was kept.
- If the checksum file of a release exists but does not list a file, the install and update dialogs name that file. Until now they said the release carried no checksum file. `preview-update` and `preview-install` tell the two cases apart as well and return the files as `checksums_unlisted`.
- An address that cannot be read has its own message and nothing is sent. Error messages name the server.
- A damaged or half-synced `data.json`: the notice says what starting over with default settings costs, and several rare cases in which a setting could be lost are closed.

## [0.17.1] — 2026-12-25

### Fixed

- Release notes are cleaned more thoroughly before they are shown.

### Known limits

- Some indented lines and double colons (`a::b`) in the shown release notes carry an invisible character (U+2060). It is copied along with the text, so remove it before you run a command copied from there.

## [0.17.0] — 2026-12-25

### Added

- The install and update dialogs say so when the plugin asks for a newer Obsidian than yours, or is marked as desktop only and you are on a phone or tablet.

### Fixed

- If `data.json` is there but cannot be read when Obsidian starts (damaged or half synced), the plugin no longer overwrites it with default settings on its own, and the check on startup is skipped.
- If a synced settings file arrives while the plugin is saving a change you just made, that change is no longer lost.
- If a settings file from a version before 0.12.0 arrives from another device while Obsidian is open, a host keeps using the access token of this device. Before, it switched to the keychain entry named in the file, which could hold an old token or none. If the two tokens differ, a notice asks you to enter the token again.
- On a phone or tablet, a used-up request limit has its own message instead of the one about the withheld token, and a sign-in page in place of an answer now leads to the message about the withheld token.

### Known limits

- If another device still runs a version of the plugin before 0.12.0, this device can end up with an older access token after a start, without a notice, or with an empty token field. Enter the token again, and update the plugin on all devices that share the settings file.

## [0.16.0] — 2026-12-24



### Changed

- On phones and tablets no access token is sent any more (GitHub, Forgejo, Gitea, GitLab and private catalogs; public sources keep working), unless you allow it per host for 1 hour, 24 hours or 7 days under Settings → Connection by typing “Yes”.
- Installing or tracking a plugin id you already track from another repository now asks first and names both sources.

### Fixed

- A failed write that could not be rolled back is now reported as such instead of claiming the previous version was restored.
- Redirect, certificate and timeout errors are shown in your language, and the unencrypted-http message names the Connection section.

## [0.15.2] — 2026-12-23

### Changed

- Requires Obsidian 1.16.2 or later.

### Fixed

- Docs: the README now states that checksums are only checked when a release ships them, names the catalog hosts the plugin contacts, and limits the redirect token protection to desktop.

## [0.15.1] — 2026-12-22

### Changed

- Docs: install from the Community Store first.

## [0.15.0] — 2026-12-22

### Added

- GitLab (gitlab.com and self-managed, subgroups and subpaths) is now a source; no token is sent to GitLab on mobile.

### Changed

- Command-line answers word cut lists and timeouts differently.

## [0.14.0] — 2026-12-17

### Security

- Security fix: a token is no longer forwarded when a download redirects to another origin (safe redirect with own certificate check); forge reading, checksums and version compare now come from the shared kit (uppercase checksums accepted, an unloadable checksum file now aborts the install).

## [0.13.0] — 2026-12-15

### Security

- Security: access tokens go over unencrypted http only to this computer or for hosts with 'Allow unencrypted on the home network' (off by default).
- **Action needed** if you use a forge on your home network over `http` with a token: open the plugin's settings, section **Connection**, and turn on **Allow unencrypted on the home network** for that host. Until then, requests that would carry the token are not sent and report an error. Anyone on that network can read the token once you turn it on; `https` needs no switch.

## [0.12.0] — 2026-12-15

### Security

- Access tokens are entered per Git host and stored in Obsidian's secret storage under an id unique per host and vault; an existing entry is copied, never deleted.
- Documented a limitation: if a Git host answers with a redirect, Obsidian passes the access token on to the redirect target, even on another host. The README no longer promises otherwise.

### Changed

- Each host has a masked token field with a button to show the value, in place of the Link button for keychain entries. Removing a host deletes only the plugin's own entry. A newly added host name is stored in lower case.

### Fixed

- If writing the plugin files fails during an install or update, the previous version is restored.

## [0.11.0] — 2026-12-13

### Added

- Three new command line actions: `check-updates`, `preview-install` and `catalog-list`.

### Fixed

- The “Browse catalogs” heading is back.
- Checking for updates keeps a known update when its source does not answer.

## [0.10.2] — 2026-12-11

### Added

- The help setting has a new button **Request a feature**.

### Fixed

- The settings tab keeps focus, cursor and scroll position when it redraws while you type; the token host and catalog search fields now have accessible labels.

## [0.10.1] — 2026-12-10

### Fixed

- Removing a plugin now turns it off and completes. On desktop it failed after deleting the files and kept the list entry.
- An update no longer stays listed when a release's `manifest.json` names a different version than its tag. `preview-update` additionally reports that tag as `release_tag`.

## [0.10.0] — 2026-12-06

### Changed

- The settings page is now an overview with sections (Updates, Installed plugins, Catalogs, Connection) and a help line on top. Catalogs are a list you can add to, edit and remove from. Stored values keep working; no keys change.

## [0.9.0] — 2026-12-06

### Added

- **Commands for the Obsidian command line** (Obsidian 1.12.2 or newer): `anysource-sideloader:status`, `anysource-sideloader:list` (the tracked plugins with the version on disk, local), `anysource-sideloader:outdated` (asks each source for a newer release), `anysource-sideloader:release-notes` and `anysource-sideloader:preview-update` (what an update would bring: checksum verdict, a changed plugin id, a release exchanged under the same version). All of them only read. Installing, updating and removing stay in the app, and so does recording the result of an update check. The three commands that ask a source wait up to 240 seconds and then answer with an error. Access tokens never appear in an answer.

### Changed

- The plugin is built with obsidian-kit 0.131.0 and code-kit 0.109.0.

### Security

- **The release-notes window is checked more strictly.** If the safety pass over the release notes fails partway, the part it could not check is now thrown away instead of staying active. An element with more than 1000 attributes is removed with its content, and an attribute that acts on hover (`interestfor`) is taken off.

## [0.8.0] — 2026-12-03

### Changed

- **A request that gets no answer is given up after 60 seconds** (installing, updating, update checks and loading catalogs). Before, an unanswered request could hang without any message; now the action fails with "no answer within 60000 ms". Error texts of failed requests no longer contain your access token.
- Internally, the plugin's code moved into the shared library `obsidian-kit` and is vendored from there. Settings, commands, command ids and the look of the settings tab are unchanged.

## [0.7.0] — 2026-12-02

### Fixed

- **On phones, the buttons in the plugin lists no longer run off the screen.** In "Browse catalogs", "Installed plugins" and "Updates" the status text and the buttons now get their own line and wrap ("Track updates" was cut off), and the search field uses the full width.
- **Links in release notes can no longer trigger anything in Obsidian.** Release notes come from the catalog's repositories, so they are foreign text. A link in them with a `javascript:`, `data:`, `file:`, `app:` or `obsidian:` target is now cut: it looks like plain text and does nothing on click. `http`, `https` and `mailto` links keep working.
- **The settings tab shows the current state of your plugin folder each time you open it**, not only the state from the first time Obsidian built the page (a plugin installed or removed outside the sideloader was shown wrongly until a restart).

### Added

- **The plugin now speaks German.** All texts (settings, buttons, dialogs, notices, error messages and the three command names) follow the language of Obsidian: German when Obsidian is set to German, English otherwise. The language is read once when the plugin loads, so a change of Obsidian's language applies after reloading the plugin. The command ids are unchanged, so existing hotkeys keep working.

### Changed

- **Obsidian 1.15.1 or newer is now required.** Older versions no longer get updates of this plugin.

- **The command "Install plugin from URL" is now called "Install plugin from URL…"** (the dots mark a command that opens a dialog first, like the other plugins). Its id `install-from-url` is unchanged.

- **"Install plugin from URL" is now the kit's text dialog (`promptText`, `obsidian-kit` 0.82.2).** What you notice: the dialog has a Cancel button (Escape and a click outside also cancel); an address the plugin cannot read (no http(s), or without owner and repository) is explained inside the dialog under the field and the dialog stays open, instead of closing and showing a notice; the explanation of the address sits under the title instead of beside the field name. Enter still confirms.
- **The status marks in the settings tab ("Up to date", "Installed … — not tracked", the "Checking …" next to the update check) are now the kit's status indicator** (`obsidian-kit` 0.76.0, `status-indicator` only; the kit pin of the other modules stays). Same icons and states; what you notice: only the icon is coloured now (green, amber, red), the text beside it stays in the muted text colour instead of taking the colour of the state, and the text is set in the small UI size. The spinner of the update check turns a little slower (1.2 s per turn instead of 1 s) and stands still under "reduce motion".

## [0.6.1] — 2026-10-16

### Changed

- **Error messages from the source are in English.** "The action failed: …" and the update-check summary now carry English texts ("Download failed for …", "Required asset missing from the release: …", "Catalog: name is missing", "Response is not JSON" and the like) instead of German ones; the troubleshooting page quotes the same words. Only the text changed, not when an error is raised.

## [0.6.0] — 2026-10-14

### Fixed

- **Errors while installing or updating are shown.** A failed download, a refused checksum or an unreachable source used to end silently after a click on Install or Update; now a notice names the cause ("The action failed: …"). Messages that come from the source itself are still in the language of the original text.

### Added

- **Pinning:** after every install or update the plugin remembers the version and a hash of `main.js` in `data.json`. If the same version comes back later with different files (a rebuilt or replaced release), the install dialog stops with a warning of its own. Plugins you only adopted have no pin yet.

### Changed

- **Plugin IDs with uppercase letters or dots are accepted** (`ObsidianAnkiSync`, `scrybble.ink`: five Community-store plugins were refused before). The check now comes from the kit and keeps the path safety: IDs over 128 characters, IDs ending in a dot and Windows device names (`con`, `nul` …) are refused. Two IDs that differ only in case count as the same plugin when the plugin is already installed (same folder on macOS and Windows). A release that changes the ID, even only its case, is still refused.
- **Catalog rows:** the status text ("Installed 0.3.0 — not tracked") no longer breaks into two lines with its warning symbol set apart; a long description wraps instead.
- **Removing a catalog or an access-token host asks first**, like removing a plugin does. Cancelling keeps the entry.
- The confirmation text of an install ("Source", "ID", "Version") and the summary line of failed update checks come from the interface texts instead of being written in place.

- Internal only, nothing you will notice: the shared building blocks the plugin copies from the kit are updated (obsidian-kit 0.56.2, code-kit 0.24.0). The release-notes window shows the same text as before: the safety pass over catalog release notes (images become text, code blocks and HTML are shown as plain text) gives byte-identical output for the tested inputs, and in a live Obsidian none of them loaded a remote image. The newer image and CSS hardening in the kit (0.20.0) belongs to a second pass this plugin does not use.
- Kit pins raised again, to `obsidian-kit` 0.60.1 and `code-kit` 0.27.1. Of the skipped releases nothing reaches this plugin visibly: the copied modules (confirm dialog, settings walker, help row, keychain, settings merge, SHA-256) changed only in their origin headers. Three copied modules that nothing imported (`hub`, `settings_schema`, `num`) are removed.

## [0.5.3] — 2026-10-09

### Security

- **Release notes no longer freeze the update window on crafted text.** The neutraliser that makes catalog release notes inert had a pathological slowdown on long runs of `![` (40,000 of them took 4 to 6 seconds); it now takes well under a second.

## [0.5.2] — 2026-10-09

### Security

- **Release notes are shown as plain, inert Markdown.** The update-notes window renders text that comes from a catalog (someone else's text). Code blocks, inline code, embeds and images in release notes are now neutralised before rendering, so a note can no longer run a ``dataviewjs`` block or load an image in your vault. Code spans and fences in release notes show as plain text.

## [0.5.1] — 2026-10-03

### Added

- The GitHub release now also carries a ready-to-unpack `anysource-sideloader.zip` (the plugin folder with `main.js`, `manifest.json` and `styles.css`) and a `checksums.sha256` file. For a manual install, download the zip and unpack it into `.obsidian/plugins/` instead of creating the folder and saving three files by hand.

### Changed

- The changelog is now written entirely in English.
- The README shows a new screenshot of the access-token settings.

## [0.5.0] — 2026-09-26

### Added

- Help row at the top of the settings with links to the documentation and the issue tracker.

## [0.4.4] — 2026-09-26

### Changed

- **“Install plugin from URL”: the address field now fills the row.** It used to sit narrow at the right edge, leaving an empty area on the left, and the placeholder was cut off. The name “Repository URL” now appears with a description above the field (`src/i18n/strings.ts`, `installUrl.fieldName`/`fieldDesc`), and the field takes the full width; the rule in `styles.css` only sets the layout.

### Documentation

- New page `docs/how-to/troubleshooting.md` (message → cause → remedy), absolute README links, first install via the three GitHub release files, README images.
- Corrected: the documentation mentioned a “source field” in the settings. A repository is added through the “Install plugin from URL” command, catalog URLs under “Catalogs”.

## [0.4.3] — 2026-09-24

### Changed

- **`authorUrl` in the manifest points to the GitHub profile again** (`https://github.com/johannes-kaindl`), after the return to the Community Store.
- **Keychain access now comes from `obsidian-kit@0.37.1`** instead of a local copy (`src/obsidian/secrets.ts` removed, `src/vendor/kit/secrets.ts` + `src/vendor/kit-obsidian/secrets.ts` vendored). Visible consequences: `SecretStore` gains `delete(id)` (a deleted endpoint takes its token with it), and `obsidianSecretStore(...).get()` now returns `null` for an empty secret instead of an empty string; the availability check at startup now uses `secretStorageAvailable(app)` to test both `getSecret` and `setSecret` instead of only `getSecret`.
- **Release notes before an update now cover the whole version delta, not just the latest release.** Updating from 0.3.1 to 0.5.0 used to show only 0.5.0's notes; it now shows 0.5.0, 0.4.1 and 0.4.0, newest first, each under its own version heading — the same modal, just fed every release newer than the installed version instead of only the last one fetched.

## [0.4.2] — 2026-09-06

### Added

- **Releases now carry `anysource-sideloader.zip` — a one-download bootstrap for the manual first install.** The archive holds a correctly named `anysource-sideloader/` folder with `main.js`, `manifest.json` and `styles.css`, and is covered by `checksums.sha256` like every other asset. The link `.../releases/download/latest/anysource-sideloader.zip` is stable across versions, so documentation can name it once. The reason is measured: a forge serves the individual assets as `text/plain` with `content-disposition: inline`, so clicking `main.js` in a browser *opens* it as text instead of downloading it, and browsers then tend to append `.txt`. The resulting install looks like a broken plugin rather than a mis-saved file. The archive gets a real download dialog, turns three downloads into one, and removes the need to create a folder and type its name. (Built by the shared release tooling, so every plugin using it gets the same asset.)
- **Documentation restructured after [Diátaxis](https://diataxis.fr/)** in `docs/`: a [tutorial](docs/tutorial.md), five [how-to guides](docs/how-to/index.md), three [reference](docs/reference/index.md) pages and three [explanation](docs/explanation/index.md) pages. The README shrank from 213 to ~140 lines and now links rather than retells — notably, the install instructions were on line 47 behind two explanatory sections.

### Fixed

- **A fresh install now subscribes to the same catalog the README tells you to subscribe to.** `DEFAULT_CATALOG_URL` still pointed at a predecessor repository: the README was moved to the current catalog in 0.4.1 and the code was left behind. Both URLs answered with HTTP 200, so no link check could see it — the visible effect was that following the README added a second, near-identical catalog to the browse list. The predecessor also carried no tags on any of its 23 entries, and the browse filter searches name, description **or** tag, so searching by tag found nothing there. A test now checks the seam rather than the value: it reads both READMEs and asserts they name exactly the URL the code subscribes to. A test that merely repeated the string would have been edited along with the next move and confirmed nothing.

### Changed

- **The manual install instructions no longer mention a filesystem path.** They now use Obsidian's own *Open plugins folder* button, which makes the procedure identical on macOS, Linux and Windows and removes the need to unhide `.obsidian`. Exiting Restricted mode is now step 1 rather than an afterthought: a plugin sitting in exactly the right folder never loads while that mode is on, and every other indicator looks healthy, so the symptom reads as a broken plugin.
- The GUI smoke checklist moved from `docs/SMOKE.md` to `docs/internal/SMOKE.md`, keeping `docs/` user-facing. References in code and scripts were updated with it.

- **The button in each Installed plugins row now changes with the state.** It reads **Check** while nothing is pending and becomes **Update to `<version>`** once a newer release is known, so an update can be installed from the row that reports it. Until now the row displayed *"Update available: 0.4.1"* and offered only a re-check next to it — installing meant switching to the Updates section, which stays as the overview. The status indicator is dropped while an update is pending: the row states it once, through the button, instead of twice.

## [0.4.1] — 2026-09-02

### Fixed

- **Text you are typing in Settings is no longer discarded when the tab redraws.** The Settings tab redraws on several occasions — a catalog finished loading, the set of installed plugins changed on disk, after any flow. Until now the text of the two "Add" fields (catalog URL, token host) lived in a closure that is rebuilt empty on every redraw: type while a catalog is loading, press **Add**, and nothing was added. The window is as long as the catalog takes to load — seconds over a slow connection.
- **The cursor no longer jumps to the end of the field on a redraw.** Measured on Obsidian 1.13.7: the input element is replaced and Obsidian restores the focus itself, but the caret position was lost (34 instead of 8). Correcting a URL in the middle of the text therefore continued at the end. The value, the focus and the caret now all survive.

### Documented

- **Both READMEs now say that a check takes a moment** and that a spinner shows while it runs. The measured numbers are in the CHANGELOG entry for 0.4.0; the README keeps it to what a user needs to expect.

## [0.4.0] — 2026-09-02

### Added

- **A loading indicator while checking for updates** (`is-checking`, UI-STANDARD §8). The reason is measured, not assumed: `checkAllUpdates` fetches sequentially, and with the 22 plugins of the production vault that takes 1.8 s against a self-hosted Forgejo on the LAN and an extrapolated 6.7 s against GitHub (5 samples, 305 ms mean per request). Until now the click produced no visible response at all for that long. Deliberately a single state: the outcome is already reported as a Notice — what was missing was the time in between. Deliberately **not** `setDisabled` (see below).

### Fixed

- **GUI smoke: `E5` was not self-contained.** It was red in `--section settings` and green in a full run. Cause measured: between filling the field and clicking "Add host", the tab redraws (the catalog entered in E4 finishes loading and triggers `refresh()`), leaving a *different*, empty input for the click to hit. The check now re-applies the value until it stays put. ⚠️ The underlying product issue — a redraw discards a keystroke in progress — is tracked separately; it can hit a real user typing while the catalog loads.

### Documented

- **The freeze cause is no longer open.** The "Check now" freeze of 2026-09-01 was fixed by removing two suspects at once, leaving it unclear which one mattered. Seven runs in an isolated second Obsidian instance separated them: **neither suspect freezes on its own.** The trigger is the conjunction — `ButtonComponent.setDisabled()` called from the *microtask* of the flow promise, inside the settings window. Two variants differing from the defect in exactly one detail each (contents of the `finally`; timer instead of microtask) both run fine. Full table in `docs/internal/SMOKE.md` § Freeze.

- **German README added** (`README.de.md`, CORE-META-09), with a language toggle in both files. The English `README.md` stays canonical.
- **The README claimed the raw fallback only knows `main`.** It has known `master` as well since 0.3.1 — the CHANGELOG said so, the README did not. Corrected in both places it was stated ("Adding sources" and "Known limitations").

## [0.3.1] — 2026-09-01

### Fixed

- **A raw source on a `master` repository was unreachable.** The default branch was hard-coded to `main`; it now falls back to `master` when `main` returns 404, and the asset URLs follow whichever branch actually answered. The error message still names the `main` attempt — that is the expected name, and reporting `master` would send the search the wrong way.
- **A forge outage no longer buries the screen in notices.** With twenty tracked plugins, a failed check produced twenty identical notices and hid the actual result underneath. They are summarised into one line now, and "everything up to date" is no longer claimed when checks failed — that would be a statement about plugins that could not be checked.

### Removed

- Dead `github` branch in the raw URL builder. `detectForge` never routes github.com through the raw path, so it could not run — and dead code that builds a foreign URL shape is the kind that gets mistaken for proven.

## [0.3.0] — 2026-09-01

### Changed — the store moved into the settings tab

- **The sidebar view is gone.** Browsing catalogs, tracking installed plugins and applying updates all happen in the plugin's settings tab now — where Obsidian manages plugins anyway, and where BRAT and comparable plugins put it. The ribbon icon is removed; the "Open settings" command opens the tab.
- **Why this is more than a move:** the view carried its own card and row CSS, built beside Obsidian's own building blocks instead of on them. One consequence was visible — catalog titles used an `<h3>` with no size rule and rendered far too large in a sidebar. In the settings tab, Obsidian's `Setting` API supplies layout and typography, so `styles.css` shrank from 105 to ~30 lines and the whole class of problem is gone rather than patched.

### Fixed

- **The catalog cache survived a change of subscriptions** — removing a catalog left its entries on screen.
- **The on-disk state was only read when a catalog loaded** — installing a plugin outside this one (BRAT, by hand) left the entry showing "Install".
- **"Check now" did not refresh an open settings tab** — you pressed it, got a notice, and the list still showed the old state.

## [0.2.1] — 2026-09-01

### Fixed

- **Clicking "Check now" in the settings froze the whole app.** Not just the settings window — both renderers stopped responding, with no exception and no console message, and the state persisted until Obsidian was restarted. The check now runs through the registered command, which executes in the workspace context where the same flow is measured to work.

## [0.2.0] — 2026-09-01

### Added

- **Track already-installed plugins.** The Browse tab now reads what is *actually* in the vault instead of only what this plugin installed itself. A catalog entry whose plugin is present but untracked offers "Track for updates"; a "Track all N installed" button above the list does the whole set at once. Until now such plugins were invisible: Browse offered "Install" for something long installed, and the update check ran over an empty list — it never reported anything because it knew nothing.
- **"Check for updates" as a button**, in the Updates tab and in the settings. Both run the same flow as the existing command; the button in the Updates tab sits *above* the empty state, so it is there precisely when nothing was found and you want to know whether the check ran at all.
- Catalog cards now show the installed version and whether it is current — a checkmark state for "up to date", a warning state for "1.2.0 → 1.3.0 available".

### Changed

- An update check with nothing tracked now says so instead of reporting "all up to date", which looked like a result and was none.

## [0.1.1] — 2026-09-01

### Added

- GUI smoke driver (`npm run smoke:gui`) that runs the checklist in `docs/internal/SMOKE.md` against a **running** Obsidian over CDP — 36 checks across store view, hub tabs, empty states, catalog install/update/remove, install-from-URL, settings, and transport (CORE-TEST-02 b). Its network counterpart is local (`scripts/forge-server.ts`, three HTTP servers on 127.0.0.1), so the run needs neither network nor a token, and it can produce the two redirects a real forge cannot be asked for.

### Fixed

- **Catalogs and access tokens were not manageable on Obsidian 1.13.** Both settings rendered as empty rows — name and description, no controls — so neither catalog subscriptions nor per-host tokens could be edited. Cause: a single `render` hatch may only fill *its own* row; the extra rows it built next to itself were silently discarded by the native renderer (no exception, no console message). Each row is now its own definition inside a settings group. Found by the GUI smoke, not by the unit tests — the defect lived entirely in the seam to the host.

### Documented

- **Known limitation sharpened from guess to measurement:** `requestUrl` forwards the `Authorization` header across a redirect to a different host (measured for 302 and 303). This is the transport half of why private GitHub sources stay experimental.

## [0.1.0] — 2026-09-01

First public release.

- Forge adapters for GitHub, Forgejo/Gitea, and plain raw-file sources, with auto-detection from a pasted repo URL.
- Install from any repo URL (command + modal) or browse subscribable plugin catalogs (a single JSON list of plugins; the author's catalog is pre-subscribed and removable).
- Per-host access tokens stored in Obsidian's keychain, for private repos and catalogs.
- Checksum verification (`checksums.sha256`) of downloaded release assets before install; a mismatch aborts before anything is written.
- Store view (Browse/Installed/Updates) with release notes per update, plus manual and startup update checks — updates are never installed silently.
- Safety guards: a source that suddenly serves a different plugin id is rejected, and a first install never silently overwrites an existing plugin directory.

*(The git tag `0.0.1` exists without a release: it was an internal test fixture.)*
