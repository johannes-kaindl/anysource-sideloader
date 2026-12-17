// vendored from obsidian-kit@0.159.2, src/apps/anysource-sideloader/core/catalog.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { isValidPluginId } from "./install";
import { parseRepoUrl } from "../../../code-kit/forge";
import { appError } from "../strings";
import { isRecord } from "../../../code-kit/is-record";

export interface CatalogEntry {
  id: string;
  name: string;
  description: string;
  repo: string;
  author: string;
  tags: string[];
}

export interface Catalog {
  catalogVersion: 1;
  name: string;
  plugins: CatalogEntry[];
}

function parseEntry(v: unknown): CatalogEntry | null {
  if (!isRecord(v)) return null;
  const { id, name, description, repo, author, tags } = v;
  if (typeof id !== "string" || !isValidPluginId(id)) return null;
  if (typeof name !== "string" || typeof description !== "string") return null;
  if (typeof repo !== "string" || typeof author !== "string") return null;
  if (!parseRepoUrl(repo)) return null;
  const safeTags = Array.isArray(tags) ? tags.filter((t): t is string => typeof t === "string") : [];
  return { id, name, description, repo, author, tags: safeTags };
}

export function parseCatalog(jsonText: string): Catalog {
  const data: unknown = JSON.parse(jsonText);
  if (!isRecord(data)) throw appError("errors.catalogNotObject");
  if (data.catalogVersion !== 1) {
    throw appError("errors.catalogVersionUnsupported", String(data.catalogVersion));
  }
  if (typeof data.name !== "string") throw appError("errors.catalogNameMissing");
  const rawPlugins = Array.isArray(data.plugins) ? data.plugins : [];
  const plugins: CatalogEntry[] = [];
  for (const entry of rawPlugins) {
    const parsed = parseEntry(entry);
    if (parsed) plugins.push(parsed);
  }
  return { catalogVersion: 1, name: data.name, plugins };
}
