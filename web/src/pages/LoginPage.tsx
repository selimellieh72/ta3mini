import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useMe, useRequestMagicLink } from '../api/hooks';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Splash } from '../components/StateViews';

const RESEND_COOLDOWN_SECONDS = 30;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const [params] = useSearchParams();
  const me = useMe();
  const requestLink = useRequestMagicLink();

  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = window.setInterval(() => setCooldown((value) => Math.max(value - 1, 0)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  if (me.isPending) {
    return <Splash />;
  }
  if (me.isSuccess) {
    const target = params.get('landing') === 'chat' ? '/chat' : '/';
    return <Navigate to={target} replace />;
  }

  const emailValid = EMAIL_PATTERN.test(email.trim());

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!emailValid || requestLink.isPending) {
      return;
    }
    const address = email.trim();
    requestLink.mutate(address, {
      onSuccess: () => {
        setSentTo(address);
        setCooldown(RESEND_COOLDOWN_SECONDS);
      },
    });
  };

  const resend = () => {
    if (sentTo === null || cooldown > 0 || requestLink.isPending) {
      return;
    }
    requestLink.mutate(sentTo, { onSuccess: () => setCooldown(RESEND_COOLDOWN_SECONDS) });
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-10">
      <div className="mb-8 text-center">
        <span className="text-5xl" aria-hidden="true">
          🥙
        </span>
        <h1 className="mt-3 text-3xl font-bold text-ink">Ta3mini</h1>
        <p className="mt-1 text-muted">Guilt-free calorie tracking, one chat at a time.</p>
      </div>

      <Card className="p-6">
        {sentTo === null ? (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <div>
              <label htmlFor="email" className="mb-1 block text-sm font-medium text-ink">
                Your email
              </label>
              <input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-ink outline-none placeholder:text-faint focus:border-accent"
              />
            </div>
            <Button type="submit" disabled={!emailValid || requestLink.isPending}>
              {requestLink.isPending ? 'Sending…' : 'Send me a sign-in link'}
            </Button>
            <p className="text-center text-xs text-muted">
              No passwords. We&rsquo;ll email you a magic link.
            </p>
          </form>
        ) : (
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="text-4xl" aria-hidden="true">
              📬
            </span>
            <div>
              <p className="font-semibold text-ink">Check your email</p>
              <p className="mt-1 text-sm text-muted">
                We sent a sign-in link to <span className="font-medium text-ink">{sentTo}</span>.
                Open it on this device to continue.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={resend} disabled={cooldown > 0}>
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend link'}
            </Button>
            <button
              type="button"
              onClick={() => {
                setSentTo(null);
                setCooldown(0);
              }}
              className="text-xs font-medium text-accent hover:underline"
            >
              Use a different email
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}
