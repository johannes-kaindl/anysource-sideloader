// vendored from code-kit@0.136.0, src/ts/pure/version-compare.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Comparing version strings of the form `x.y.z`, with an optional `v` in front (a release tag).
 *
 *  Each dot-separated part is read with `parseInt`; a part that is missing or not a number counts as 0, so `1.2` equals `1.2.0`.
 *
 *  Pre-releases have SemVer precedence: `1.0.0-beta.1` is older than `1.0.0`; identifiers compare one by one (numbers by value and
 *  below words, words by code unit, the shorter list first). `+build` metadata is ignored. This applies only to a string that reads
 *  as digits and dots followed by `-…` or `+…`; anything else (`birds-of-yore-1.0`) is read part by part as above.
 *
 *  So a later fix published as `2.0-fork.3` counts as OLDER than `2.0`, and `+build.6` equals `+build.5`. Not read as a pre-release:
 *  `1.0.0beta.1`, `1.0.0-beta_1.2` and `release-1.0.0-beta.1` still count as newer than the final version.
 *
 *  Origin: obsidian-kit `apps/anysource-sideloader/core/version.ts` (Welle 48). One difference: the app had no pre-release
 *  precedence, so `1.0.0-beta.1` counted as newer than `1.0.0`. Pure, no import, linear. */

/** Trims and drops a leading `v` that stands before a digit (`v1.2.3` → `1.2.3`; `version-1.2` stays). */
export function normalizeVersion(tagOrVersion: string): string {
  return tagOrVersion.trim().replace(/^v(?=\d)/, "");
}

const SEMVER_SHAPE = /^(\d+(?:\.\d+)*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]*)?$/;

function split(version: string): { core: string[]; pre: string[] | null } {
  const text = normalizeVersion(version);
  const m = SEMVER_SHAPE.exec(text);
  return m === null ? { core: text.split("."), pre: null } : { core: (m[1] ?? "").split("."), pre: m[2]?.split(".") ?? null };
}

const NUMERIC = /^\d+$/;

function comparePre(a: string[], b: string[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i] ?? "", y = b[i] ?? "";
    const nx = NUMERIC.test(x), ny = NUMERIC.test(y);
    if (nx && ny) {
      if (Number(x) !== Number(y)) return Number(x) - Number(y);
    } else if (nx !== ny) return nx ? -1 : 1;
    else if (x !== y) return x < y ? -1 : 1;
  }
  return a.length - b.length;
}

/** Negative, 0 or positive: `a` is older than, equal to or newer than `b` (see the module header for the reading). */
export function compareVersions(a: string, b: string): number {
  const va = split(a);
  const vb = split(b);
  const len = Math.max(va.core.length, vb.core.length);
  for (let i = 0; i < len; i++) {
    const na = Number.parseInt(va.core[i] ?? "0", 10) || 0;
    const nb = Number.parseInt(vb.core[i] ?? "0", 10) || 0;
    if (na !== nb) return na - nb;
  }
  if (va.pre === null || vb.pre === null) return (va.pre === null ? 1 : 0) - (vb.pre === null ? 1 : 0);
  return comparePre(va.pre, vb.pre);
}

export function isNewer(candidate: string, installed: string): boolean {
  return compareVersions(candidate, installed) > 0;
}
