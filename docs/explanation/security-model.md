---
plugin: anysource-sideloader
bereich: explanation
summary: "This page is deliberately about what the plugin does not protect you from, because that is the part checksums and confirmation dialogs make easy to misjudge."
---

# The security model

> **Diátaxis: Explanation.** Understanding-oriented. Read this before installing anything you did not write.

This page is deliberately about what the plugin does **not** protect you from, because that is the part checksums and confirmation dialogs make easy to misjudge.

## Installing a plugin runs third-party code

An Obsidian plugin has full access to the Obsidian API: your vault's contents, the network, and on desktop the parts of your machine Obsidian can reach. There is no sandbox, no permission model and no capability system — not in this plugin, and not in Obsidian.

**The install confirmation is the only gate, and the judgement behind it is yours.** That is equally true of the Community Store; the difference is that the store performs an automated review first, and a sideload does not.

Practical consequence: treat adding a source the way you would treat running someone's script. The question is not "is this plugin safe" but "do I trust whoever controls this repository, now and for every future update".

## What checksum verification proves

When a release carries `checksums.sha256`, every downloaded asset is hashed and compared before anything is written to your vault. A mismatch blocks the install. A file that the checksum file does not list cannot be checked; the confirmation dialog names it.

This proves **transport integrity**: the bytes you got are the bytes the release says it has. It catches corruption, a truncated download and a mixed-up asset.

It does **not** prove authenticity. The checksum file is fetched from the same forge as the payload it verifies, and it is not signed. A forge that has been compromised, or a maintainer account that has been taken over, can publish a tampered release together with matching sums, and verification passes. Defending against that needs signatures and a key you have independently, which this plugin does not implement.

## What the pin catches

After every install or update the plugin remembers the version and a hash of the `main.js` it wrote (in `data.json`, next to the plugin's entry). When the same version number later comes back with different bytes — a release that was rebuilt or replaced — the install dialog stops with its own warning. That is the one case a checksum file cannot show you: the checksums of a replaced release match the replacement.

It only compares when it has something to compare. A plugin you adopted without installing it through the sideloader has no pin yet, a newer version has nothing to be compared with, and the update *check* downloads no files. The pin is a tripwire for reinstalling a version you already have, not a signature.

## What the id guard does

An install is bound to the plugin id it was made with. If a later release carries a different id, the update is refused rather than applied.

This closes one specific hole: a repository you tracked for plugin A cannot quietly start shipping plugin B into the folder Obsidian loads A from.

## Tokens

Access tokens are stored per host in Obsidian's keychain — typed into a masked field with a show button, under an entry the plugin names itself per host and vault — never in `data.json`, never in plain text. The settings file holds only the identifier of the keychain entry.

On mobile no token is sent unless you allowed it for that host, on that device, for a limited time (see [Limitations](limitations.md)).

Tokens are scoped by host, so a token for your organisation's Forgejo is never sent to another forge. Note that a token is sent to **every** source on the host it belongs to.

Over unencrypted `http` a token is sent only to this computer, or to hosts for which you turned on **Allow unencrypted on the home network** (off by default).

⚠️ One measured caveat applies to private **GitHub** sources specifically — the token can leave the host it was scoped to. See [Limitations](limitations.md).

## Nothing happens unattended

There is no silent auto-update. The startup check reads; it never writes. Every install and every update is a deliberate action with a confirmation showing the release notes first.

This is a design position rather than an implementation detail: an unattended update path would mean that trusting a repository once means trusting every future release from it, unread.

## Release notes are remote content

The release notes shown before an update are Markdown from the remote release, written by whoever publishes it. Before rendering, images become plain text and code elements are removed; after rendering, remote sources and dangerous link targets (`javascript:`, `data:`, `file:`, `app:`, `obsidian:`) are stripped. Opening release notes therefore loads nothing; an ordinary `https` link stays clickable.
