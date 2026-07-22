import type { ReactNode } from 'react';
import type { ChatRole } from '@ta3mini/shared';
import { cn } from '../lib/cn';

interface ChatBubbleProps {
  role: ChatRole;
  children: ReactNode;
}

export function ChatBubble({ role, children }: ChatBubbleProps) {
  const isUser = role === 'USER';
  return (
    <div className={cn('flex animate-rise', isUser ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[82%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm',
          isUser
            ? 'rounded-br-md bg-accent text-on-accent'
            : 'rounded-bl-md border border-border bg-surface text-ink',
        )}
      >
        {children}
      </div>
    </div>
  );
}

// The animated "assistant is thinking" indicator shown while the model responds.
export function TypingBubble() {
  return (
    <div className="flex justify-start">
      <div className="flex items-center gap-1 rounded-2xl rounded-bl-md border border-border bg-surface px-4 py-3">
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className="h-2 w-2 animate-skeleton rounded-full bg-faint"
            style={{ animationDelay: `${index * 0.16}s` }}
          />
        ))}
      </div>
    </div>
  );
}
