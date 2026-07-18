import { CustomDecorator, SetMetadata } from '@nestjs/common';

// Marks a route as not requiring the (global, Phase-1) JWT guard. Allowed on
// auth/*, /health, /docs, /notifications/unsubscribe only (rules/20).
export const IS_PUBLIC_KEY = 'isPublic';

export const Public = (): CustomDecorator<string> => SetMetadata(IS_PUBLIC_KEY, true);
