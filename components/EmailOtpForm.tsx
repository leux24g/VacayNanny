'use client'

import {clientFetch} from '@/lib/client-request'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { redirect, useRouter } from 'next/navigation'
import Link from 'next/link'
import { seedNannyDraft } from '@/lib/use-nanny-draft'
const subscribeReady = () => () => {}
export default function EmailOtpForm({
  purpose,
  next = '/account',
  initialMessage = '',
  initialRole = 'parent',
  initialEmail = '',
  initialFullName = '',
  applicationSignup = false,
  onVerified,
}: {
  purpose: 'login' | 'signup' | 'reset'
  next?: string
  initialMessage?: string
  initialRole?: 'parent' | 'nanny'
  initialEmail?: string
  initialFullName?: string
  applicationSignup?: boolean
  onVerified?: () => void
}) {
  const signup = purpose === 'signup',
    reset = purpose === 'reset',
    router = useRouter()
  const ready = useSyncExternalStore(subscribeReady, () => true, () => false)
  const [email, setEmail] = useState(initialEmail),
    [fullName, setFullName] = useState(initialFullName),
    [password, setPassword] = useState(''),
    [showPassword, setShowPassword] = useState(false),
    [destination,setDestination]=useState(next),
    [role, setRole] = useState(initialRole),
    [challenge, setChallenge] = useState(''),
    [code, setCode] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(initialMessage),
    [wait, setWait] = useState(0)
  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])
  if (signup && role === 'nanny' && !applicationSignup) redirect('/become-a-nanny')
  async function requestCode() {
    setBusy(true)
    setError('')
    try {
      const res = await clientFetch('/api/auth/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose, email, fullName, role, password }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Could not send your code.')
        return
      }
      setChallenge(data.challengeId)
      setCode('')
      setWait(data.resendAfter)
    } catch {
      setError('Could not connect. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  async function verify() {
    setBusy(true)
    setError('')
    try {
      const res = await clientFetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose,
          challengeId: challenge,
          code,
          next:purpose==='login'?destination:next,
          password: signup || reset ? password : undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Could not verify your code.')
        return
      }
      router.push(data.next)
      onVerified?.()
      router.refresh()
    } catch {
      setError('Could not connect. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="auth-card"
      autoComplete="on"
      onSubmit={(e) => {
        e.preventDefault()
        void (challenge ? verify() : requestCode())
      }}
    >
      <div className="login-heading">
        <div className="eyebrow">Your account</div>
        <h1>
          {challenge ? (
            <>
              Check your <em>email</em>
            </>
          ) : signup ? (
            <>
              Create your <em>account</em>
            </>
          ) : reset ? (
            <>
              Reset your <em>password</em>
            </>
          ) : (
            <>
              Sign <em>in</em>
            </>
          )}
        </h1>
        <p>
          {challenge
            ? `${!signup&&!reset?'Your password was accepted. Complete the additional email verification. ':''}Enter the six-digit code sent to ${email}. It expires in 10 minutes.`
            : signup
              ? 'Choose your password, then verify your email to create your account.'
              : reset
                ? 'Choose a new password and verify it with the code sent to your email.'
                : 'Enter your email and password to sign in securely.'}
        </p>
      </div>
      {!challenge ? (
        <>
          {purpose==='login'&&<fieldset className="signup-roles" disabled={!ready||busy}>
            <legend>After sign-in</legend>
            <div className="signup-role-row">
              {[{value:'/account',label:'My dashboard',hint:'Your account and activity'},{value:'/become-a-nanny',label:'Nanny Application',hint:'Resume your form or view your status'}].map(option=><label className="signup-role" key={option.value}>
                <input type="radio" name="destination" checked={option.value==='/become-a-nanny'?destination==='/become-a-nanny':destination!=='/become-a-nanny'} onChange={()=>setDestination(option.value)}/><span>{option.label}</span><small>{option.hint}</small>
              </label>)}
            </div>
          </fieldset>}
          {signup && !applicationSignup && (
            <fieldset className="signup-roles" disabled={!ready}>
              <legend>I am a</legend>
              <div className="signup-role-row">
                {[
                  { value: 'parent', label: 'Parent', hint: 'Booking childcare' },
                  { value: 'nanny', label: 'Nanny', hint: 'Applying to join' },
                ].map(r => <label className="signup-role" key={r.value}>
                  <input type="radio" name="role" checked={role === r.value} onChange={() => {
                    if (r.value === 'nanny') {
                      seedNannyDraft(fullName, email)
                      setRole('nanny')
                    } else setRole('parent')
                  }} />
                  <span>{r.label}</span><small>{r.hint}</small>
                </label>)}
              </div>
            </fieldset>
          )}
          {applicationSignup && <p className="signup-details">Your application already includes <strong>{fullName}</strong> and <strong>{email}</strong>. Choose a password and verify this email to open your nanny account.</p>}
          {signup && !applicationSignup && (
            <div className="field">
              <label htmlFor="auth-name">Full name</label>
              <input
                id="auth-name"
                disabled={!ready}
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                maxLength={120}
                required
              />
            </div>
          )}
          {!applicationSignup && <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              disabled={!ready}
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={200}
              required
            />
          </div>}
          <div className="field">
            <div className="login-label-row">
              <label htmlFor="auth-password">
                {signup || reset ? 'New password' : 'Password'}
              </label>
              {!signup && !reset && <Link href="/forgot-password">Forgot password?</Link>}
            </div>
            <div className="login-password">
              <input
                id="auth-password"
                disabled={!ready}
                type={showPassword ? 'text' : 'password'}
                autoComplete={signup || reset ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={signup || reset ? 12 : 1}
                maxLength={256}
                required
              />
              <button
                type="button"
                className="login-reveal"
                disabled={!ready}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {(signup || reset) && (
              <p className="field-hint">Use at least 12 characters.</p>
            )}
          </div>

        </>
      ) : (
        <div className="field">
          <label htmlFor="auth-code">Email verification code</label>
          <input
            className="otp-code"
            id="auth-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            aria-describedby="otp-hint"
            required
            autoFocus
          />
          <p className="field-hint" id="otp-hint">
            Use the latest code. Keep your sign-in code private.
          </p>
        </div>
      )}
      {error && (
        <p className="field-error-msg" role="alert">
          {error}{error.includes('already has an account')&&<> <Link href={applicationSignup?'/login?next=/become-a-nanny':'/login'}>Sign in instead</Link></>}
        </p>
      )}
      <button
        className="btn-submit"
        disabled={!ready || busy || Boolean(challenge && code.length !== 6)}
      >
        {busy
          ? 'Please wait…'
          : challenge
            ? 'Verify and continue'
            : signup
              ? 'Create account'
              : reset
                ? 'Send reset code'
                : 'Sign in'}
      </button>
      <noscript>Enable JavaScript to sign in securely.</noscript>
      {challenge && (
        <div className="otp-actions">
          <button
            type="button"
            className="btn-ghost"
            disabled={busy || wait > 0}
            onClick={() => requestCode()}
          >
            {wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
          </button>
          <button
            type="button"
            className="btn-ghost"
            disabled={busy}
            onClick={() => {
              setChallenge('')
              setError('')
            }}
          >
            {applicationSignup ? 'Back to account setup' : 'Change email'}
          </button>
        </div>
      )}
      <p className="auth-switch">
        {signup || reset ? 'Already have an account?' : 'New here?'}{' '}
        <Link href={signup || reset ? applicationSignup?'/login?next=/become-a-nanny':'/login' : '/signup'}>
          {signup || reset ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </form>
  )
}
