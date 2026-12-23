---
plugin: anysource-sideloader
bereich: explanation
summary: "Obsidian's requestUrl passes the Authorization header on to a redirect target, even on another host (measured for 302 and 303, Obsidian 1.15.1, 2026-12-15)."
---

# Known limitations

> **Diátaxis: Explanation.** Understanding-oriented — what is not solved, and how well it is understood.

## On desktop, a redirect no longer carries the access token to another host

Obsidian's `requestUrl` passes the `Authorization` header on to a redirect target, even on another host (measured for 302 and 303, Obsidian 1.15.1, 2026-12-15). Since 0.14.0 the plugin follows redirects itself with its own certificate check and drops the token header when the target is another origin. This needs the desktop app: on mobile `requestUrl` follows redirects itself, so by default the plugin leaves the token out of the request; public sources keep working. You can allow it per host, per device and for a limited time (1 hour, 24 hours or 7 days) in the **Connection** section; you have to type “Yes”, and the permission does not sync. While it is active, a redirect can carry the token to another host. Whether a phone really does so has not been measured. Still enter tokens only for hosts you trust and give them as little scope as possible.

## GitLab

On mobile the rule above applies to GitLab too: no token unless you allowed it for that host. Public GitLab projects need none. On desktop the token is dropped on a redirect to another origin, like the others.

Not measured: a private project with a token, and a self-managed instance. A private **catalog** hosted on GitLab is not supported, because catalogs are requested with `Authorization`, which GitLab does not take.

## Private GitHub sources are experimental

One half of why is measured; the other half is not, and the distinction matters.

**What is measured (2026-09-01, Obsidian 1.13.7, against a local server):** Obsidian's `requestUrl` **forwards the `Authorization` header across a redirect to a different host** — for both 302 and 303, in 4 of 4 requests. Node's `fetch` strips it on the same setup.

Before 0.14.0, private GitHub asset downloads passed the bearer token on to the pre-signed S3 URL after the 302, which typically rejects requests carrying two authentication mechanisms at once.

**What is not measured:** how S3 actually answers in that case. Establishing that needs a real private GitHub repository, which the available test account could not provide.

Private **Forgejo and Gitea** sources are on entirely different footing: supported end to end and covered by an integration test against a real private repository, from detection through release lookup to asset download.

## Checksums prove transport, not authenticity

Covered in full in [the security model](security-model.md). Short version: the sums are fetched from the same forge as the payload and are not signed.

## Installing runs third-party code

Also in [the security model](security-model.md). There is no sandbox; the confirmation dialog is the only gate.

## The raw fallback only knows `main` and `master`

There is no branch or tag selection. A repository whose default branch is named anything else cannot be installed through the raw path. The error message always names the `main` attempt, because that is the expected name — so a repository on `develop` reports a failure about `main`.

## A locked-down instance can be misdetected

Forge detection probes `/api/v1/version` without a token. An instance that gates that endpoint behind authentication looks like "no Gitea API here", the plugin falls back to raw files, and those fail too. The result is a raw-fallback error on an instance that has a working API.

## Adoption only sees catalog entries

Plugins already in your vault are recognised by matching them against subscribed catalogs. A plugin that appears in no subscribed catalog will not show up as adoptable; add its repository as a source instead.

## The settings page blanks during a self-update

When the Sideloader updates itself, the settings page you are looking at goes blank, because the plugin drawing it unloads itself for a moment. The window stays open and the tab is immediately available again. Cosmetic, but it looks alarming the first time.
