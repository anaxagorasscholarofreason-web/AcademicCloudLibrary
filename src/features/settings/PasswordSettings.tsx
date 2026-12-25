import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { createClient } from '@supabase/supabase-js'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'
import { tr } from '../../i18n'

// Checks the old password without touching the current session.
async function checkPassword(email: string, password: string) {
  const checker = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'password-check' } })
  const { error } = await checker.auth.signInWithPassword({ email, password })
  if (!error) await checker.auth.signOut({ scope: 'local' })
  return error
}

export function PasswordSettings() {
  const { user } = useAuth()
  const [hasPassword, setHasPassword] = useState<boolean | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    void supabase.rpc('has_password').then(({ data, error: failure }) => {
      if (!active) return
      if (failure) setError(failure.message)
      else setHasPassword(Boolean(data))
    })
    return () => { active = false }
  }, [user?.id])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const next = String(data.get('new') ?? '')
    setError(''); setMessage('')
    if (next.length < 8) { setError('Use a password with at least 8 characters.'); return }
    if (next !== data.get('confirm')) { setError('Those passwords do not match.'); return }
    setBusy(true)
    try {
      if (hasPassword) {
        if (!user?.email) return
        const failure = await checkPassword(user.email, String(data.get('old') ?? ''))
        if (failure) { setError(failure.code === 'invalid_credentials' ? 'Your old password is incorrect.' : failure.message); return }
      }
      const { error: failure } = await supabase.auth.updateUser({ password: next })
      if (failure) { setError(failure.message); return }
      form.reset(); setHasPassword(true); setMessage('Password saved.')
    } finally { setBusy(false) }
  }

  const title = hasPassword === false ? 'Set password' : 'Change password'
  return <section className="settings-editor"><h1>{tr('Security')}</h1>
    {hasPassword !== null && <form onSubmit={event => void submit(event)}>
      <h2>{tr(title)}</h2>
      {hasPassword && <label>{tr('Old password')}<input name="old" type="password" autoComplete="current-password" required/></label>}
      <label>{tr('New password')}<input name="new" type="password" autoComplete="new-password" required minLength={8}/></label>
      <label>{tr('Confirm password')}<input name="confirm" type="password" autoComplete="new-password" required minLength={8}/></label>
      <button className="primary-button" disabled={busy}>{busy ? tr('Saving…') : tr(title)}</button>
    </form>}
    {error && <p role="alert">{tr(error)}</p>}
    {message && <p role="status">{tr(message)}</p>}
  </section>
}
