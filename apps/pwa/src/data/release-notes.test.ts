import { describe, expect, it } from 'vitest';
import {
  classifyCommit,
  mergeReleaseNotes,
  parseGeneratedReleaseNotesTs,
  renderGeneratedReleaseNotesTs,
  // @ts-expect-error ESM helper module without TypeScript declaration file
} from '../../../../scripts/release-notes-lib.mjs';
import { RELEASE_NOTES } from './release-notes';

describe('release-notes auto-sync', () => {
  it('classifies feature, UI, visible fix, and trailer commits while skipping internal ones', () => {
    const featRes = classifyCommit({
      hash: 'abcdef1234567890',
      date: '2026-12-26T10:00:00+07:00',
      subject: 'feat(pwa): thêm nút chia sẻ Quỹ MoMo trong ống heo',
      files: ['apps/pwa/src/pages/piggy-bank.ts'],
    });
    expect(featRes?.include).toBe(true);
    expect(featRes?.items[0].icon).toBe('gift');
    expect(featRes?.items[0].cta?.route).toBe('/app/piggy-bank');
    expect(featRes?.items[0].category).toBe('feature');

    const styleRes = classifyCommit({
      hash: 'bcdef12345678901',
      date: '2026-12-26T11:00:00+07:00',
      subject: 'style(pwa): căn lại khoảng cách thẻ Kỷ niệm',
      files: ['apps/pwa/src/styles/20-pages/memories.css'],
    });
    expect(styleRes?.include).toBe(true);
    expect(styleRes?.items[0].category).toBe('ui');

    const uiFixRes = classifyCommit({
      hash: 'cdef123456789012',
      date: '2026-12-26T12:00:00+07:00',
      subject: 'fix(pwa): sửa lỗi hiển thị font tiếng Việt trên modal',
      files: ['apps/pwa/src/pages/profile.ts', 'apps/pwa/src/styles/20-pages/profile.css'],
    });
    expect(uiFixRes?.include).toBe(true);
    expect(uiFixRes?.items[0].category).toBe('ui');

    const trailerRes = classifyCommit({
      hash: 'def1234567890123',
      date: '2026-12-26T13:00:00+07:00',
      subject: 'fix(api): cập nhật tính toán ống heo',
      body: 'Whats-New-Title: Quỹ chung đồng bộ nhanh hơn\nWhats-New-Body: Số dư hai đứa cập nhật tức thì.\nWhats-New-Icon: gift\nWhats-New-Route: /app/piggy-bank\nWhats-New-Cta: Mở ngay',
      files: ['apps/api/src/routes/piggy-bank.ts'],
    });
    expect(trailerRes?.include).toBe(true);
    expect(trailerRes?.items[0].title).toBe('Quỹ chung đồng bộ nhanh hơn');
    expect(trailerRes?.items[0].cta).toEqual({ label: 'Mở ngay', route: '/app/piggy-bank' });

    const androidRes = classifyCommit({
      hash: 'ef12345678901234',
      date: '2026-12-26T14:00:00+07:00',
      subject: 'feat(android): rung nhẹ khi mở app',
      files: ['apps/android/app/src/main/java/com/example/lovecheck/MainActivity.kt'],
    });
    expect(androidRes?.items[0].androidOnly).toBe(true);

    expect(
      classifyCommit({
        hash: '11111112222222',
        date: '2026-12-26T10:00:00+07:00',
        subject: 'docs: update handoff notes',
        files: ['HANDOFF.md'],
      }),
    ).toBeNull();
    expect(
      classifyCommit({
        hash: '22222223333333',
        date: '2026-12-26T10:00:00+07:00',
        subject: 'chore: cleanup unused variables',
        files: ['apps/pwa/src/pages/home.ts'],
      }),
    ).toBeNull();
    expect(
      classifyCommit({
        hash: '33333334444444',
        date: '2026-12-26T10:00:00+07:00',
        subject: 'test(pwa): add piggy bank tests',
        files: ['apps/pwa/src/pages/piggy-bank.test.ts'],
      }),
    ).toBeNull();
    expect(
      classifyCommit({
        hash: '44444445555555',
        date: '2026-12-26T10:00:00+07:00',
        subject: 'build(android): bump versionCode',
        files: ['apps/android/app/build.gradle.kts'],
      }),
    ).toBeNull();
    expect(
      classifyCommit({
        hash: '55555556666666',
        date: '2026-12-26T10:00:00+07:00',
        subject: 'refactor(pwa): split helpers',
        files: ['apps/pwa/src/pages/home.ts'],
      }),
    ).toBeNull();
    expect(
      classifyCommit({
        hash: '66666667777777',
        date: '2026-12-26T10:00:00+07:00',
        subject: 'feat(admin): add stats chart',
        files: ['apps/admin/src/pages/dashboard.ts'],
      }),
    ).toBeNull();
    expect(
      classifyCommit({
        hash: '77777778888888',
        date: '2026-12-26T10:00:00+07:00',
        subject: 'feat(pwa): internal toggle [skip-whats-new]',
        files: ['apps/pwa/src/pages/home.ts'],
      }),
    ).toBeNull();
    expect(
      classifyCommit({
        hash: '88888889999999',
        date: '2026-12-26T10:00:00+07:00',
        subject: 'feat(pwa): update whats new component',
        files: ['apps/pwa/src/ui/whats-new.ts', 'apps/pwa/src/data/release-notes.ts'],
      }),
    ).toBeNull();
  });

  it('merges shallow-clone commits, bumps id on same day, deduplicates, and round-trips TS output', () => {
    const first = mergeReleaseNotes({
      commits: [
        {
          hash: 'aaaa1112222222',
          date: '2026-12-25T12:00:00+07:00',
          subject: 'feat(pwa): thêm nút mở nhanh bản đồ',
          files: ['apps/pwa/src/pages/home.ts'],
        },
      ],
      sinceDate: '2026-12-25T00:00:00+07:00',
      maxItems: 3,
    });
    expect(first.id).toBe('2026-12-25-aaaa111');
    expect(first.dateLabel).toBe('25/12/2026');

    const second = mergeReleaseNotes({
      commits: [
        {
          hash: 'bbbb2223333333',
          date: '2026-12-25T15:00:00+07:00',
          subject: 'feat(pwa): thêm chia sẻ Quỹ MoMo',
          files: ['apps/pwa/src/pages/piggy-bank.ts'],
        },
        {
          hash: 'cccc3334444444',
          date: '2026-12-25T14:00:00+07:00',
          subject: 'style(pwa): làm mềm thẻ Kỷ niệm',
          files: ['apps/pwa/src/styles/20-pages/memories.css'],
        },
        {
          hash: 'dddd4445555555',
          date: '2026-12-25T13:00:00+07:00',
          subject: 'feat(pwa): thêm lọc theo cảm xúc',
          files: ['apps/pwa/src/pages/memories.ts'],
        },
      ],
      existing: first,
      sinceDate: '2026-12-25T00:00:00+07:00',
      maxItems: 3,
    });

    expect(second.id).toBe('2026-12-25-bbbb222');
    expect(second.items).toHaveLength(3);
    expect(second.items[0].commitHash).toBe('bbbb222');
    expect(second.teaser.length).toBeLessThanOrEqual(44);

    const ts = renderGeneratedReleaseNotesTs(second);
    expect(parseGeneratedReleaseNotesTs(ts)).toEqual(second);
  });

  it('includes all feature/UI commits from 2026-12-25 in live RELEASE_NOTES', () => {
    const hashes = new Set(RELEASE_NOTES.items.map((item) => item.commitHash));
    expect(hashes.has('1e0020f')).toBe(true);
    expect(hashes.has('d12f9de')).toBe(true);
    expect(hashes.has('c00189e')).toBe(true);
    expect(hashes.has('f5da260')).toBe(true);
  });
});
