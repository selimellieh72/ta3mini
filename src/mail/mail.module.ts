import { Module } from '@nestjs/common';
import { MailService } from './mail.service';

// ★ SEAM 2. Exports MailService; only auth and notifications may import this
// module (ESLint-enforced, rules/00).
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
