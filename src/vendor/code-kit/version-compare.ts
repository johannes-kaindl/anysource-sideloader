// vendored from code-kit@0.129.2, src/ts/pure/version-compare.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Comparing version strings of the form `x.y.z`, with an optional `v` in front (a release tag).
 *
 *  Each dot-separated part is read with `parseInt`; a part that is missing or not a number counts as 0, so `1.2` equals `1.2.0`.
 *
 *  **Limit: there is no precedence for pre-releases.** A suffix is not understood: `1.2.3-beta` equals `1.2.3`, and a suffix with
 *  a dot adds a fourth part, so `1.0.0-beta.1` counts as NEWER than `1.0.0`. A caller that can meet pre-releases filters them out
 *  before it compares.
 *
 *  Origin: obsidian-kit `apps/anysource-sideloader/core/version.ts` (Welle 48), unchanged. Pure, no import, linear. */

/** Trims and drops a leading `v` that stands before a digit (`v1.2.3` → `1.2.3`; `version-1.2` stays). */
export function normalizeVersion(tagOrVersion: string): string {
  return tagOrVersion.trim().replace(/^v(?=\d)/, "");
}

/** Negative, 0 or positive: `a` is older than, equal to or newer than `b` (see the module header for the reading). */
export function compareVersions(a: string, b: string): number {
  const pa = normalizeVersion(a).split(".");
  const pb = normalizeVersion(b).split(".");
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const na = Number.parseInt(pa[i] ?? "0", 10) || 0;
    const nb = Number.parseInt(pb[i] ?? "0", 10) || 0;
    if (na !== nb) return na - nb;
  }
  return 0;
}

export function isNewer(candidate: string, installed: string): boolean {
  return compareVersions(candidate, installed) > 0;
}
