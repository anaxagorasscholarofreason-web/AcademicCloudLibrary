import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { supabase } from '../lib/supabase'

export function AuthScreen({ mode }: { mode: 'login' | 'signup' | 'forgot' }) {
  const { user, configured } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState('')
  if (user) return <Navigate to="/" replace />
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setBusy(true)
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') ?? '').trim()
    const password = String(form.get('password') ?? '')
    let result
    if (mode === 'forgot') result = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/reset` })
    else if (mode === 'signup') {
      if (password.length < 8) { setError('Use a password with at least 8 characters.'); setBusy(false); return }
      if (password !== form.get('confirm')) { setError('Those passwords do not match.'); setBusy(false); return }
      result = await supabase.auth.signUp({ email, password, options: { data: { full_name: String(form.get('name') ?? '').trim() } } })
      if (!result.error && result.data.user && !result.data.session) { setMessage('Check your email to verify your account, then sign in.'); setBusy(false); return }
    } else result = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (result.error) setError(result.error.message)
    else if (mode === 'forgot') setMessage('If an account exists for that email, a recovery link is on its way.')
    else navigate('/')
  }
  async function google() {
    setBusy(true); setError('')
    const { error: oauthError } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/auth/callback`, scopes: 'openid email profile', queryParams: { access_type: 'online' } } })
    if (oauthError) { setError(oauthError.message); setBusy(false) }
  }
  const title = mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : 'Welcome back'
  return <main className="auth-page"><section className="auth-card"><Link className="brand auth-brand" to="/"><span className="brand-mark">A</span><span>Study Library</span></Link><h1>{title}</h1><p className="auth-subtitle">{mode === 'forgot' ? 'We’ll email you a secure recovery link.' : 'Your study space, ready when you are.'}</p>
    {!configured && <p className="auth-alert">Add your Supabase project URL and publishable key to <code>.env</code>, then restart the dev server.</p>}
    {mode !== 'forgot' && <button className="google-button" disabled={!configured || busy} onClick={() => void google()}>Continue with Google</button>}
    {mode !== 'forgot' && <div className="auth-divider"><span>or continue with email</span></div>}
    <form onSubmit={(event) => void submit(event)}>{mode === 'signup' && <label>Full name<input name="name" autoComplete="name" required placeholder="Your name"/></label>}<label>Email<input name="email" type="email" autoComplete="email" required placeholder="you@example.com"/></label>{mode !== 'forgot' && <><label>Password<span className="password-control"><input name="password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={8}/><button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button></span></label>{mode === 'signup' && <label>Confirm password<input name="confirm" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={8}/></label>}</>}{error && <p className="auth-error" role="alert">{error}</p>}{message && <p className="auth-message" role="status">{message}</p>}<button className="auth-submit" disabled={!configured || busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'forgot' ? 'Send recovery link' : 'Sign in'}</button></form>
    {mode === 'login' && <Link className="auth-minor" to="/auth/forgot">Forgot password?</Link>}{mode === 'login' ? <p className="auth-foot">New here? <Link to="/auth/signup">Create an account</Link></p> : mode === 'signup' ? <p className="auth-foot">Already registered? <Link to="/auth/login">Sign in</Link></p> : <p className="auth-foot"><Link to="/auth/login">Back to sign in</Link></p>}</section></main>
}

export function ProfileSetup() {
  const { user, refreshProfile } = useAuth(); const navigate = useNavigate()
  const [name, setName] = useState(String(user?.user_metadata.full_name ?? user?.user_metadata.name ?? '')); const [avatar, setAvatar] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  async function save(event: FormEvent) {
    event.preventDefault(); if (!user || !name.trim()) return
    setBusy(true); setError('')
    let avatarUrl: string | null = null
    if (avatar) {
      const response = await fetch(avatar); const blob = await response.blob(); const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg'
      const { data, error: uploadError } = await supabase.storage.from('avatars').upload(`${user.id}/avatar.${ext}`, blob, { upsert: true, contentType: blob.type })
      if (uploadError) { setError(`Avatar upload failed: ${uploadError.message}`); setBusy(false); return }
      avatarUrl = supabase.storage.from('avatars').getPublicUrl(data.path).data.publicUrl
    }
    try {
      const { error: saveError } = await supabase.from('profiles').upsert({ id: user.id, email: user.email, full_name: name.trim(), avatar_url: avatarUrl, auth_provider: user.app_metadata.provider ?? 'email', profile_completed: true, updated_at: new Date().toISOString() }, { onConflict: 'id' })
      if (saveError) { setError(`Could not save your profile: ${saveError.message}`); return }
      await refreshProfile()
      navigate('/', { replace: true })
    } catch (saveError) {
      setError(`Could not save your profile: ${saveError instanceof Error ? saveError.message : 'Unexpected error. Please try again.'}`)
    } finally { setBusy(false) }
  }
  return <main className="auth-page"><section className="auth-card profile-card"><div className="profile-photo">{avatar ? <img src={avatar} alt="Avatar preview"/> : <span>{name.trim().slice(0,1).toUpperCase() || 'A'}</span>}</div><label className="avatar-picker">Change profile picture<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (file.size > 5*1024*1024) { setError('Choose an image smaller than 5 MB.'); return } setAvatar(URL.createObjectURL(file)); setError('') }}/></label><h1>Set up your profile</h1><p className="auth-subtitle">A couple of details to personalize your study space.</p><form onSubmit={(event) => void save(event)}><label>Your name<input required autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="Full name"/></label>{error && <p className="auth-error">{error}</p>}<button className="auth-submit" disabled={busy}>{busy ? 'Saving…' : 'Confirm'}</button></form></section></main>
}

export function RecoveryScreen() {
  const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [done, setDone] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const data = new FormData(event.currentTarget); if (password.length < 8 || password !== data.get('confirm')) { setError('Use at least 8 characters and make sure both passwords match.'); return } const { error: updateError } = await supabase.auth.updateUser({ password }); if (updateError) setError(updateError.message); else { setDone(true); setTimeout(() => void supabase.auth.signOut(), 1500) } }
  return <main className="auth-page"><section className="auth-card"><h1>Choose a new password</h1>{done ? <p className="auth-message">Password updated. You can now sign in.</p> : <form onSubmit={(event) => void submit(event)}><label>New password<input required minLength={8} type="password" value={password} onChange={(event) => setPassword(event.target.value)}/></label><label>Confirm password<input required name="confirm" type="password"/></label>{error && <p className="auth-error">{error}</p>}<button className="auth-submit">Update password</button></form>}</section></main>
}
