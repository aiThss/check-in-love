/* global console, process */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_MAX_ITEMS,
  DEFAULT_SINCE_DATE,
  mergeReleaseNotes,
  parseGeneratedReleaseNotesTs,
  renderGeneratedReleaseNotesTs,
} from './release-notes-lib.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_OUTPUT_PATH = path.join(
  DEFAULT_REPO_ROOT,
  'apps',
  'pwa',
  'src',
  'data',
  'release-notes.generated.ts',
);

function readCommitFiles(repoRoot, hash) {
  try {
    const out = execFileSync(
      'git',
      ['-c', `safe.directory=${repoRoot}`, 'diff-tree', '--no-commit-id', '--name-only', '-r', hash],
      { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    // Một số repo Syncthing có thể thiếu tree object cũ; vẫn phân loại an toàn theo message.
    return [];
  }
}

function readGitCommits(repoRoot, sinceDate, limit = 40) {
  const raw = execFileSync(
    'git',
    [
      '-c',
      `safe.directory=${repoRoot}`,
      'log',
      '-n',
      String(limit),
      '--no-merges',
      '--format=%H%x1f%aI%x1f%s%x1f%b%x1e',
    ],
    { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );

  const sinceMs = Date.parse(sinceDate);
  const commits = [];
  for (const record of raw.split('\x1e')) {
    const cleaned = record.replace(/^\r?\n/, '');
    if (!cleaned) continue;
    const [hash, date, subject, body = ''] = cleaned.split('\x1f');
    if (!hash || !date || !subject) continue;
    const commitMs = Date.parse(date);
    if (Number.isFinite(sinceMs) && Number.isFinite(commitMs) && commitMs < sinceMs) {
      continue;
    }
    const files = readCommitFiles(repoRoot, hash.trim());
    commits.push({
      hash: hash.trim(),
      date: date.trim(),
      subject: subject.trim(),
      body: body.trim(),
      files,
    });
  }
  return commits;
}

export function syncReleaseNotes({
  repoRoot = DEFAULT_REPO_ROOT,
  outputPath = DEFAULT_OUTPUT_PATH,
  sinceDate = DEFAULT_SINCE_DATE,
  maxItems = DEFAULT_MAX_ITEMS,
  quiet = false,
} = {}) {
  const existingSource = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : '';
  const existing = parseGeneratedReleaseNotesTs(existingSource);

  let commits;
  try {
    commits = readGitCommits(repoRoot, sinceDate);
  } catch (err) {
    if (!quiet) {
      console.warn('[release-notes] Không đọc được lịch sử git, giữ nguyên file hiện tại:', err?.message || err);
    }
    return { updated: false, notes: existing, skipped: true };
  }

  const notes = mergeReleaseNotes({ commits, existing, sinceDate, maxItems });
  const nextSource = renderGeneratedReleaseNotesTs(notes);

  if (existingSource === nextSource) {
    if (!quiet) {
      console.log(`[release-notes] Đã đồng bộ (${notes.id}, ${notes.items.length} mục).`);
    }
    return { updated: false, notes, skipped: false };
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, nextSource, 'utf8');
  if (!quiet) {
    console.log(`[release-notes] Đã cập nhật ${path.relative(repoRoot, outputPath)} (${notes.id}, ${notes.items.length} mục).`);
  }
  return { updated: true, notes, skipped: false };
}

const isCliRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isCliRun) {
  syncReleaseNotes();
}
