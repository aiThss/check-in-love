import { describe, expect, it } from 'vitest';
import { buildMimeSenderHeaders, buildOtpEmailContent } from './email';

describe('email OTP formatting and sender headers', () => {
  it('RFC 2047-encodes non-ASCII display names while preserving configured SMTP_FROM address for sender avatar', () => {
    const result = buildMimeSenderHeaders('Check IN Love 💕 <support@couple.io.vn>', 'admin@couple.io.vn');
    expect(result.envelopeFrom).toBe('admin@couple.io.vn');
    expect(result.from).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <support@couple\.io\.vn>$/);
    expect(result.from).not.toContain('💕');
    expect(result.replyTo).toBeNull();
  });

  it('keeps plain ASCII display names quoted', () => {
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

  it('renders dark-navy Check IN Love OTP template with logo, single-line OTP code, and code-first subject', () => {
    const { subject, html } = buildOtpEmailContent('535339', 'login');
    expect(subject).toBe('535339 – Mã đăng nhập Check IN Love');
    expect(html).toContain('https://couple.io.vn/icons/icon-192.png');
    expect(html).toContain('white-space:nowrap');
    expect(html).toContain('535339');
    expect(html).toContain('Made by');
    expect(html).toContain('aiThs');
  });
});
