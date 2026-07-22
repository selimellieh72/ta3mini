import { useState, type KeyboardEvent } from 'react';

interface ChatComposerProps {
  onSend: (text: string) => void;
  disabled: boolean;
}

const MAX_LENGTH = 500;

export function ChatComposer({ onSend, disabled }: ChatComposerProps) {
  const [text, setText] = useState('');

  const submit = () => {
    const trimmed = text.trim();
    if (trimmed === '' || disabled) {
      return;
    }
    onSend(trimmed);
    setText('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex items-end gap-2 border-t border-border bg-surface/95 p-3 backdrop-blur"
    >
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value.slice(0, MAX_LENGTH))}
        onKeyDown={onKeyDown}
        rows={1}
        placeholder="What did you eat? 🥙"
        aria-label="Message"
        className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-border bg-bg px-4 py-2.5 text-sm text-ink outline-none placeholder:text-faint focus:border-accent"
      />
      <button
        type="submit"
        disabled={disabled || text.trim() === ''}
        aria-label="Send message"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition-colors hover:bg-accent-strong disabled:opacity-50"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
          <path
            d="M4 12l16-8-6 16-3-6-7-2z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </form>
  );
}
