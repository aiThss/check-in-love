import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { THUMB_CACHE_NAME } from './memory-image-loader';

describe('saved thumbnails', () => {
  it('are kept by the service worker when a new version activates', () => {
    const sw = readFileSync(resolve(import.meta.dirname, '../../public/sw.js'), 'utf8');
    expect(sw).toContain(`const THUMB_CACHE_NAME = '${THUMB_CACHE_NAME}';`);
    expect(sw).toContain('key !== CACHE_NAME && key !== THUMB_CACHE_NAME');
  });
});
