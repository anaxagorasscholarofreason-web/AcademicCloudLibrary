import { ArrowLeft, Lock, Settings, User } from 'lucide-react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'
import { tr } from '../../i18n'
import { BrandMark } from '../../components/BrandMark'
import { LanguageMenu } from '../account/LanguageMenu'
import { ProfileSettings } from './ProfileSettings'

function GeneralSettings() {
  const { user, profile } = useAuth()
  const [error, setError] = useState('')
  const providers = new Set(user?.identities?.map(identity => identity.provider) || [])
  if (profile?.auth_provider) providers.add(profile.auth_provider)
  const method = providers.has('google') && providers.has('email') ? tr('Google and email and password') : providers.has('google') ? tr('Google') : tr('Email and password')
  async function signOut() {
    const { error: failure } = await supabase.auth.signOut()
    if (failure) setError(failure.message)
  }
  return <section className="settings-general"><h1>{tr('General')}</h1>
    <div className="settings-field"><span>{tr('Email')}</span><b>{user?.email || '—'}</b></div>
    <div className="settings-field"><span>{tr('Login method')}</span><b>{method}</b></div>
    <div className="settings-field"><span>{tr('Language')}</span><LanguageMenu/></div>
    <div className="settings-actions">
      <button type="button" className="danger-button" onClick={() => void signOut()}>{tr('Sign out')}</button>
      <button type="button" className="danger-button" disabled title={tr('Account deletion is unavailable')}>{tr('Delete account')}</button>
      <p>{tr('Account deletion is unavailable')}</p>
    </div>
    {error && <p role="alert">{error}</p>}
  </section>
}

export function SettingsShell() {
  return <div className="settings-shell">
    <aside className="settings-sidebar">
      <Link to="/library" className="settings-back"><ArrowLeft className="directional-icon" size={19}/><span>{tr('Back to library')}</span></Link>
      <div className="settings-brand"><BrandMark/><span>{tr('Settings')}</span></div>
      <nav aria-label={tr('Settings')}>
        <NavItem path="general" icon={<Settings size={20}/>} label={tr('General')}/>
        <NavItem path="profile" icon={<User size={20}/>} label={tr('Profile')}/>
        <NavItem path="security" icon={<Lock size={20}/>} label={tr('Security')}/>
      </nav>
    </aside>
    <main className="settings-content"><Routes>
      <Route path="/settings" element={<Navigate to="/settings/general" replace/>}/>
      <Route path="/settings/general" element={<GeneralSettings/>}/>
      <Route path="/settings/profile" element={<ProfileSettings/>}/>
      <Route path="/settings/security" element={<section><h1>{tr('Security')}</h1><p>{tr('Password settings are unavailable')}</p></section>}/>
      <Route path="*" element={<Navigate to="/settings/general" replace/>}/>
    </Routes></main>
  </div>
}

import { NavLink } from 'react-router-dom'
function NavItem({ path, icon, label }: { path: string; icon: React.ReactNode; label: string }) {
  return <NavLink to={'/settings/' + path}>{icon}<span>{label}</span></NavLink>
}
