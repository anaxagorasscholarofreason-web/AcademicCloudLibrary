import i18n, { changeLanguage } from '../../i18n'
import type { Language } from '../../i18n'
import { tr } from '../../i18n'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'

export function AccountMenu({ placement, enabled = true }: { placement: 'up' | 'down'; enabled?: boolean }) {
  const { user, profile } = useAuth()
  const [open, setOpen] = useState(false)
  const [languages, setLanguages] = useState(false)
  const language = i18n.language
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const location = useLocation()
  const name = profile?.full_name?.trim() || tr("Account")
  const initials = name.split(/\s+/).slice(0, 2).map(s => s[0]?.toUpperCase()).join('')
  useEffect(() => { setOpen(false); setLanguages(false) }, [location, enabled])
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) { setOpen(false); setLanguages(false) } }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setLanguages(false); trigger.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])
  const avatar = profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : initials
  return <div className={'account-menu-root ' + placement} ref={root}>
    <button ref={trigger} type="button" className={placement === 'up' ? 'profile profile-link' : 'avatar avatar-small profile-avatar-link'} aria-label={tr("Account menu")} aria-expanded={open} aria-controls={open ? 'account-popover-' + placement : undefined} onClick={() => { setOpen(!open); setLanguages(false) }}>
      {placement === 'up' ? <><span className="avatar">{avatar}</span><span className="account-name"><b>{name}</b></span><span className="profile-more">···</span></> : avatar}
    </button>
    {open && enabled && <div id={'account-popover-' + placement} className="account-popover">
      <div className="account-email">{user?.email}</div>
      <Link onClick={() => { setOpen(false); setLanguages(false) }} to="/profile">{tr("Profile")}</Link>
      <button type="button" aria-expanded={languages} onClick={() => setLanguages(!languages)}>{tr("Language")} <span>›</span></button>
      {languages && <div className="language-options">{([['ar', 'العربية'], ['fr', 'Français'], ['en', 'English']] as [Language, string][]).map(([code, label]) => <button type="button" key={code} onClick={() => { changeLanguage(code); setLanguages(false) }}>{label} {language === code && '✓'}</button>)}</div>}
      <Link onClick={() => { setOpen(false); setLanguages(false) }} to="/settings">{tr("Settings")}</Link><Link onClick={() => { setOpen(false); setLanguages(false) }} to="/help">{tr("Help")}</Link>
      <button type="button" disabled>{tr("Download mobile app")} <small>{tr("Soon")}</small></button>
    </div>}
  </div>
}

export function SettingsPage() {
  const { user, profile } = useAuth()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function reset() {
    if (!user?.email) return
    setBusy(true); setMessage('')
    const { error } = await supabase.auth.resetPasswordForEmail(user.email, { redirectTo: location.origin + '/auth/reset' })
    setMessage(error?.message || tr("Password reset email sent. Check your inbox."))
    setBusy(false)
  }
  return <section className="account-settings"><h1>{tr("Settings")}</h1><h2>{tr("Account")}</h2>
    <p>{tr("Sign-in method ·")} {profile?.auth_provider || user?.app_metadata.provider}</p>
    <p>{tr("Email ·")} {user?.email}</p>
    <button className="quiet-button" disabled={busy} onClick={() => void reset()}>{tr("Reset password")}</button>
    <button className="quiet-button" onClick={() => void supabase.auth.signOut()}>{tr("Sign out")}</button>
    {message && <p role="status">{tr(message)}</p>}
  </section>
}
