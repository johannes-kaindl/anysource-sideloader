# Security Policy

## Supported Versions

Security updates are provided for the most recently released version of AnySource Sideloader. Older versions do not receive backported fixes; please update to the latest release.

| Version | Supported |
| ------- | --------- |
| Latest release | :white_check_mark: |

## Reporting a Vulnerability

Please do **not** report security vulnerabilities through public issues. Report them privately by email to **code@jkaindl.de** (PGP-encrypted mail is welcome). You will receive a prompt acknowledgement and updates as the fix progresses.

## Data Handling / Scope

AnySource Sideloader downloads plugin code and writes it into your vault, so installing a plugin means running third-party code.

- **Network:** requests go to the forges of the plugins you install and to the hosts of your catalogs (one catalog on `git.jkaindl.de` is subscribed by default and can be removed); a forge may redirect a download to its file storage.
- **Verification:** downloaded files are checked against `checksums.sha256` when a release ships one. Without one the dialog says so. Checksums prove transport integrity, not authenticity.
- **Writes:** plugin files into the plugin folder of the vault, and the plugin's own settings.
- **Access tokens:** stored in Obsidian's keychain, not in `data.json`. On desktop a token is dropped on a redirect to another origin. On mobile no token is sent unless you allow it per host and device for a limited time.

The known gaps are listed in [Limitations](docs/explanation/limitations.md) and [the security model](docs/explanation/security-model.md).
