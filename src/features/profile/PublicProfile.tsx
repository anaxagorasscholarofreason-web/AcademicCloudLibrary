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
  const { user, profile, refreshProfile } = useAuth()
  const [remote, setRemote] = useState<PublicProfile | null>(null)
  const [modules, setModules] = useState<{ id: string; name: string }[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<PublicProfile | null>(null)
  const [files, setFiles] = useState<Partial<Record<'avatar' | 'banner', File>>>({})
  const [previews, setPreviews] = useState<Partial<Record<'avatar' | 'banner', string>>>({})
  const [busy, setBusy] = useState(false)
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
  function edit() {
    if (!profile) return
    setDraft({ ...profile, socials: { ...profile.socials } }); setFiles({}); setPreviews({}); setError(''); setEditing(true)
  }
  useEffect(() => () => { Object.values(previews).forEach(url => URL.revokeObjectURL(url)) }, [previews])
  function selectFile(kind: 'avatar' | 'banner', file?: File) {
    if (!file) return
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5242880) { setError(tr("Choose a PNG, JPG or WebP smaller than 5 MB.")); return }
    setError('')
    setFiles(old => ({ ...old, [kind]: file }))
    setPreviews(old => ({ ...old, [kind]: URL.createObjectURL(file) }))
  }
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!draft || !user) return
    if (networks.some(n => /[\/\s:]/.test((draft.socials[n] || '').trim()))) { setError(tr("Enter social handles only, without URLs or spaces.")); return }
    if (!/^[a-z0-9_]{3,20}$/.test(draft.username || '')) { setError(tr("Use 3–20 lowercase letters, numbers or underscores.")); return }
    setBusy(true); setError('')
    try {
      const urls = { avatar_url: draft.avatar_url, banner_url: draft.banner_url }
      for (const kind of ['avatar','banner'] as const) {
        const file = files[kind]
        if (!file) continue
        const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
        const { data, error: uploadError } = await supabase.storage.from('avatars').upload(user.id + '/' + kind + '-' + crypto.randomUUID() + '.' + ext, file)
        if (uploadError) throw uploadError
        urls[kind === 'avatar' ? 'avatar_url' : 'banner_url'] = supabase.storage.from('avatars').getPublicUrl(data.path).data.publicUrl
      }
      const socials = Object.fromEntries(networks.map(n => [n, (draft.socials[n] || '').trim().replace(/^@/, '')]).filter(([,v]) => v))
      const { error: failure } = await supabase.from('profiles').update({ ...urls, username: draft.username, full_name: draft.full_name.trim(), bio: draft.bio?.trim() || '', socials }).eq('id', user.id)
      if (failure) throw failure
      await refreshProfile(); setEditing(false)
    } catch (cause) {
      const err = cause as { code?: string; message?: string }
      setError(err.code === '23505' ? 'Username taken. Choose another username.' : err.message || 'Could not save profile.')
    } finally { setBusy(false) }
  }
  if (loading) return <p>{tr("Loading profile…")}</p>
  if (!current) return <p>{error || tr("Profile not found.")}</p>
  const display = editing && draft ? draft : current
  return <section className="public-profile">
    <div className="public-banner" style={(previews.banner || display.banner_url) ? { backgroundImage: 'url("' + (previews.banner || display.banner_url) + '")' } : undefined}>
      {owner && !editing && <button className="quiet-button" onClick={edit}>{tr("Edit profile")}</button>}
    </div>
    <div className="public-body">
      <div className="public-avatar">{previews.avatar || display.avatar_url ? <img src={previews.avatar || display.avatar_url || ''} alt=""/> : display.full_name.slice(0,1).toUpperCase()}</div>
      {editing && draft ? <form className="public-edit" onSubmit={e => void save(e)}>
        {(['banner','avatar'] as const).map(kind => <label key={kind}>{tr("Change {{kind}}", { kind: tr(kind) })}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => selectFile(kind, e.target.files?.[0])}/></label>)}
        <label>{tr("Display name")}<input required maxLength={120} value={draft.full_name} onChange={e => setDraft({ ...draft, full_name: e.target.value })}/></label>
        <label>{tr("Username")}<input required pattern="[a-z0-9_]{3,20}" value={draft.username || ''} onChange={e => setDraft({ ...draft, username: e.target.value })}/></label>
        <label>{tr("Bio")}<textarea maxLength={300} value={draft.bio || ''} onChange={e => setDraft({ ...draft, bio: e.target.value })}/></label>
        {networks.map(n => <label key={n}>{n}<input value={draft.socials[n] || ''} onChange={e => setDraft({ ...draft, socials: { ...draft.socials, [n]: e.target.value } })}/></label>)}
        <div><button className="primary-button" disabled={busy}>{tr("Save")}</button> <button type="button" className="quiet-button" disabled={busy} onClick={() => { setEditing(false); setError('') }}>{tr("Cancel")}</button></div>
      </form> : <>
        <h1>{display.full_name}</h1><p className="public-handle">{display.username ? '@' + display.username : tr("Choose a username to publish your profile.")}</p>
        <p>{display.bio}</p>
        <div className="social-chips">{networks.filter(n => display.socials?.[n]).map(n => n === 'Discord'
          ? <button key={n} onClick={() => void navigator.clipboard.writeText(display.socials[n] || '').catch(() => setError(tr("Could not copy handle.")))}><SocialIcon name={n}/> {display.socials[n]}</button>
          : <a key={n} href={sites[n] + encodeURIComponent(display.socials[n] || '')} target="_blank" rel="noreferrer"><SocialIcon name={n}/> {display.socials[n]}</a>)}</div>
      </>}
      {error && <p role="alert">{error}</p>}
      <h2>{tr("Library")}</h2><div className="module-grid">{modules.map(m => owner
        ? <Link className="folder-preview-card" key={m.id} title={m.name} aria-label={m.name} to={'/module/' + m.id}><FolderPreview name={m.name} detail={tr("documents", { count: counts[m.id] || 0 })}/></Link>
        : <div className="folder-preview-card" key={m.id} title={m.name} aria-label={m.name}><FolderPreview name={m.name}/></div>)}</div>
    </div>
  </section>
}

