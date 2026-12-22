import type { TimetableSession, Module } from '../../data/library'
import { timetable as starter } from '../../data/library'
import { supabase } from '../../lib/supabase'
import { folderId, moduleSymbols } from './libraryFromTimetable'
import { stripClassType } from './classType'

type DbSession = { title: string | null; professor: string | null; day: string; date: string; start_time: string; end_time: string; module: string; type: string; room: string; module_id: string }
export function toRow(session: TimetableSession): DbSession { return { title: session.title ?? null, professor: session.professor ?? null, day: session.day, date: session.date, start_time: session.start, end_time: session.end, module: session.module, type: session.type, room: session.room, module_id: session.moduleId } }

function normalizeLoadedModuleName(value: string) {
  return value.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean).map((word) => /^[A-Z0-9]{2,4}$/.test(word) ? word : word.charAt(0).toLocaleUpperCase() + word.slice(1).toLocaleLowerCase()).join(' ')
}

function loadedSessionModule(row: DbSession) {
  const candidates = [row.module, row.title ?? '', row.module_id.replace(/[-_]+/g, ' ')]
  for (const candidate of candidates) {
    if (!candidate.trim()) continue
    const stripped = stripClassType(candidate)
    const module = normalizeLoadedModuleName(stripped.name)
    if (!module || (stripped.type && module.toLocaleLowerCase() === stripped.type.toLocaleLowerCase())) continue
    return { module, type: stripped.type ?? row.type }
  }
  return { module: normalizeLoadedModuleName(row.module || row.title || row.module_id) || 'Unknown module', type: row.type }
}

export function starterRows() { return starter.map(toRow) }
export function deriveModules(sessions: TimetableSession[]): Module[] {
  const grouped = new Map<string, TimetableSession[]>()
  for (const session of sessions) grouped.set(session.moduleId, [...(grouped.get(session.moduleId) ?? []), session])
  return [...grouped].map(([id, entries], index) => {
    const sections = [...new Set(entries.map((entry) => entry.type === 'Lecture' || entry.type === 'Cours' ? 'Lectures' : entry.type === 'Project' ? 'Projects' : entry.type))]
    return { id, name: entries[0].module, instructor: entries.find((item) => item.professor)?.professor ?? 'From your timetable', room: entries.find((item) => item.room)?.room ?? '', accent: '#ffffff', accentSoft: '#252525', symbol: moduleSymbols[index % moduleSymbols.length], sections, folders: sections.map((section) => ({ id: folderId(id, section), label: `${section === 'Lectures' ? 'Chapter' : section === 'TD' ? 'Series' : section === 'Projects' ? 'Project' : 'TP'} 01`, detail: 'Empty', kind: section === 'Lectures' ? 'chapter' : section === 'TD' ? 'series' : 'practical' })) }
  })
}
export type LoadedTimetable = { sessions: TimetableSession[]; updatedAt: string }
export async function loadTimetable(userId: string): Promise<LoadedTimetable> {
  const { error: ensureError } = await supabase.rpc('ensure_timetable', { p_starter: starterRows() })
  if (ensureError) throw ensureError
  const { data: timetableRow, error } = await supabase.from('timetables').select('id,updated_at').eq('user_id', userId).single()
  if (error || !timetableRow) throw error ?? new Error('Timetable is unavailable')
  const { data, error: sessionsError } = await supabase.from('timetable_sessions').select('title,professor,day,date,start_time,end_time,module,type,room,module_id').eq('timetable_id', timetableRow.id).eq('user_id', userId).order('day').order('start_time')
  if (sessionsError) throw sessionsError
  return { updatedAt: timetableRow.updated_at, sessions: (data ?? []).map((row) => { const module = loadedSessionModule(row); return { title: row.title ?? undefined, professor: row.professor ?? undefined, day: row.day, date: row.date, start: row.start_time, end: row.end_time, module: module.module, type: module.type, room: row.room, moduleId: row.module_id } }) }
}
export async function saveTimetable(sessions: TimetableSession[], expectedUpdatedAt: string): Promise<string> {
  const { data, error } = await supabase.rpc('save_timetable', { p_sessions: sessions.map(toRow), p_expected_updated_at: expectedUpdatedAt })
  if (error) throw new Error(error.message.includes('timetable_changed_elsewhere') ? 'Your timetable changed on another device. Reload to see the latest.' : error.message)
  if (typeof data !== 'string') throw new Error('Timetable save returned no update token.')
  return data
}
