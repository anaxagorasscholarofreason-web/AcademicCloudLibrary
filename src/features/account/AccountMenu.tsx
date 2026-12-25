import { LanguageMenu } from './LanguageMenu'
import { tr } from '../../i18n'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'

export function AccountMenu({ placement, enabled = true }: { placement: 'up' | 'down'; enabled?: boolean }) {
  const { user, profile } = useAuth()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const location = useLocation()
  const name = profile?.full_name?.trim() || tr("Account")
  const initials = name.split(/\s+/).slice(0, 2).map(s => s[0]?.toUpperCase()).join('')
  useEffect(() => { setOpen(false) }, [location, enabled])
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!(e.target as Element).closest('[data-language-menu-panel]') && !root.current?.contains(e.target as Node)) { setOpen(false) } }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])
  const avatar = profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : initials
  return <div className={'account-menu-root ' + placement} ref={root}>
    <button ref={trigger} type="button" className={placement === 'up' ? 'profile profile-link' : 'avatar avatar-small profile-avatar-link'} aria-label={tr("Account menu")} aria-expanded={open} aria-controls={open ? 'account-popover-' + placement : undefined} onClick={() => { setOpen(!open) }}>
      {placement === 'up' ? <><span className="avatar">{avatar}</span><span className="account-name"><b>{name}</b></span><span className="profile-more">···</span></> : avatar}
    </button>
    {open && enabled && <div id={'account-popover-' + placement} className="account-popover">
      <div className="account-email">{user?.email}</div>
      <Link onClick={() => { setOpen(false) }} to="/profile">{tr("Profile")}</Link>
      <LanguageMenu/>
      <Link onClick={() => { setOpen(false) }} to="/settings">{tr("Settings")}</Link><Link onClick={() => { setOpen(false) }} to="/help">{tr("Help")}</Link>
      <button type="button" disabled>{tr("Download mobile app")} <small>{tr("Soon")}</small></button>
    </div>}
  </div>
}
