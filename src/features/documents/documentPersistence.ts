import { supabase } from '../../lib/supabase'
import type { StudyDocument } from '../../data/library'

export type DocumentPart = 'series' | 'solution'
export type StoredDocument = StudyDocument & { part: DocumentPart; customTitle: string | null; fileName: string; createdAt: string; mimeType: string; sizeBytes: number; status: 'ready' }
type DocumentRow = { id: string; name: string; title: string | null; module_id: string; section: string; folder_id: string; part: DocumentPart | null; mime_type: string; size_bytes: number; created_at: string; updated_at: string }
export type StoredFolder = { id: string; user_id: string; module_id: string; section: string; number: number; label: string; folder_id: string }
const changedEvent = 'academic-documents-changed'
const foldersChangedEvent = 'academic-folders-changed'
const cache = new Map<string, StoredDocument[]>()
const inFlight = new Map<string, Promise<StoredDocument[]>>()

export async function invokeDocumentFunction<T>(name: string, body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let message = fallback
    try {
      const response = error.context as { json?: () => Promise<unknown> } | undefined
      const payload = await response?.json?.() as { error?: unknown } | undefined
      if (typeof payload?.error === 'string' && payload.error.trim()) message = payload.error
    } catch { /* use the caller's generic message if the response body is unavailable */ }
    throw new Error(message)
  }
  if (data === null) throw new Error(fallback)
  return data as T
}

export async function listDocuments(userId: string): Promise<StoredDocument[]> {
  const current = cache.get(userId)
  if (current) return current
  const pending = inFlight.get(userId)
  if (pending) return pending
  const request = (async () => {
    const { data, error } = await supabase.from('documents').select('id,name,title,module_id,section,folder_id,part,mime_type,size_bytes,created_at,updated_at').eq('user_id', userId).eq('status', 'ready').order('updated_at', { ascending: false })
    if (error) throw error
    const result: StoredDocument[] = (data ?? []).map((row: DocumentRow) => ({ id: row.id, title: row.title ?? '', customTitle: row.title, fileName: row.name, createdAt: row.created_at, moduleId: row.module_id, section: row.section, folderId: row.folder_id, part: row.part === 'solution' ? 'solution' : 'series', kind: row.mime_type.startsWith('image/') ? 'Photo set' : 'PDF', updated: new Date(row.updated_at || row.created_at).toLocaleDateString(), pages: 0, description: '', mimeType: row.mime_type, sizeBytes: Number(row.size_bytes), status: 'ready' }))
    cache.set(userId, result)
    return result
  })()
  inFlight.set(userId, request)
  try { return await request } finally { inFlight.delete(userId) }
}
export function notifyDocumentsChanged() { cache.clear(); window.dispatchEvent(new Event(changedEvent)) }
export function listenForDocumentChanges(listener: () => void) { window.addEventListener(changedEvent, listener); return () => window.removeEventListener(changedEvent, listener) }
export async function listFolders(userId: string): Promise<StoredFolder[]> {
  const { data, error } = await supabase.from('folders').select('id,user_id,module_id,section,number,label,folder_id').eq('user_id', userId).order('number')
  if (error) throw error
  return (data ?? []) as StoredFolder[]
}
export async function createFolder(userId: string, moduleId: string, section: string, label: string) {
  const { data: rows, error: listError } = await supabase.from('folders').select('number').eq('user_id', userId).eq('module_id', moduleId).eq('section', section).order('number', { ascending: false }).limit(1)
  if (listError) throw listError
  const number = Math.max(1, ...((rows ?? []).map((row) => Number(row.number)))) + 1
  const prefix = `${moduleId}-${section.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`
  const { error } = await supabase.from('folders').insert({ user_id: userId, module_id: moduleId, section, number, label: label.trim() || defaultFolderLabel(section, number), folder_id: `${prefix}${String(number).padStart(2, '0')}` })
  if (error) throw error
  notifyFoldersChanged()
}
export async function renameFolder(folderId: string, label: string) {
  const cleanLabel = label.trim().slice(0, 120)
  if (!cleanLabel) throw new Error('Enter a folder name.')
  const { error } = await supabase.from('folders').update({ label: cleanLabel }).eq('folder_id', folderId)
  if (error) throw error
  notifyFoldersChanged()
}
export function defaultFolderLabel(section: string, number: number) { return `${section === 'Lectures' ? 'Chapter' : section === 'TD' ? 'Series' : section === 'Projects' ? 'Project' : 'TP'} ${String(number).padStart(2, '0')}` }
export function notifyFoldersChanged() { window.dispatchEvent(new Event(foldersChangedEvent)) }
export function listenForFolderChanges(listener: () => void) { window.addEventListener(foldersChangedEvent, listener); return () => window.removeEventListener(foldersChangedEvent, listener) }
export async function documentDownloadUrl(documentId: string): Promise<string> {
  const data = await invokeDocumentFunction<{ downloadUrl?: string }>('request-download', { documentId }, 'Could not prepare the document download.')
  if (typeof data.downloadUrl !== 'string') throw new Error('The download link was not returned.')
  return data.downloadUrl
}
export async function renameDocument(documentId: string, name: string | null) {
  const cleanName = name?.trim().slice(0, 180) || null
  const { error } = await supabase.from('documents').update({ title: cleanName }).eq('id', documentId)
  if (error) throw error
  notifyDocumentsChanged()
}
export async function moveDocument(documentId: string, moduleId: string, section: string, folderId: string, part: DocumentPart = 'series') {
  const { error } = await supabase.from('documents').update({ module_id: moduleId, section, folder_id: folderId, part: section === 'TD' ? part : 'series' }).eq('id', documentId)
  if (error) throw error
  notifyDocumentsChanged()
}
export async function deleteDocument(documentId: string) {
  const data = await invokeDocumentFunction<{ deleted?: boolean }>('delete-document', { documentId }, 'Could not delete the document.')
  if (!data.deleted) throw new Error('The document could not be deleted.')
  notifyDocumentsChanged()
}
