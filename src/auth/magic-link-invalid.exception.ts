import { UnauthorizedException } from '@nestjs/common';

// 401 for a missing, expired, used, or invalidated link. Same shape for all
// four so we never leak which (rules/20). The all-exceptions filter forwards
// bodies that already carry an `error` key verbatim.
export class MagicLinkInvalidException extends UnauthorizedException {
  constructor() {
    super({ error: 'link_invalid' });
  }
}
