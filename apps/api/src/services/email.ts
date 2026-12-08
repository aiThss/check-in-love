import type { AppConfig } from '../config/env';
import { logger } from '../utils/logger';

export type OtpEmailPurpose = 'auth' | 'reset' | 'login';

function encodeBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function extractEmailAddress(fromHeader: string): string {
  const match = fromHeader.match(/<([^>]+)>/);
  return (match?.[1] ?? fromHeader).trim();
}

function encodeRfc2047(value: string): string {
  return `=?UTF-8?B?${encodeBase64Utf8(value)}?=`;
}

function wrapBase64(b64: string, width = 76): string {
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += width) {
    lines.push(b64.slice(i, i + width));
  }
  return lines.join('\r\n');
}

export function buildMimeSenderHeaders(
  fromHeader: string,
  smtpUser: string,
): { envelopeFrom: string; from: string; replyTo: string | null } {
  const configuredAddr = extractEmailAddress(fromHeader || smtpUser);
  const smtpUserAddr = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(smtpUser.trim()) ? smtpUser.trim() : '';
  const envelopeFrom = smtpUserAddr || configuredAddr;
  const headerFromAddr = configuredAddr || envelopeFrom;

  const angleIdx = fromHeader.indexOf('<');
  const rawDisplay = (angleIdx >= 0 ? fromHeader.slice(0, angleIdx) : '')
    .trim()
    .replace(/^"+|"+$/g, '');
  const formattedDisplay = rawDisplay
    ? /[^\x20-\x7E]/.test(rawDisplay)
      ? encodeRfc2047(rawDisplay)
      : `"${rawDisplay.replace(/["\\]/g, '\\$&')}"`
    : '';

  const from = formattedDisplay ? `${formattedDisplay} <${headerFromAddr}>` : `<${headerFromAddr}>`;
  return { envelopeFrom, from, replyTo: null };
}

export function buildOtpEmailContent(
  code: string,
  purpose: OtpEmailPurpose,
): { subject: string; html: string } {
  const isLogin = purpose === 'login';
  const isPasswordReset = purpose === 'reset';

  const headerLabel = isPasswordReset
    ? 'Mã đặt lại mật khẩu'
    : isLogin
      ? 'Mã xác thực đăng nhập'
      : 'Mã xác thực đăng ký tài khoản';
  const actionCopy = isPasswordReset
    ? 'đặt lại mật khẩu'
    : isLogin
      ? 'đăng nhập vào tài khoản'
      : 'hoàn tất đăng ký tài khoản';
  const subject = isPasswordReset
    ? `${code} – Mã đặt lại mật khẩu Check IN Love`
    : isLogin
      ? `${code} – Mã đăng nhập Check IN Love`
      : `${code} – Mã xác thực đăng ký Check IN Love`;

  const html = `
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
</head>
<body style="margin:0;padding:0;background:#0f0f10;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#0f0f10;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:480px;background:#1a1a2e;background-image:linear-gradient(145deg,#1a1a2e,#16213e);border-radius:24px;overflow:hidden;border:1px solid rgba(255,107,157,0.2);">
          <!-- Header -->
          <tr>
            <td style="padding:36px 28px 24px;text-align:center;background:linear-gradient(135deg,rgba(255,107,157,0.16),rgba(255,168,107,0.08));">
              <img src="https://couple.io.vn/icons/icon-192.png" alt="Check IN Love" width="56" height="56" style="display:block;margin:0 auto 12px;width:56px;height:56px;border-radius:14px;border:0;outline:none;text-decoration:none;" />
              <h1 style="margin:0;font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.4px;">Check IN Love</h1>
              <p style="margin:6px 0 0;font-size:13px;color:rgba(255,255,255,0.55);">${headerLabel}</p>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:28px 28px 12px;">
              <p style="margin:0 0 8px;font-size:15px;font-weight:600;color:rgba(255,255,255,0.88);line-height:1.6;">
                Xin chào!
              </p>
              <p style="margin:0 0 24px;font-size:15px;color:rgba(255,255,255,0.78);line-height:1.6;">
                Đây là mã xác thực <strong style="color:#ff6b9d;">6 chữ số</strong> để ${actionCopy} Check IN Love <span style="white-space:nowrap;">của&nbsp;bạn:</span>
              </p>

              <!-- OTP Code Box -->
              <div style="text-align:center;margin:0 0 24px;">
                <div style="display:inline-block;background:rgba(255,107,157,0.08);border:2px solid rgba(255,107,157,0.32);border-radius:18px;padding:18px 24px;">
                  <span style="display:inline-block;font-size:34px;font-weight:800;letter-spacing:10px;padding-left:10px;color:#ff6b9d;font-family:'Courier New',Courier,monospace;white-space:nowrap;line-height:1.1;">${code}</span>
                </div>
              </div>

              <div style="background:rgba(255,255,255,0.04);border-radius:12px;padding:16px 18px;margin-bottom:20px;">
                <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="font-size:13px;color:rgba(255,255,255,0.58);line-height:1.6;">
                  <tr>
                    <td width="24" valign="top" style="padding:0 8px 4px 0;">⏰</td>
                    <td valign="top" style="padding:0 0 4px;">Mã có hiệu lực trong <strong style="color:rgba(255,255,255,0.86);">5 phút</strong></td>
                  </tr>
                  <tr>
                    <td width="24" valign="top" style="padding:0 8px 4px 0;">🔒</td>
                    <td valign="top" style="padding:0 0 4px;">Không chia sẻ mã này với bất kỳ ai</td>
                  </tr>
                  <tr>
                    <td width="24" valign="top" style="padding:0 8px 0 0;">❌</td>
                    <td valign="top">Nếu bạn không yêu cầu, hãy bỏ qua email này</td>
                  </tr>
                </table>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:4px 28px 30px;text-align:center;">
              <p style="margin:0;font-size:12px;color:rgba(255,255,255,0.45);line-height:1.65;">
                &copy; 2026 &bull; Made by <strong style="color:rgba(255,255,255,0.72);">aiThs</strong><br/>
                Contact for work<br/>
                <a href="mailto:danhthai4560@gmail.com" style="color:rgba(255,255,255,0.62);text-decoration:none;">danhthai4560@gmail.com</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();

  return { subject, html };
}

class SmtpLineReader {
  private buffer = '';
  private readonly decoder = new TextDecoder();

  constructor(private readonly reader: ReadableStreamDefaultReader<Uint8Array>) {}

  async readLine(): Promise<string> {
    while (true) {
      const idx = this.buffer.indexOf('\n');
      if (idx >= 0) {
        const line = this.buffer.slice(0, idx).replace(/\r$/, '');
        this.buffer = this.buffer.slice(idx + 1);
        return line;
      }
      const { value, done } = await this.reader.read();
      if (done) {
        if (this.buffer.length > 0) {
          const rest = this.buffer;
          this.buffer = '';
          return rest;
        }
        throw new Error('SMTP connection closed unexpectedly');
      }
      this.buffer += this.decoder.decode(value, { stream: true });
    }
  }

  async readResponse(): Promise<{ code: number; lines: string[] }> {
    const lines: string[] = [];
    while (true) {
      const line = await this.readLine();
      lines.push(line);
      if (line.length >= 4 && line[3] === ' ') {
        const code = Number.parseInt(line.slice(0, 3), 10);
        return { code, lines };
      }
      if (line.length === 3 && /^\d{3}$/.test(line)) {
        return { code: Number.parseInt(line, 10), lines };
      }
    }
  }

  async release(): Promise<void> {
    try {
      this.reader.releaseLock();
    } catch {
      // ignore
    }
  }
}

async function sendSmtpViaWorkersSocket(params: {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  to: string;
  subject: string;
  html: string;
}): Promise<void> {
  const { connect } = await import('cloudflare:sockets');
  const encoder = new TextEncoder();

  let socket = connect(
    { hostname: params.host, port: params.port },
    { secureTransport: params.secure ? 'on' : 'starttls', allowHalfOpen: false },
  );

  let writer = socket.writable.getWriter();
  let reader = new SmtpLineReader(socket.readable.getReader());

  const writeCmd = async (cmd: string): Promise<{ code: number; lines: string[] }> => {
    await writer.write(encoder.encode(`${cmd}\r\n`));
    return reader.readResponse();
  };

  const assertCode = (resp: { code: number; lines: string[] }, expectedPrefix: number, step: string) => {
    if (Math.floor(resp.code / 100) !== expectedPrefix && resp.code !== expectedPrefix) {
      throw new Error(`SMTP ${step} failed (${resp.code}): ${resp.lines.join(' | ')}`);
    }
  };

  try {
    const greeting = await reader.readResponse();
    assertCode(greeting, 2, 'greeting');

    const ehlo = await writeCmd('EHLO couple.io.vn');
    assertCode(ehlo, 2, 'EHLO');

    if (!params.secure && params.port === 587) {
      const startTlsResp = await writeCmd('STARTTLS');
      assertCode(startTlsResp, 2, 'STARTTLS');

      writer.releaseLock();
      await reader.release();

      socket = socket.startTls();
      writer = socket.writable.getWriter();
      reader = new SmtpLineReader(socket.readable.getReader());

      const ehloTls = await writeCmd('EHLO couple.io.vn');
      assertCode(ehloTls, 2, 'EHLO after STARTTLS');
    }

    const authLogin = await writeCmd('AUTH LOGIN');
    assertCode(authLogin, 334, 'AUTH LOGIN');

    const authUser = await writeCmd(encodeBase64Utf8(params.user));
    assertCode(authUser, 334, 'AUTH username');

    const authPass = await writeCmd(encodeBase64Utf8(params.pass));
    assertCode(authPass, 235, 'AUTH password');

    const sender = buildMimeSenderHeaders(params.from || params.user, params.user);
    const mailFrom = await writeCmd(`MAIL FROM:<${sender.envelopeFrom}>`);
    assertCode(mailFrom, 2, 'MAIL FROM');

    const rcptTo = await writeCmd(`RCPT TO:<${params.to}>`);
    assertCode(rcptTo, 2, 'RCPT TO');

    const dataCmd = await writeCmd('DATA');
    assertCode(dataCmd, 354, 'DATA');

    const encodedSubject = encodeRfc2047(params.subject);
    const encodedBody = wrapBase64(encodeBase64Utf8(params.html));
    const domain = sender.envelopeFrom.split('@')[1] || 'couple.io.vn';

    const messageHeaders = [
      `From: ${sender.from}`,
      ...(sender.replyTo ? [`Reply-To: ${sender.replyTo}`] : []),
      `To: <${params.to}>`,
      `Subject: ${encodedSubject}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${crypto.randomUUID()}@${domain}>`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
    ];
    const message = [...messageHeaders, '', encodedBody, '.'].join('\r\n');

    await writer.write(encoder.encode(`${message}\r\n`));
    const dataDone = await reader.readResponse();
    assertCode(dataDone, 2, 'DATA end');
    logger.info('SMTP OTP email accepted by relay', {
      host: params.host,
      envelopeFrom: sender.envelopeFrom,
      smtpCode: dataDone.code,
      smtpReply: dataDone.lines[0],
    });

    await writeCmd('QUIT').catch(() => null);
  } finally {
    try {
      writer.releaseLock();
    } catch {
      // ignore
    }
    await reader.release();
    try {
      await socket.close();
    } catch {
      // ignore
    }
  }
}

export async function sendOtpEmail(
  config: AppConfig,
  email: string,
  code: string,
  purpose: OtpEmailPurpose = 'auth',
): Promise<boolean> {
  if (config.MOCK_EMAIL) {
    logger.info('MOCK_EMAIL OTP dispatched', { email, purpose });
    return true;
  }

  if (!config.SMTP_HOST || !config.SMTP_USER || !config.SMTP_PASS) {
    logger.warn('SMTP is not configured; cannot send OTP email', { email, purpose });
    return false;
  }

  const { subject, html } = buildOtpEmailContent(code, purpose);

  try {
    await Promise.race([
      sendSmtpViaWorkersSocket({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_SECURE,
        user: config.SMTP_USER,
        pass: config.SMTP_PASS,
        from: config.SMTP_FROM || config.SMTP_USER,
        to: email,
        subject,
        html,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('SMTP timeout after 12000ms')), 12_000),
      ),
    ]);
    return true;
  } catch (err) {
    logger.error('Failed to send OTP email via Workers SMTP socket', err, { email, purpose });
    return false;
  }
}
