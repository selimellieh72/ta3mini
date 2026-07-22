import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsService } from './notifications.service';
import { RemindersCron } from './reminders.cron';
import { WeeklyCron } from './weekly.cron';

// Prefs, unsubscribe, and the reminder + weekly crons (rules/00, US-14/15).
// Imports the mail seam (MailService) and auth (MagicLinkService, to mint
// AUTO_LOGIN deep links) — both allowed edges; auth never imports back. The
// @Cron triggers are driven by ScheduleModule.forRoot() in AppModule.
@Module({
  imports: [MailModule, AuthModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationsRepository, RemindersCron, WeeklyCron],
})
export class NotificationsModule {}
