/* global console, process, fetch, AbortSignal */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const DEFAULT_MANIFEST_PATH = path.join(REPO_ROOT, 'apps', 'pwa', 'vn-manifest.json');
const DEFAULT_META_PATH = path.join(REPO_ROOT, 'node_modules', 'vnlogos', 'dist', 'meta.json');

function normalizeNameKey(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Compares a section (`dishes`, `lines`, or `brands`) between `vn-manifest.json` and `meta.json`.
 * Detects:
 *  - `added`: new IDs present in `metaItems` (not paired as an ID rename)
 *  - `removed`: manifest IDs missing from `metaItems` (not paired as an ID rename)
 *  - `renamed`: either (a) same ID whose display `name` changed vs pinned `manifestNames`, or
 *               (b) a removed ID + added ID sharing the exact same normalized display `name`.
 */
function diffSection(manifestIds, manifestNames, metaItems) {
  const pinnedNames = manifestNames || {};
  const metaById = new Map(metaItems.map((item) => [item.id, item]));
  const manifestSet = new Set(manifestIds);

  const rawRemovedIds = manifestIds.filter((id) => !metaById.has(id));
  const rawAddedItems = metaItems.filter((item) => !manifestSet.has(item.id));

  const renamed = [];
  const pairedRemoved = new Set();
  const pairedAdded = new Set();

  // 1) Detect ID renames where normalized display name stayed identical
  const addedByNormName = new Map();
  for (const item of rawAddedItems) {
    const key = normalizeNameKey(item.name);
    if (!key) continue;
    const list = addedByNormName.get(key) || [];
    list.push(item);
    addedByNormName.set(key, list);
  }

  for (const oldId of rawRemovedIds) {
    const oldName = pinnedNames[oldId];
    const key = normalizeNameKey(oldName);
    if (!key) continue;
    const candidates = addedByNormName.get(key);
    const match = candidates?.find((candidate) => !pairedAdded.has(candidate.id));
    if (match) {
      pairedRemoved.add(oldId);
      pairedAdded.add(match.id);
      renamed.push({
        kind: 'id',
        fromId: oldId,
        toId: match.id,
        fromName: oldName,
        toName: match.name,
      });
    }
  }

  // 2) Detect display-name renames where ID stayed the same
  for (const id of manifestIds) {
    const metaItem = metaById.get(id);
    const oldName = pinnedNames[id];
    if (metaItem && oldName && oldName !== metaItem.name) {
      renamed.push({
        kind: 'name',
        fromId: id,
        toId: id,
        fromName: oldName,
        toName: metaItem.name,
      });
    }
  }

  const added = rawAddedItems
    .filter((item) => !pairedAdded.has(item.id))
    .map((item) => ({ id: item.id, name: item.name }));

  const removed = rawRemovedIds
    .filter((id) => !pairedRemoved.has(id))
    .map((id) => ({ id, name: pinnedNames[id] || id }));

  return {
    added,
    removed,
    renamed,
    hasChanges: added.length > 0 || removed.length > 0 || renamed.length > 0,
  };
}

export function compareManifestWithMeta(manifest, meta) {
  const allowedCategories = new Set(manifest.allowedBrandCategories || []);
  const eligibleBrands = (meta.brands || []).filter((brand) => allowedCategories.has(brand.category));

  const dishes = diffSection(
    manifest.dishes || [],
    manifest.names?.dishes,
    meta.dishes || [],
  );
  const lines = diffSection(
    manifest.lines || [],
    manifest.names?.lines,
    meta.lines || [],
  );
  const brands = diffSection(
    manifest.brands || [],
    manifest.names?.brands,
    eligibleBrands,
  );

  return {
    manifestVersion: manifest.version || 'unknown',
    metaVersion: meta.version || 'unknown',
    versionChanged: (manifest.version || '') !== (meta.version || ''),
    dishes,
    lines,
    brands,
    hasChanges:
      (manifest.version || '') !== (meta.version || '') ||
      dishes.hasChanges ||
      lines.hasChanges ||
      brands.hasChanges,
  };
}

async function fetchNpmLatestVersion(skipNpm) {
  if (skipNpm) {
    return { status: 'skipped', latest: null };
  }
  try {
    const response = await fetch('https://registry.npmjs.org/vnlogos/latest', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) {
      return { status: 'offline', latest: null, reason: `HTTP ${response.status}` };
    }
    const payload = await response.json();
    return {
      status: 'online',
      latest: typeof payload?.version === 'string' ? payload.version : null,
    };
  } catch (error) {
    return {
      status: 'offline',
      latest: null,
      reason: error instanceof Error ? error.message : 'network unavailable',
    };
  }
}

function parseCliArgs(argv) {
  const opts = {
    metaFile: DEFAULT_META_PATH,
    manifestFile: DEFAULT_MANIFEST_PATH,
    skipNpm: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--meta-file' && argv[i + 1]) {
      opts.metaFile = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith('--meta-file=')) {
      opts.metaFile = path.resolve(arg.slice('--meta-file='.length));
    } else if (arg === '--manifest-file' && argv[i + 1]) {
      opts.manifestFile = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith('--manifest-file=')) {
      opts.manifestFile = path.resolve(arg.slice('--manifest-file='.length));
    } else if (arg === '--skip-npm') {
      opts.skipNpm = true;
    } else if (arg === '--json') {
      opts.json = true;
    }
  }
  return opts;
}

function formatSectionReport(label, section) {
  const out = [];
  if (!section.hasChanges) {
    out.push(`  ${label}: clean (no changes)`);
    return out;
  }
  out.push(
    `  ${label}: +${section.added.length} added, -${section.removed.length} removed, ~${section.renamed.length} renamed`,
  );
  for (const item of section.added) {
    out.push(`    [added]   ${item.id} (${item.name})`);
  }
  for (const item of section.removed) {
    out.push(`    [removed] ${item.id} (${item.name})`);
  }
  for (const item of section.renamed) {
    if (item.kind === 'id') {
      out.push(`    [renamed] ${item.fromId} -> ${item.toId} (${item.toName})`);
    } else {
      out.push(`    [renamed] ${item.fromId}: "${item.fromName}" -> "${item.toName}"`);
    }
  }
  return out;
}

async function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  const manifest = JSON.parse(fs.readFileSync(opts.manifestFile, 'utf8'));
  const meta = JSON.parse(fs.readFileSync(opts.metaFile, 'utf8'));

  const diff = compareManifestWithMeta(manifest, meta);
  const npmInfo = await fetchNpmLatestVersion(opts.skipNpm);

  if (opts.json) {
    console.log(JSON.stringify({ ...diff, npm: npmInfo }, null, 2));
    return;
  }

  console.log(`vnlogos check — manifest v${diff.manifestVersion} vs meta v${diff.metaVersion}`);
  if (npmInfo.status === 'online' && npmInfo.latest) {
    const note = npmInfo.latest === diff.manifestVersion ? 'up to date' : 'update available';
    console.log(`  npm registry latest: v${npmInfo.latest} (${note})`);
  } else if (npmInfo.status === 'skipped') {
    console.log('  npm registry latest: skipped (--skip-npm)');
  } else {
    console.log(`  npm registry latest: offline fallback (${npmInfo.reason || 'unreachable'})`);
  }

  for (const line of formatSectionReport('dishes', diff.dishes)) console.log(line);
  for (const line of formatSectionReport('lines', diff.lines)) console.log(line);
  for (const line of formatSectionReport('brands', diff.brands)) console.log(line);

  if (!diff.hasChanges) {
    console.log('Status: IN SYNC (no files modified).');
  } else {
    console.log('Status: CHANGES DETECTED (review above before updating vn-manifest.json & running vnlogos:sync).');
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === __filename) {
  runCli().catch((error) => {
    console.error('[vnlogos:check] Failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
