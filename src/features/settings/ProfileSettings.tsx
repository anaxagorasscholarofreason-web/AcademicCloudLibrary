import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'
import { tr } from '../../i18n'

const networks = ['Instagram', 'Telegram', 'Facebook', 'Discord'] as const
type Network = typeof networks[number]
type Asset = 'avatar' | 'banner'

export function ProfileSettings() {
  const { user, profile, refreshProfile } = useAuth()
  const [name, setName] = useState(profile?.full_name || '')
  const [username, setUsername] = useState(profile?.username || '')
  const [bio, setBio] = useState(profile?.bio || '')
  const [socials, setSocials] = useState<Partial<Record<Network, string>>>(profile?.socials || {})
  const [files, setFiles] = useState<Partial<Record<Asset, File>>>({})
  const [previews, setPreviews] = useState<Partial<Record<Asset, string>>>({})
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => () => { Object.values(previews).forEach(url => URL.revokeObjectURL(url)) }, [previews])
  function pick(kind: Asset, file?: File) {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5242880) {
      setError(tr('Choose a PNG, JPG or WebP smaller than 5 MB.')); return
    }
    setError(''); setMessage('')
    setFiles(old => ({ ...old, [kind]: file }))
    setPreviews(old => ({ ...old, [kind]: URL.createObjectURL(file) }))
  }
  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!user || !profile) return
    setError(''); setMessage('')
    if (!/^[a-z0-9_]{3,20}$/.test(username)) { setError(tr('Use 3–20 lowercase letters, numbers or underscores.')); return }
    if (networks.some(n => /[\s/:]/.test((socials[n] || '').trim()))) { setError(tr('Enter social handles only, without URLs or spaces.')); return }
    setBusy(true)
    try {
      const urls = { avatar_url: profile.avatar_url, banner_url: profile.banner_url }
      for (const kind of ['avatar', 'banner'] as const) {
        const file = files[kind]
        if (!file) continue
        const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
        const { data, error: uploadError } = await supabase.storage.from('avatars').upload(user.id + '/' + kind + '-' + crypto.randomUUID() + '.' + ext, file)
        if (uploadError) throw uploadError
        urls[kind === 'avatar' ? 'avatar_url' : 'banner_url'] = supabase.storage.from('avatars').getPublicUrl(data.path).data.publicUrl
      }
      const handles = Object.fromEntries(networks.map(n => [n, (socials[n] || '').trim().replace(/^@/, '')]).filter(([,v]) => v))
      const { error: failure } = await supabase.from('profiles').update({ ...urls, full_name: name.trim(), username, bio: bio.trim(), socials: handles }).eq('id', user.id)
      if (failure) throw failure
      await refreshProfile()
      setFiles({}); setPreviews({}); setMessage(tr('Profile saved.'))
    } catch (cause) {
      const failure = cause as { code?: string; message?: string }
      setError(failure.code === '23505' ? tr('Username taken. Choose another username.') : failure.message || tr('Could not save profile.'))
    } finally { setBusy(false) }
  }
  return <section className="settings-editor"><h1>{tr('Profile')}</h1>
    <form onSubmit={e => void save(e)}>
      <div className="settings-banner" style={previews.banner || profile?.banner_url ? { backgroundImage: 'url("' + (previews.banner || profile?.banner_url) + '")' } : undefined}>
        <label className="image-edit" title={tr('Change banner')}>✎<input type="file" aria-label={tr('Change banner')} accept="image/png,image/jpeg,image/webp" onChange={e => pick('banner', e.target.files?.[0])}/></label>
      </div>
      <div className="settings-avatar">
        {previews.avatar || profile?.avatar_url ? <img src={previews.avatar || profile?.avatar_url || ''} alt=""/> : name.slice(0,1).toUpperCase()}
        <label className="image-edit" title={tr('Change avatar')}>✎<input type="file" aria-label={tr('Change avatar')} accept="image/png,image/jpeg,image/webp" onChange={e => pick('avatar', e.target.files?.[0])}/></label>
      </div>
      <label>{tr('Display name')}<input required maxLength={120} value={name} onChange={e => setName(e.target.value)}/></label>
      <label>{tr('Username')}<input required pattern="[a-z0-9_]{3,20}" value={username} onChange={e => setUsername(e.target.value)}/></label>
      <label>{tr('Bio')}<textarea maxLength={300} value={bio} onChange={e => setBio(e.target.value)}/></label>
      {networks.map(n => <label key={n}>{n}<input value={socials[n] || ''} onChange={e => setSocials({ ...socials, [n]: e.target.value })}/></label>)}
      {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
      <button className="primary-button" disabled={busy}>{busy ? tr('Saving…') : tr('Save')}</button>
    </form>
  </section>
}
