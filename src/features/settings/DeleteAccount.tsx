import { useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'
import { tr } from '../../i18n'

export function DeleteAccount() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function remove() {
    if (!user || text !== 'DELETE') return
    setBusy(true); setError('')
    const { data, error: failure } = await supabase.functions.invoke('delete-account', { body: { confirm: 'DELETE' } })
    if (failure || !data?.deleted) { setError('Could not delete your account. Please try again.'); setBusy(false); return }
    try {
      Object.keys(localStorage).filter(key => key.includes(user.id)).forEach(key => localStorage.removeItem(key))
    } catch { /* Storage may be unavailable. */ }
    await supabase.auth.signOut({ scope: 'local' })
    location.replace('/auth/login')
  }

  if (!open) return <button type="button" className="danger-button" onClick={() => setOpen(true)}>{tr('Delete account')}</button>
  return <div className="delete-confirm" role="group" aria-label={tr('Delete account')}>
    <p>{tr('This permanently deletes your account and files. Type DELETE to confirm.')}</p>
    <input aria-label="DELETE" dir="ltr" autoFocus autoComplete="off" value={text} onChange={event => setText(event.target.value)}/>
    <div>
      <button type="button" className="danger-button" disabled={busy || text !== 'DELETE'} onClick={() => void remove()}>{busy ? tr('Please wait…') : tr('Delete account')}</button>
      <button type="button" className="quiet-button" disabled={busy} onClick={() => { setOpen(false); setText(''); setError('') }}>{tr('Cancel')}</button>
    </div>
    {error && <p role="alert">{tr(error)}</p>}
  </div>
}
