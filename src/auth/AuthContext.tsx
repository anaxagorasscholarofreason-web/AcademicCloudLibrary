import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from '../lib/supabase'

type AuthValue = { user: User | null; session: Session | null; loading: boolean; configured: boolean }
const AuthContext = createContext<AuthValue>({ user: null, session: null, loading: true, configured: false })
export function useAuth() { return useContext(AuthContext) }
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(supabaseConfigured)
  useEffect(() => {
    let mounted = true
    if (!supabaseConfigured) return
    void supabase.auth.getSession().then(({ data }) => { if (mounted) { setSession(data.session); setLoading(false) } })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => { setSession(next); setLoading(false) })
    return () => { mounted = false; subscription.unsubscribe() }
  }, [])
  return <AuthContext.Provider value={{ user: session?.user ?? null, session, loading, configured: supabaseConfigured }}>{children}</AuthContext.Provider>
}
