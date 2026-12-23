---
plugin: anysource-sideloader
bereich: how-to
summary: "Private repositories and private catalogs need authentication."
---

# How to use private repositories

> **Diátaxis: How-to.** Task-oriented.

Private repositories and private catalogs need authentication. Tokens are stored **per forge host**, not per repository.

## GitLab

For GitLab the token is sent as `PRIVATE-TOKEN` (use a project or personal access token that can only read). This has not been measured against a private project yet, and on mobile no token is sent unless you allowed it, see below.

## Phone and tablet

On mobile no token is sent by default, because the system follows redirects itself; requests go out without it, so only public sources work. To allow it for one host on one device, open the **Connection** section, switch on **Send the token without redirect protection**, choose 1 hour, 24 hours or 7 days and type “Yes”. The permission is stored on that device only, ends by itself and can be switched off there.

## Add a token

In the plugin's settings, add the host you need a token for — for example `git.example.org` — and paste the token.

The field is masked; the eye button shows the value. The token goes into Obsidian's own keychain, under one entry per host and vault that the plugin names itself. It is never written to `data.json` and never stored in plain text. What is kept in the plugin's settings file is only the identifier of the keychain entry.

If you picked a keychain entry in an earlier version, the plugin copies its value into the host's own entry when it loads. The picked entry stays as it is, and removing a host deletes only the plugin's own entry. If the plugin's entry already holds a different value, it changes nothing and asks you to enter the token again.

From then on, any source or catalog on that host is fetched with that token.

## A forge on your home network without https

Over unencrypted `http` the plugin sends a token only to this computer (`localhost`, `127.0.0.1`, `[::1]`). For any other `http` address, such as a forge on your home network, the request is not sent and you get an error until you turn on **Allow unencrypted on the home network** for that host in the **Connection** section. The switch is off by default and belongs to one host (name and port).

With the switch on, anyone on the network can read the token. Use it only in your own home network, and use `https` where the server offers it.

## The organisation case

This is the mechanism that makes internal distribution work: an organisation runs a private Forgejo or Gitea instance holding internal plugins and one catalog listing them, and each member adds one token scoped to that host. Everything else — install, update check, checksum verification — behaves exactly as it does for public sources.

Private Forgejo and Gitea sources are supported end to end and covered by an integration test against a real private repository.

## Private GitHub is experimental

Private **GitHub** sources are not on the same footing, and the reason is measured rather than suspected. See [Limitations](../explanation/limitations.md) for what is known and what is not.

## A detection pitfall on locked-down instances

Forge detection probes `/api/v1/version` **without** sending a token. On an instance that puts even that endpoint behind authentication, the probe looks like "there is no Gitea API here" and the plugin falls back to reading raw files — which then also fails, because those need the token too. The symptom is a raw-fallback error on an instance that does have a perfectly good API.
