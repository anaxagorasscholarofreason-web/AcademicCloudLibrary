import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from '../lib/supabase'

export type UserProfile = { id: string; full_name: string; avatar_url: string | null; email: string | null; auth_provider: string; profile_completed: boolean; username: string | null; bio: string | null; banner_url: string | null; socials: Partial<Record<'Instagram' | 'Telegram' | 'Facebook' | 'Discord', string>> }
type AuthValue = { user: User | null; session: Session | null; profile: UserProfile | null; profileLoading: boolean; profileError: string; refreshProfile: () => Promise<void>; loading: boolean; configured: boolean }
const AuthContext = createContext<AuthValue>({ user: null, session: null, profile: null, profileLoading: false, profileError: '', refreshProfile: async () => {}, loading: true, configured: false })
const useAuth = () => useContext(AuthContext)
export { useAuth }
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [loading, setLoading] = useState(supabaseConfigured)
  const user = session?.user ?? null
  const userId = user?.id
  const profileRequest = useRef(0)
  const refreshProfile = useCallback(async () => {
    const request = ++profileRequest.current
    if (!userId) { setProfile(null); return }
    setProfileLoading(true); setProfileError('')
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    if (request !== profileRequest.current) return
    if (error) { setProfileError(error.message); setProfile(null) }
    else setProfile(data as UserProfile | null)
    setProfileLoading(false)
  }, [userId])
  useEffect(() => {
    let mounted = true
    if (!supabaseConfigured) return
    void supabase.auth.getSession().then(({ data }) => { if (mounted) { setSession(data.session); setLoading(false) } })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => { setSession(next); setLoading(false) })
    return () => { mounted = false; subscription.unsubscribe() }
  }, [])
  useEffect(() => { queueMicrotask(() => { void refreshProfile() }) }, [refreshProfile])
  return <AuthContext.Provider value={{ user, session, profile, profileLoading, profileError, refreshProfile, loading, configured: supabaseConfigured }}>{children}</AuthContext.Provider>
}
