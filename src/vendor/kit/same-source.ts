// vendored from obsidian-kit@0.164.3, src/pure/same-source.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Ob zwei Adressen dieselbe Repository-Quelle meinen (Forge, Besitzer, Repository). Forges mit API unterscheiden Groß- und Kleinschreibung nicht;
 *  eine rohe Datei-Quelle (`kind: "raw"`) ist ein Pfad auf einem Webserver und wird genau verglichen, nur Schema und Host nie. */
import type { ForgeKind, RepoRef } from "../code-kit/forge";

export type SourceAddress = Pick<RepoRef, "baseUrl" | "owner" | "repo"> & { kind?: ForgeKind };

export function sameSource(a: SourceAddress, b: SourceAddress): boolean {
  const exactPath = a.kind === "raw" || b.kind === "raw";
  const key = ({ baseUrl, owner, repo }: SourceAddress): string => {
    const address = `${baseUrl}/${owner}/${repo}`;
    if (!exactPath) return address.toLowerCase();
    return address.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, (origin) => origin.toLowerCase());
  };
  return key(a) === key(b);
}
