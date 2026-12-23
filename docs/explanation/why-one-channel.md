---
plugin: anysource-sideloader
bereich: explanation
summary: "The Obsidian Community Store depends on GitHub as a single point of failure."
---

# Why releases should not depend on one place

> **Diátaxis: Explanation.** Understanding-oriented — background and trade-offs.

## The problem this plugin exists for

The Obsidian Community Store depends on GitHub as a single point of failure. Not for hosting the store, but for hosting every plugin in it: the store lists releases, and those releases live on GitHub.

That dependency is invisible right up to the moment an account is flagged. When it happens, every plugin whose maintainer is caught in the sweep becomes uninstallable overnight — not because anything is wrong with the code, and not through any decision about the plugins themselves. One such flag removed 21 plugins from the store in a single day.

There is no appeal path that runs on a useful timescale, and no way for a user who already has the plugin to get the next version. The plugin is fine. Its only road is closed.

## What the plugin does about it

It removes the assumption that a plugin's releases live in one particular place. A release can sit on GitHub, on a self-hosted Forgejo or Gitea, or behind a plain HTTP(S) URL, and the plugin installs and updates from there directly — regardless of whether the Community Store lists it at all.

## Where this plugin and its catalog come from

AnySource Sideloader itself is listed in the Community Store, and that is the recommended way to install it. Its releases are also on GitHub.

The catalog that is subscribed out of the box lists the author's plugins with their releases on `git.jkaindl.de`, a self-hosted Forgejo. Installing from that catalog therefore does not depend on GitHub or on the Store.

## What the second path costs

A self-hosted forge is one server, not one of the largest hosting providers: if it does not answer, nothing installs or updates from it until it does. Plugins you already have keep working; they live in your vault, not on a server.

Two release paths can also drift apart: a version can exist in one place and not yet in the other. The Sideloader follows the source recorded for each tracked plugin.

## What this means for you

Distribution is not the same thing as trust. Anything you install through this plugin is third-party code running with full Obsidian API access, and the confirmation dialog is the only gate. That is discussed separately in [the security model](security-model.md).
