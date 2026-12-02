'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabaseBrowser } from '../../lib/supabaseBrowser';
import { safeNext } from '../../lib/mastery';

const CALLBACK_ERRORS = {
  link_failed: 'That sign-in link did not work (it may have expired, been used already, or been opened in a different browser). Request a new code below.',
  missing_code: 'That sign-in link was incomplete. Request a new code below.',
};

const inputStyle = {
  padding: '10px 12px', borderRadius: 8, border: '1px solid var(--line)',
  background: 'var(--surface)', color: 'var(--ink)', fontSize: 16, // 16px stops iOS zoom-on-focus
};
const primaryStyle = {
  padding: '10px 14px', borderRadius: 9, border: '1px solid var(--accent)',
  background: 'var(--accent)', color: '#fff', fontWeight: 600, fontSize: 14,
};
const linkStyle = { background: 'none', border: 'none', color: 'var(--accent)', fontSize: 13, padding: 0, textAlign: 'left' };

export default function LoginPage() {
  return (
    <Suspense fallback={<main style={{ padding: 32, color: 'var(--muted)' }}>Loading…</main>}>
      <LoginForm />
    </Suspense>
  );
}

function friendlyError(message) {
  const m = (message || '').toLowerCase();
  if (m.includes('signup') || m.includes('not allowed')) return "That email hasn't been registered by your teacher yet.";
  if (m.includes('rate limit') || m.includes('too many') || m.includes('after')) {
    return 'Too many attempts — please wait a minute and try again.';
  }
  return message || 'Something went wrong. Please try again.';
}

function LoginForm() {
  const params = useSearchParams();
  const next = safeNext(params.get('next'), '/drill');
  const [email, setEmail] = useState('');
  const [step, setStep] = useState('email'); // 'email' | 'code'
  const [code, setCode] = useState('');
  const [error, setError] = useState(CALLBACK_ERRORS[params.get('error')] || '');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  async function sendCode(e) {
    if (e) e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    const cleanEmail = email.trim().toLowerCase();
    const supabase = supabaseBrowser();
    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        // The email contains BOTH a one-time code and a link (fallback).
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        shouldCreateUser: false, // provisioned accounts only — no open self-signup
      },
    });
    setBusy(false);
    if (error) {
      setError(friendlyError(error.message));
      return;
    }
    setEmail(cleanEmail);
    setStep('code');
    setCode('');
    setResendIn(60);
  }

  async function verify(e) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    const supabase = supabaseBrowser();
    const { data, error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: 'email' });
    if (error || !data?.user) {
      setBusy(false);
      setError('That code is incorrect or has expired. Check the latest email, or request a new code.');
      return;
    }
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', data.user.id).maybeSingle();
    const dest = profile?.role === 'teacher' ? (next.startsWith('/dashboard') ? next : '/dashboard') : next;
    // Full navigation so the server and middleware see the new session cookie.
    window.location.assign(dest);
  }

  return (
    <main style={{ maxWidth: 400, margin: '80px auto', padding: '0 16px' }}>
      <h1 style={{ fontSize: 24, marginBottom: 8 }}>Vocab Drill</h1>

      {step === 'email' ? (
        <>
          <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 24 }}>
            Sign in with the email your teacher registered for you. We'll email you a sign-in code.
          </p>
          <form onSubmit={sendCode} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }} htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={inputStyle}
            />
            <button type="submit" disabled={busy} style={primaryStyle}>
              {busy ? 'Sending…' : 'Email me a code'}
            </button>
            <p role="alert" style={{ color: 'var(--bad)', fontSize: 13, minHeight: 18, margin: 0 }}>{error}</p>
          </form>
        </>
      ) : (
        <>
          <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 24 }}>
            We sent a sign-in code to <strong>{email}</strong>. Type it below — you can do this in any browser.
          </p>
          <form onSubmit={verify} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }} htmlFor="code">Sign-in code</label>
            <input
              id="code"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,10}"
              maxLength={10}
              placeholder="Enter code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              style={{ ...inputStyle, letterSpacing: '0.3em', textAlign: 'center' }}
            />
            <button type="submit" disabled={busy || code.length < 6} style={primaryStyle}>
              {busy ? 'Checking…' : 'Sign in'}
            </button>
            <p role="alert" style={{ color: 'var(--bad)', fontSize: 13, minHeight: 18, margin: 0 }}>{error}</p>
            <button type="button" style={linkStyle} disabled={busy || resendIn > 0} onClick={sendCode}>
              {resendIn > 0 ? `Send a new code (${resendIn}s)` : 'Send a new code'}
            </button>
            <button type="button" style={linkStyle} onClick={() => { setStep('email'); setError(''); }}>
              Use a different email
            </button>
          </form>
        </>
      )}
    </main>
  );
}
