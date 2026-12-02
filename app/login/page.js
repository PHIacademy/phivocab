'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '../../lib/supabaseBrowser';
import { sanitizeNextPath } from '../../lib/drillConstants';

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState('email'); // 'email' | 'code'
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [bannerError, setBannerError] = useState(false);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('error') === 'link_expired') {
      setBannerError(true);
    }
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  function getPostLoginDest(role) {
    const rawNext = new URLSearchParams(window.location.search).get('next');
    const safeNext = sanitizeNextPath(rawNext, '');
    if (role === 'teacher') {
      return safeNext && safeNext.startsWith('/dashboard') ? safeNext : '/dashboard';
    }
    if (safeNext && !safeNext.startsWith('/dashboard')) return safeNext;
    return '/drill';
  }

  async function requestCode(targetEmail) {
    setError('');
    setSending(true);
    const supabase = supabaseBrowser();
    const rawNext = new URLSearchParams(window.location.search).get('next');
    const safeNext = sanitizeNextPath(rawNext, '');
    const callbackUrl = safeNext
      ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`
      : `${window.location.origin}/auth/callback`;

    const { error: otpErr } = await supabase.auth.signInWithOtp({
      email: targetEmail.trim(),
      options: {
        emailRedirectTo: callbackUrl,
        shouldCreateUser: false,
      },
    });
    setSending(false);

    if (otpErr) {
      const msg = (otpErr.message || '').toLowerCase();
      if (msg.includes('rate') || msg.includes('limit') || msg.includes('seconds')) {
        setError('Too many attempts — wait a minute and try again.');
      } else if (msg.includes('signup')) {
        setError("That email hasn't been registered by your teacher yet.");
      } else {
        setError(otpErr.message);
      }
      return false;
    }

    setBannerError(false);
    setCode('');
    setResendIn(60);
    setStep('code');
    return true;
  }

  async function handleEmailSubmit(e) {
    e.preventDefault();
    await requestCode(email);
  }

  async function handleCodeSubmit(e) {
    e.preventDefault();
    const cleaned = code.replace(/\s+/g, '');
    if (!/^\d{6,10}$/.test(cleaned)) {
      setError("That code didn't work. Check it or send a new one.");
      return;
    }
    setError('');
    setVerifying(true);
    const supabase = supabaseBrowser();
    const { data, error: verifyErr } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: cleaned,
      type: 'email',
    });

    if (verifyErr || !data?.user) {
      setVerifying(false);
      const msg = (verifyErr?.message || '').toLowerCase();
      if (msg.includes('rate') || msg.includes('limit')) {
        setError('Too many attempts — wait a minute and try again.');
      } else {
        setError("That code didn't work. Check it or send a new one.");
      }
      return;
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .single();

    setVerifying(false);
    router.push(getPostLoginDest(profile?.role));
    router.refresh();
  }

  return (
    <main style={{ maxWidth: 400, margin: '64px auto', padding: '0 16px' }}>
      {step === 'email' ? (
        <>
          <div style={{ width: 32, height: 4, background: 'var(--accent)', marginBottom: 12 }} />
          <h1 style={{ fontSize: 24, fontWeight: 500, margin: 0 }}>PhiVocab</h1>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '4px 0 18px', lineHeight: 1.5 }}>
            Sign in with the email your teacher registered.
          </p>

          {bannerError && (
            <div className="pv-banner" style={{ marginBottom: 12 }}>
              That sign-in link didn't work. It may have expired or been opened in a different browser. Request a new code below.
            </div>
          )}

          <div className="pv-card">
            <form onSubmit={handleEmailSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label style={{ display: 'block' }}>
                <span className="pv-lbl">Email</span>
                <input
                  type="email"
                  required
                  placeholder="name@school.edu.hk"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pv-inp"
                  style={{ width: '100%' }}
                />
              </label>
              <button
                type="submit"
                disabled={sending}
                className="pv-btn pv-btn-primary"
                style={{ width: '100%', opacity: sending ? 0.6 : 1 }}
              >
                {sending ? 'Sending…' : 'Send code'}
              </button>
              {error && <p style={{ color: 'var(--bad)', fontSize: 13, margin: 0 }}>{error}</p>}
            </form>
          </div>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => { setStep('email'); setError(''); }}
            style={{
              background: 'none', border: 'none', padding: 0, color: 'var(--accent)',
              fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 4, marginBottom: 16,
            }}
          >
            <i className="ti ti-arrow-left" aria-hidden="true" />
            Use a different email
          </button>

          <h1 style={{ fontSize: 22, fontWeight: 500, margin: 0 }}>Check your email</h1>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '4px 0 18px', lineHeight: 1.5 }}>
            We sent a sign-in code to <strong>{email}</strong>.
          </p>

          <div className="pv-card">
            <form onSubmit={handleCodeSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label style={{ display: 'block' }}>
                <span className="pv-lbl">Sign-in code</span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={10}
                  required
                  placeholder="000000"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className={`pv-inp${error ? ' pv-inp-err' : ''}`}
                  style={{
                    width: '100%',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 20,
                    letterSpacing: '0.2em',
                  }}
                />
              </label>
              {error && <div style={{ color: 'var(--bad)', fontSize: 12.5 }}>{error}</div>}
              <button
                type="submit"
                disabled={verifying}
                className="pv-btn pv-btn-primary"
                style={{ width: '100%', marginTop: 2, opacity: verifying ? 0.6 : 1 }}
              >
                {verifying ? 'Signing in…' : 'Sign in'}
              </button>
              <div style={{ textAlign: 'center', marginTop: 4, fontSize: 12.5, color: 'var(--muted)' }}>
                {resendIn > 0 ? (
                  <span>Resend code in {resendIn}s</span>
                ) : (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => requestCode(email)}
                    style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent)', fontSize: 12.5 }}
                  >
                    Resend code
                  </button>
                )}
              </div>
            </form>
          </div>
        </>
      )}
    </main>
  );
}
