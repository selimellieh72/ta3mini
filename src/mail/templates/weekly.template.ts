import { EmailContent, escapeHtml } from './email-content';

// Weekly recap (US-15): days-logged count + one positive highlight, plus a
// stable unsubscribe link. Sent by the weekly cron in Phase 7.
export interface WeeklySummary {
  daysLogged: number;
  highlight: string;
}

export function weeklyEmail(summary: WeeklySummary, unsubscribeUrl: string): EmailContent {
  const { daysLogged, highlight } = summary;
  const daysLabel = daysLogged === 1 ? '1 day' : `${daysLogged} days`;
  return {
    subject: 'Your Ta3mini week in review',
    text: [
      `You logged meals on ${daysLabel} this week.`,
      '',
      highlight,
      '',
      `Unsubscribe from weekly recaps: ${unsubscribeUrl}`,
    ].join('\n'),
    html: `<div style="font-family: system-ui, sans-serif; line-height: 1.5;">
  <h2>Your week in review</h2>
  <p>You logged meals on <strong>${escapeHtml(daysLabel)}</strong> this week.</p>
  <p>${escapeHtml(highlight)}</p>
  <p style="color:#666;font-size:13px;"><a href="${unsubscribeUrl}" style="color:#666;">Unsubscribe from weekly recaps</a></p>
</div>`,
  };
}
