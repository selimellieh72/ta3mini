import { EmailContent } from './email-content';

// Daily nudge (US-14). The link is an AUTO_LOGIN deep link (24h TTL) that lands
// the user on chat, already signed in. Sent by the reminder cron in Phase 7.
export function reminderEmail(linkUrl: string): EmailContent {
  return {
    subject: 'How did your meals go today?',
    text: [
      "Quick nudge from Ta3mini — haven't seen you log anything yet today.",
      '',
      'Tap here to open your chat and log a meal (no password needed):',
      linkUrl,
    ].join('\n'),
    html: `<div style="font-family: system-ui, sans-serif; line-height: 1.5;">
  <h2>How did your meals go today?</h2>
  <p>Quick nudge — we haven't seen you log anything yet today.</p>
  <p><a href="${linkUrl}" style="display:inline-block;padding:12px 20px;background:#0f766e;color:#fff;border-radius:8px;text-decoration:none;">Log a meal</a></p>
</div>`,
  };
}
