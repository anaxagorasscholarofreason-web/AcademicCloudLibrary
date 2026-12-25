import { FolderPreview } from '../folders/FolderPreview'
import { tr } from '../../i18n'
import { Camera, Send, Globe, MessageCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'

type Social = 'Instagram' | 'Telegram' | 'Facebook' | 'Discord'
type PublicProfile = { id: string; username: string | null; full_name: string; bio: string | null; avatar_url: string | null; banner_url: string | null; socials: Partial<Record<Social, string>> }
const networks: Social[] = ['Instagram', 'Telegram', 'Facebook', 'Discord']
const icons = { Instagram: Camera, Telegram: Send, Facebook: Globe, Discord: MessageCircle }
function SocialIcon({ name }: { name: Social }) { const Icon = icons[name]; return <Icon size={15} aria-hidden="true"/> }
const sites = { Instagram: 'https://instagram.com/', Telegram: 'https://t.me/', Facebook: 'https://facebook.com/', Discord: '' }

export function OwnProfile() {
  const { profile } = useAuth()
  return profile?.username ? <Navigate to={'/u/' + profile.username} replace/> : <PublicProfilePage own/>
}

export function PublicProfilePage({ own = false }: { own?: boolean }) {
  const { username } = useParams()
  const { user, profile } = useAuth()
  const [remote, setRemote] = useState<PublicProfile | null>(null)
  const [modules, setModules] = useState<{ id: string; name: string }[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const owner = own || Boolean(profile?.username && profile.username === username)
  const current = owner ? profile : remote
  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true); setError('')
      if (owner && user) {
        const [sessions, docs] = await Promise.all([
          supabase.from('timetable_sessions').select('module_id,module').eq('user_id', user.id),
          supabase.from('documents').select('module_id').eq('user_id', user.id).eq('status', 'ready')
        ])
        if (!active) return
        if (sessions.error || docs.error) setError(sessions.error?.message || docs.error?.message || '')
        const distinct = new Map((sessions.data || []).map(s => [s.module_id as string, s.module as string]))
        setModules([...distinct].map(([id, name]) => ({ id, name })))
        const totals: Record<string, number> = {}
        for (const d of docs.data || []) totals[d.module_id] = (totals[d.module_id] || 0) + 1
        setCounts(totals)
      } else if (username) {
        const { data, error: failure } = await supabase.rpc('get_public_profile', { username })
        if (!active) return
        const row = Array.isArray(data) ? data[0] : data
        if (failure) setError(failure.message)
        setRemote(row || null); setModules(row?.modules || [])
      }
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [owner, user, username])
  if (loading) return <p>{tr("Loading profile…")}</p>
  if (!current) return <p>{error || tr("Profile not found.")}</p>
  const display = current
  return <section className="public-profile">
    <div className="public-banner" style={display.banner_url ? { backgroundImage: 'url("' + display.banner_url + '")' } : undefined}>
      {owner && <Link className="quiet-button" to="/settings/profile">{tr("Edit profile")}</Link>}
    </div>
    <div className="public-body">
      <div className="public-avatar">{display.avatar_url ? <img src={display.avatar_url} alt=""/> : display.full_name.slice(0,1).toUpperCase()}</div>
      <>
        <h1>{display.full_name}</h1><p className="public-handle">{display.username ? '@' + display.username : tr("Choose a username to publish your profile.")}</p>
        <p>{display.bio}</p>
        <div className="social-chips">{networks.filter(n => display.socials?.[n]).map(n => n === 'Discord'
          ? <button key={n} onClick={() => void navigator.clipboard.writeText(display.socials[n] || '').catch(() => setError(tr("Could not copy handle.")))}><SocialIcon name={n}/> {display.socials[n]}</button>
          : <a key={n} href={sites[n] + encodeURIComponent(display.socials[n] || '')} target="_blank" rel="noreferrer"><SocialIcon name={n}/> {display.socials[n]}</a>)}</div>
      </>
      {error && <p role="alert">{error}</p>}
      <h2>{tr("Library")}</h2><div className="module-grid">{modules.map(m => owner
        ? <Link className="folder-preview-card" key={m.id} title={m.name} aria-label={m.name} to={'/module/' + m.id}><FolderPreview name={m.name} detail={tr("documents", { count: counts[m.id] || 0 })}/></Link>
        : <div className="folder-preview-card" key={m.id} title={m.name} aria-label={m.name}><FolderPreview name={m.name}/></div>)}</div>
    </div>
  </section>
}
