import { BrandMark } from '../components/BrandMark'
import { tr } from '../i18n'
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
      if (password.length < 8) { setError(tr("Use a password with at least 8 characters.")); setBusy(false); return }
      if (password !== form.get('confirm')) { setError(tr("Those passwords do not match.")); setBusy(false); return }
      result = await supabase.auth.signUp({ email, password, options: { data: { full_name: String(form.get('name') ?? '').trim() } } })
      if (!result.error && result.data.user && !result.data.session) { setMessage(tr("Check your email to verify your account, then sign in.")); setBusy(false); return }
    } else result = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (result.error) setError(result.error.message)
    else if (mode === 'forgot') setMessage(tr("If an account exists for that email, a recovery link is on its way."))
    else navigate('/')
  }
  async function google() {
    setBusy(true); setError('')
    const { error: oauthError } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/auth/callback`, scopes: 'openid email profile', queryParams: { access_type: 'online' } } })
    if (oauthError) { setError(oauthError.message); setBusy(false) }
  }
  const title = mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : 'Welcome back'
  return <main className="auth-page"><section className="auth-card"><Link className="brand auth-brand" to="/"><BrandMark/><span>{tr("Study Library")}</span></Link><h1>{tr(title)}</h1><p className="auth-subtitle">{mode === 'forgot' ? tr("We’ll email you a secure recovery link.") : tr("Your study space, ready when you are.")}</p>
    {!configured && <p className="auth-alert">{tr("Add your Supabase project URL and publishable key to {{file}}, then restart the dev server.", { file: ".env" })}</p>}
    {mode !== 'forgot' && <button className="google-button" disabled={!configured || busy} onClick={() => void google()}>{tr("Continue with Google")}</button>}
    {mode !== 'forgot' && <div className="auth-divider"><span>{tr("or continue with email")}</span></div>}
    <form onSubmit={(event) => void submit(event)}>{mode === 'signup' && <label>{tr("Full name")}<input name="name" autoComplete="name" required placeholder={tr("Your name")}/></label>}<label>{tr("Email")}<input name="email" type="email" autoComplete="email" required placeholder="you@example.com"/></label>{mode !== 'forgot' && <><label>{tr("Password")}<span className="password-control"><input name="password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={8}/><button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? tr("Hide") : tr("Show")}</button></span></label>{mode === 'signup' && <label>{tr("Confirm password")}<input name="confirm" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={8}/></label>}</>}{error && <p className="auth-error" role="alert">{tr(error)}</p>}{message && <p className="auth-message" role="status">{tr(message)}</p>}<button className="auth-submit" disabled={!configured || busy}>{busy ? tr("Please wait…") : mode === 'signup' ? tr("Create account") : mode === 'forgot' ? tr("Send recovery link") : tr("Sign in")}</button></form>
    {mode === 'login' && <Link className="auth-minor" to="/auth/forgot">{tr("Forgot password?")}</Link>}{mode === 'login' ? <p className="auth-foot">{tr("New here?")} <Link to="/auth/signup">{tr("Create an account")}</Link></p> : mode === 'signup' ? <p className="auth-foot">{tr("Already registered?")} <Link to="/auth/login">{tr("Sign in")}</Link></p> : <p className="auth-foot"><Link to="/auth/login">{tr("Back to sign in")}</Link></p>}</section></main>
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
  return <main className="auth-page"><section className="auth-card profile-card"><div className="profile-photo">{avatar ? <img src={avatar} alt={tr("Avatar preview")}/> : <span>{name.trim().slice(0,1).toUpperCase() || 'A'}</span>}</div><label className="avatar-picker">{tr("Change profile picture")}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (file.size > 5*1024*1024) { setError(tr("Choose an image smaller than 5 MB.")); return } setAvatar(URL.createObjectURL(file)); setError('') }}/></label><h1>{tr("Set up your profile")}</h1><p className="auth-subtitle">{tr("A couple of details to personalize your study space.")}</p><form onSubmit={(event) => void save(event)}><label>{tr("Your name")}<input required autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder={tr("Full name")}/></label>{error && <p className="auth-error">{tr(error)}</p>}<button className="auth-submit" disabled={busy}>{busy ? tr("Saving…") : tr("Confirm")}</button></form></section></main>
}

export function RecoveryScreen() {
  const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [done, setDone] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const data = new FormData(event.currentTarget); if (password.length < 8 || password !== data.get('confirm')) { setError(tr("Use at least 8 characters and make sure both passwords match.")); return } const { error: updateError } = await supabase.auth.updateUser({ password }); if (updateError) setError(updateError.message); else { setDone(true); setTimeout(() => void supabase.auth.signOut(), 1500) } }
  return <main className="auth-page"><section className="auth-card"><h1>{tr("Choose a new password")}</h1>{done ? <p className="auth-message">{tr("Password updated. You can now sign in.")}</p> : <form onSubmit={(event) => void submit(event)}><label>{tr("New password")}<input required minLength={8} type="password" value={password} onChange={(event) => setPassword(event.target.value)}/></label><label>{tr("Confirm password")}<input required name="confirm" type="password"/></label>{error && <p className="auth-error">{tr(error)}</p>}<button className="auth-submit">{tr("Update password")}</button></form>}</section></main>
}
