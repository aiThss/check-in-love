import { describe, expect, it } from 'vitest';
import { buildMimeSenderHeaders } from './email';

describe('buildMimeSenderHeaders', () => {
  it('RFC 2047-encodes non-ASCII display names and aligns envelope/From with authenticated SMTP user', () => {
    const result = buildMimeSenderHeaders('Check IN Love 💕 <support@couple.io.vn>', 'admin@couple.io.vn');
    expect(result.envelopeFrom).toBe('admin@couple.io.vn');
    expect(result.from).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <admin@couple\.io\.vn>$/);
    expect(result.from).not.toContain('💕');
    expect(result.replyTo).toBe('<support@couple.io.vn>');
  });

  it('keeps plain ASCII display names quoted and omits Reply-To when From matches SMTP user', () => {
    const result = buildMimeSenderHeaders('Check IN Love <admin@couple.io.vn>', 'admin@couple.io.vn');
    expect(result.envelopeFrom).toBe('admin@couple.io.vn');
    expect(result.from).toBe('"Check IN Love" <admin@couple.io.vn>');
    expect(result.replyTo).toBeNull();
  });

  it('falls back to configured From address when SMTP user is not an email address', () => {
    const result = buildMimeSenderHeaders('Check IN Love <support@couple.io.vn>', 'smtp-api-key-user');
    expect(result.envelopeFrom).toBe('support@couple.io.vn');
    expect(result.from).toBe('"Check IN Love" <support@couple.io.vn>');
    expect(result.replyTo).toBeNull();
  });
});
