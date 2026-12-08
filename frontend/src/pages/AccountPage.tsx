import { useState } from 'react'
import type { FormEvent } from 'react'
import { Notice } from '../components/Notice'
import { go } from '../hooks/useRoute'
import { api } from '../services/api'
import { setDisplayName } from '../services/storage'
import type { AuthUser } from '../types'

interface AccountPageProps {
  user: AuthUser | null
  onUserChange: (user: AuthUser | null) => void
}

export function AccountPage({ user, onUserChange }: AccountPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [displayNameInput, setDisplayNameInput] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      const nextUser =
        mode === 'register'
          ? await api.authRegister(username.trim(), password, displayNameInput.trim() || undefined)
          : await api.authLogin(username.trim(), password)

      if (nextUser.display_name) {
        setDisplayName(nextUser.display_name)
      }
      onUserChange(nextUser)
      setPassword('')
      setNotice(
        mode === 'register'
          ? `Account created! You are signed in as ${nextUser.username}.`
          : `Welcome back, ${nextUser.display_name || nextUser.username}.`,
      )
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function handleLogout() {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await api.authLogout()
      onUserChange(null)
      setNotice('You have signed out. Your browser is now in a fresh private space.')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h1>{user ? 'Your account' : mode === 'login' ? 'Sign in' : 'Create an account'}</h1>
      <p className="lead">
        Amulya keeps each person's trusted contact, safety plan, and test events completely separate.
      </p>

      {notice && <Notice kind="success">{notice}</Notice>}
      {error && <Notice kind="error">{error}</Notice>}

      {user ? (
        <div className="card">
          <h3>Signed in</h3>
          <dl className="details">
            <dt>Username</dt>
            <dd>{user.username}</dd>
            {user.display_name && (
              <>
                <dt>Display name</dt>
                <dd>{user.display_name}</dd>
              </>
            )}
            <dt>Member since</dt>
            <dd>{new Date(user.created_at).toLocaleDateString()}</dd>
          </dl>
          <p className="small muted">
            Your trusted contact and safety plan are saved to this account. Your personal reminder video always stays
            private on this device's browser only.
          </p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => go('home')}>
              Go to Home
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleLogout} disabled={busy}>
              Sign out
            </button>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="row" style={{ marginTop: 0, marginBottom: '16px' }}>
            <button
              type="button"
              className={mode === 'login' ? 'btn btn-primary' : 'btn btn-ghost'}
              onClick={() => {
                setMode('login')
                setError(null)
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              className={mode === 'register' ? 'btn btn-primary' : 'btn btn-ghost'}
              onClick={() => {
                setMode('register')
                setError(null)
              }}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <label className="field">
              <span>Username</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. asha_care or you@example.com"
                autoComplete="username"
                minLength={3}
                maxLength={40}
                required
              />
            </label>

            {mode === 'register' && (
              <label className="field">
                <span>Your first name or nickname (optional)</span>
                <input
                  value={displayNameInput}
                  onChange={(e) => setDisplayNameInput(e.target.value)}
                  placeholder="Used if you send an alert to your trusted contact"
                  maxLength={40}
                />
              </label>
            )}

            <label className="field">
              <span>Password</span>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter your password'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                minLength={mode === 'register' ? 6 : 1}
                maxLength={128}
                required
              />
            </label>

            <label className="check" style={{ marginTop: '6px' }}>
              <input
                type="checkbox"
                checked={showPassword}
                onChange={(e) => setShowPassword(e.target.checked)}
              />
              <span className="small">Show password</span>
            </label>

            <div className="row">
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => go('home')}>
                Continue without an account
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="notice notice-info">
        <p style={{ margin: 0 }}>
          <strong>No barrier in an emergency:</strong> Every visitor gets their own private browser space automatically
          even without signing in, and emergency support (112 / 14416) is always one tap away.
        </p>
      </div>
    </section>
  )
}
