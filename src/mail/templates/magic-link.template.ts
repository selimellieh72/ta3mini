import { EmailContent } from './email-content';

// Sign-in link (US-01). The raw token lives only in this link (rules/10 #4).
export function magicLinkEmail(linkUrl: string): EmailContent {
  return {
    subject: 'Your Ta3mini sign-in link',
    text: [
      'Welcome to Ta3mini.',
      '',
      'Tap the link below to sign in. It expires in 15 minutes and works once:',
      linkUrl,
      '',
      "If you didn't request this, you can safely ignore this email.",
    ].join('\n'),
    html: `<div style="font-family: system-ui, sans-serif; line-height: 1.5;">
  <h2>Welcome to Ta3mini</h2>
  <p>Tap the button below to sign in. This link expires in 15 minutes and works once.</p>
  <p><a href="${linkUrl}" style="display:inline-block;padding:12px 20px;background:#0f766e;color:#fff;border-radius:8px;text-decoration:none;">Sign in</a></p>
  <p style="color:#666;font-size:13px;">If you didn't request this, you can safely ignore this email.</p>
</div>`,
  };
}
