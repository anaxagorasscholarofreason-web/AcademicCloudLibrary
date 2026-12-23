import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { documents, modules } from '../data/library'
import type { Folder, Module, StudyDocument, TimetableSession } from '../data/library'
import { createFolder, deleteDocument, documentDownloadUrl, invokeDocumentFunction, listenForDocumentChanges, listenForFolderChanges, listDocuments, listFolders, moveDocument, notifyDocumentsChanged, notifyFoldersChanged, renameDocument, renameFolder } from '../features/documents/documentPersistence'
import type { DocumentPart, StoredDocument } from '../features/documents/documentPersistence'
import { documentDisplayNames } from '../features/documents/displayNames'
import { TimetableSetup } from '../features/timetable/TimetableSetup'
import { AuthProvider, useAuth } from '../auth/AuthContext'
import { AuthScreen, ProfileSetup, RecoveryScreen } from '../auth/AuthScreens'
import { deriveModules, loadTimetable, saveTimetable } from '../features/timetable/timetablePersistence'
import { TIMETABLE_FIRST_HOUR, TIMETABLE_LAST_HOUR, TIMETABLE_PIXELS_PER_HOUR, TIMETABLE_PIXELS_PER_MINUTE, timetableMinutes } from '../features/timetable/timeGeometry'
import { folderId } from '../features/timetable/libraryFromTimetable'
import { supabase } from '../lib/supabase'

const modulesKey = 'academic-cloud-library-structure'
const userKey = (base: string, userId: string) => `${base}:${userId}`

function getWorkspaceModules(storageKey = modulesKey, fallback: Module[] = storageKey === modulesKey ? modules : []): Module[] {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved) {
      const parsed: Module[] = JSON.parse(saved)
      if (Array.isArray(parsed) && parsed.length) return parsed
    }
  } catch { /* use the sample structure if browser storage is unavailable */ }
  return fallback
}

function useTimetableData() {
  const { user } = useAuth()
  const userId = user?.id
  const [sessionsState, setSessionsState] = useState<{ userId: string; value: TimetableSession[] } | null>(null)
  const [updatedAt, setUpdatedAt] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    if (!userId) return
    setLoading(true); setError('')
    try {
      const loaded = await loadTimetable(userId)
      setSessionsState({ userId, value: loaded.sessions }); setUpdatedAt(loaded.updatedAt)
      localStorage.setItem(userKey(modulesKey, userId), JSON.stringify(deriveModules(loaded.sessions)))
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load timetable.') }
    finally { setLoading(false) }
  }, [userId])
  useEffect(() => { queueMicrotask(() => { void reload() }) }, [reload])
  const sessions = sessionsState && sessionsState.userId === userId ? sessionsState.value : []
  const setSessions = (value: TimetableSession[]) => { if (userId) setSessionsState({ userId, value }) }
  return { sessions, setSessions, updatedAt, setUpdatedAt, loading: loading || !sessionsState || sessionsState.userId !== userId, error, reload, userId }
}

function useUserDocuments() {
  const { user } = useAuth()
  const [value, setValue] = useState<StoredDocument[]>(() => user ? [] : documents.map((document) => ({ ...document, part: 'series', customTitle: null, fileName: document.title, createdAt: '', mimeType: document.kind === 'PDF' ? 'application/pdf' : 'image/jpeg', sizeBytes: 0, status: 'ready' })))
  const [loading, setLoading] = useState(Boolean(user))
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    if (!user) return
    setLoading(true); setError('')
    try { setValue(await listDocuments(user.id)) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load documents.'); setValue([]) }
    finally { setLoading(false) }
  }, [user])
  useEffect(() => { queueMicrotask(() => { void reload() }); return listenForDocumentChanges(() => { void reload() }) }, [reload])
  const currentFolders = new Set(getWorkspaceModules(user ? userKey(modulesKey, user.id) : modulesKey).flatMap((module) => module.folders.map((folder) => folder.id)))
  const visible = user ? value.filter((document) => currentFolders.has(document.folderId)) : value
  const folderLabels = new Map(getWorkspaceModules(user ? userKey(modulesKey, user.id) : modulesKey).flatMap((module) => module.folders.map((folder) => [folder.id, folder.label] as const)))
  const names = documentDisplayNames(visible, folderLabels)
  return { documents: user ? visible.map((document) => ({ ...document, title: names.get(document.id) ?? document.fileName })) : value, loading, error, reload }
}

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const }
  const paths: Record<string, React.ReactNode> = {
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
    library: <><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 1 4 17.5z"/><path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20M8 6h7M8 9h7"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
    upload: <><path d="M12 16V4m-4 4 4-4 4 4"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    back: <><path d="M19 12H5m6 6-6-6 6-6"/></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
    edit: <><path d="m15 5 4 4M4 20l4.5-1 10.2-10.2a2.1 2.1 0 0 0-3-3L5.5 16z"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
  }
  return <svg {...common}>{paths[name] ?? paths.file}</svg>
}

function getModule(id?: string, storageKey = modulesKey) { return getWorkspaceModules(storageKey).find((module) => module.id === id) }
function getFolder(module: Module, folderId?: string) { return module.folders.find((folder) => folder.id === folderId) }
function getFolderDetail(folderId: string, source: StudyDocument[] = documents) {
  const count = source.filter((document) => document.folderId === folderId).length
  return count === 0 ? 'Empty' : `${count} ${count === 1 ? 'document' : 'documents'}`
}

function AppFrame({ children, onUpload }: { children: React.ReactNode; onUpload: () => void }) {
  const { user, profile } = useAuth()
  const storageKey = user ? userKey(modulesKey, user.id) : modulesKey
  const identityName = profile?.full_name || String(user?.user_metadata.full_name ?? user?.user_metadata.name ?? user?.email ?? 'Account')
  const initials = identityName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'A'
  const location = useLocation()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (query.trim()) navigate(`/search?q=${encodeURIComponent(query.trim())}`)
  }
  return (
    <div className="app-frame">
      <aside className="sidebar">
        <Link to="/" className="brand"><span className="brand-mark">A</span><span>Study Library</span></Link>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <NavLink end to="/"><Icon name="home"/><span>Home</span></NavLink>
          <NavLink to="/library"><Icon name="library"/><span>My library</span><span className="nav-count">{getWorkspaceModules(storageKey).length.toString().padStart(2, '0')}</span></NavLink>
          <NavLink to="/timetable"><Icon name="calendar"/><span>Timetable</span></NavLink>
        </nav>
        <div className="sidebar-label modules-label">YOUR MODULES</div>
        <nav className="module-nav" aria-label="Your modules">
          {getWorkspaceModules(storageKey).map((module) => <NavLink key={module.id} to={`/module/${module.id}`}><span className="module-dot"/><span>{module.name}</span></NavLink>)}
        </nav>
        <div className="sidebar-bottom"><div className="sync-note"><span className="sync-dot"/> Prototype mode</div><Link to="/profile" className="profile profile-link">{profile?.avatar_url ? <img className="avatar" src={profile.avatar_url} alt=""/> : <span className="avatar">{initials}</span>}<span><b>{identityName}</b><small>{user?.email ?? 'Signed in'}</small></span><span className="profile-more">···</span></Link></div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="mobile-brand"><span className="brand-mark">A</span><b>Study Library</b></div>
          <form className="search-box" onSubmit={submitSearch}>
            <Icon name="search" size={17}/><input aria-label="Search your library" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your library..."/><kbd>↵</kbd>
          </form>
          <div className="top-actions"><span className="cloud-status"><span className={localStorage.getItem(storageKey) ? 'sync-dot' : 'preview-dot'}/>{localStorage.getItem(storageKey) ? 'Structure saved' : 'Preview data'}</span><button className="icon-button mobile-upload" aria-label="Upload a document" onClick={onUpload}><Icon name="plus"/></button><Link to="/profile" className="avatar avatar-small profile-avatar-link" aria-label="Open profile">{profile?.avatar_url ? <img src={profile.avatar_url} alt=""/> : initials}</Link></div>
        </header>
        <main className="main-content" key={location.pathname}>{children}</main>
        <nav className="mobile-nav" aria-label="Mobile navigation">
          <NavLink end to="/"><Icon name="home" size={20}/><span>Home</span></NavLink>
          <NavLink to="/library"><Icon name="library" size={20}/><span>Library</span></NavLink>
          <NavLink to="/timetable"><Icon name="calendar" size={20}/><span>Schedule</span></NavLink>
          <button onClick={onUpload}><Icon name="plus" size={20}/><span>Add</span></button>
        </nav>
      </div>
    </div>
  )
}

function SectionHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: React.ReactNode; action?: React.ReactNode }) {
  return <div className="section-heading"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description && <p className="section-description">{description}</p>}</div>{action}</div>
}

function ModuleCard({ module }: { module: Module }) {
  const docs = useUserDocuments().documents
  const count = docs.filter((document) => document.moduleId === module.id).length
  return <Link to={`/module/${module.id}`} className="module-card">
    <div className="module-card-top"><span className="module-symbol">{module.symbol}</span><span className="card-arrow"><Icon name="arrow" size={16}/></span></div>
    <div className="module-card-copy"><h3>{module.name}</h3><p>{count} documents <span>·</span> {module.sections.length} sections</p></div>
  </Link>
}

function DocumentRow({ document }: { document: StudyDocument & { part?: DocumentPart } }) {
  const { user } = useAuth(); const module = getModule(document.moduleId, user ? userKey(modulesKey, user.id) : modulesKey)!
  return <Link to={`/document/${document.id}`} className="document-row">
    <span className={`file-icon ${document.kind === 'Photo set' ? 'photo-file' : ''}`}><Icon name="file" size={19}/></span>
    <span className="document-main"><b>{document.title}</b><small>{module.name} <span>·</span> {document.section}{document.section === 'TD' ? ` · ${document.part === 'solution' ? 'Solution' : 'Series'}` : ''}</small></span>
    <span className="document-kind">{document.kind}</span><span className="document-date">{document.updated}</span><span className="row-arrow"><Icon name="arrow" size={15}/></span>
  </Link>
}

function HomePage() {
  const { profile, user, profileLoading } = useAuth()
  const storageKey = user ? userKey(modulesKey, user.id) : modulesKey
  const firstName = (profile?.full_name || String(user?.user_metadata.full_name ?? user?.user_metadata.name ?? user?.email ?? 'there')).trim().split(/\s+/)[0] || 'there'
  const { documents: userDocuments, loading, error, reload } = useUserDocuments()
  const recent = [...userDocuments].slice(0, 4)
  return <>
    <section className="welcome-panel">
      <div className="welcome-orbit orbit-one"/><div className="welcome-orbit orbit-two"/>
      <div className="welcome-copy"><p className="eyebrow">YOUR STUDY SPACE</p><h1>{profileLoading ? 'Loading your profile' : `Welcome, ${firstName}`}<span>.</span></h1><p>Your notes are right where you left them. Keep your momentum going.</p><Link className="text-link" to="/library">Explore your library <Icon name="arrow" size={15}/></Link></div>
      <div className="welcome-art" aria-hidden="true"><div className="art-back-sheet"/><div className="art-paper"><span/><span/><span/><i>∫</i></div><div className="art-badge"><Icon name="file" size={16}/><span>8 pages</span></div></div>
    </section>
    <div className="content-section modules-section"><div className="section-title-row"><div><p className="eyebrow">YOUR SEMESTER</p><h2>Pick a module</h2></div><Link className="subtle-link" to="/library">All modules <Icon name="arrow" size={15}/></Link></div><div className="module-grid">{getWorkspaceModules(storageKey).map((module) => <ModuleCard key={module.id} module={module}/>)}</div></div>
    <div className="content-section recent-section"><div className="section-title-row"><div><p className="eyebrow">RECENTLY ADDED</p><h2>Continue where you left off</h2></div><Link className="subtle-link" to="/library">View all <Icon name="arrow" size={15}/></Link></div>{error && <p className="auth-error">{error} <button onClick={() => void reload()}>Retry</button></p>}{loading ? <p>Loading documents…</p> : <div className="document-list">{recent.map((document) => <DocumentRow key={document.id} document={document}/>)}</div>}</div>
  </>
}

function LibraryPage() {
  const { user } = useAuth(); const storageKey = user ? userKey(modulesKey, user.id) : modulesKey
  const { documents: userDocuments, loading: documentsLoading, error: documentsError, reload: reloadDocuments } = useUserDocuments()
  const [filter, setFilter] = useState('')
  const workspaceModules = getWorkspaceModules(storageKey)
  const filtered = workspaceModules.filter((module) => module.name.toLowerCase().includes(filter.toLowerCase()))
  const sectionCount = workspaceModules.reduce((total, module) => total + module.sections.length, 0)
  return <><SectionHeading eyebrow="YOUR STUDY SPACE" title="My library" description="A home for everything you learn, organized by module." action={<label className="library-filter"><Icon name="search" size={16}/><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter modules"/></label>}/><div className="library-overview"><div><strong>{workspaceModules.length.toString().padStart(2, '0')}</strong><span>modules</span></div><div><strong>{sectionCount.toString().padStart(2, '0')}</strong><span>sections</span></div><div><strong>{documentsLoading ? '…' : userDocuments.length.toString().padStart(2, '0')}</strong><span>documents</span></div><div className="overview-note"><span className="preview-dot"/> {localStorage.getItem(storageKey) ? 'Your structure' : 'Sample content'}</div></div>{documentsError && <p className="auth-error">Documents could not be loaded: {documentsError} <button onClick={() => void reloadDocuments()}>Retry</button></p>}<div className="module-grid library-grid">{filtered.map((module) => <ModuleCard key={module.id} module={module}/>)}</div>{filtered.length === 0 && <div className="empty-state"><span className="empty-symbol">⌕</span><h3>No modules found</h3><p>Try a different name or course code.</p></div>}<div className="library-footnote"><span className="info-mark">i</span><span>Modules are organized from your academic structure. You can keep sections empty and add material whenever you're ready.</span></div></>
}

function FolderCard({ folder, module }: { folder: Folder; module: Module }) {
  const { user } = useAuth()
  const { documents: userDocuments } = useUserDocuments()
  const symbol = folder.kind === 'chapter' ? '▤' : folder.kind === 'series' ? '≋' : '⌁'
  return <div className="folder-card-wrap"><Link className="folder-card" to={`/module/${module.id}/folder/${folder.id}`}><span className="folder-icon">{symbol}</span><span className="folder-copy"><b>{folder.label}</b><small>{getFolderDetail(folder.id, userDocuments)}</small></span><Icon name="arrow" size={15}/></Link>{user && !folder.id.endsWith('-01') && <button className="quiet-button" onClick={() => { const value = window.prompt('Rename folder', folder.label); if (value) void renameFolder(folder.id, value).catch(() => {}) }}>Rename</button>}</div>
}

function ModulePage() {
  const { moduleId } = useParams()
  const { user } = useAuth(); const storageKey = user ? userKey(modulesKey, user.id) : modulesKey
  const module = getModule(moduleId, storageKey)
  const { documents: userDocuments, loading: documentsLoading, error: documentsError, reload: reloadDocuments } = useUserDocuments()
  const [selectedSections, setSelectedSections] = useState<Record<string, string>>({})
  const sectionKey = moduleId ?? ''
  const section = selectedSections[sectionKey] ?? module?.sections[0] ?? 'Lectures'
  const setSection = (value: string) => setSelectedSections((current) => ({ ...current, [sectionKey]: value }))
  const [showUpload, setShowUpload] = useState(false)
  if (!module) return <NotFound/>
  const folders = module.folders.filter((folder) => folder.id.startsWith(`${module.id}-${section.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`) || folder.id === folderId(module.id, section))
  const sectionDocs = userDocuments.filter((document) => document.moduleId === module.id && document.section === section)
  return <>
    <div className="breadcrumbs"><Link to="/library">My library</Link><span>/</span><span>{module.name}</span></div>
    <section className="module-hero"><div className="module-hero-copy"><p className="eyebrow">SEMESTER 1</p><h1>{module.name}</h1><p>{module.instructor} <span>·</span> {module.room}</p></div><button className="primary-button" onClick={() => setShowUpload(true)}><Icon name="plus" size={17}/> Add material</button></section>
    <div className="section-tabs" role="tablist" aria-label={`${module.name} sections`}>{module.sections.map((item) => <button key={item} role="tab" aria-selected={section === item} className={section === item ? 'selected' : ''} onClick={() => setSection(item)}>{item}<span>{module.folders.filter((folder) => folder.id.startsWith(`${module.id}-${item.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`)).length}</span></button>)}</div>
    <div className="section-title-row folder-heading"><div><p className="eyebrow">{section.toUpperCase()} MATERIAL</p><h2>{section === 'Lectures' ? 'Chapters' : section === 'TD' ? 'Problem series' : section === 'Projects' ? 'Projects' : 'Practical work'}</h2></div><button className="quiet-button" onClick={() => { if (!user) return; const next = Math.max(1, ...folders.map((item) => Number(item.id.split('-').pop()))) + 1; void createFolder(user.id, module.id, section, `${section === 'Lectures' ? 'Chapter' : section === 'TD' ? 'Series' : section === 'Projects' ? 'Project' : 'TP'} ${String(next).padStart(2, '0')}`).catch((error: unknown) => window.alert(error instanceof Error ? error.message : 'Could not create folder.')) }}><Icon name="plus" size={16}/> Add {section === 'TD' ? 'series' : section === 'Lectures' ? 'chapter' : section === 'Projects' ? 'project' : 'TP'}</button></div>
    <div className="folder-grid">{folders.map((folder) => <FolderCard key={folder.id} folder={folder} module={module}/>)}</div>
    <div className="section-title-row documents-heading"><div><p className="eyebrow">IN THIS SECTION</p><h2>Recent documents</h2></div><button className="quiet-button" onClick={() => setShowUpload(true)}><Icon name="upload" size={15}/> Upload</button></div>
    {documentsError ? <p className="auth-error">Documents could not be loaded: {documentsError} <button onClick={() => void reloadDocuments()}>Retry</button></p> : documentsLoading ? <p>Loading documents…</p> : sectionDocs.length ? <div className="document-list">{sectionDocs.map((document) => <DocumentRow key={document.id} document={document}/>)}</div> : <div className="inline-empty"><span className="empty-symbol">▤</span><p>No documents here yet. Add your first {section.toLowerCase()} notes when you’re ready.</p><button className="text-link" onClick={() => setShowUpload(true)}>Add a document <Icon name="arrow" size={15}/></button></div>}
    {showUpload && <UploadDialog module={module} section={section} onClose={() => setShowUpload(false)}/>}
  </>
}

function FolderPage() {
  const { moduleId, folderId } = useParams()
  const { user } = useAuth(); const module = getModule(moduleId, user ? userKey(modulesKey, user.id) : modulesKey)
  const { documents: userDocuments, loading: documentsLoading, error: documentsError, reload: reloadDocuments } = useUserDocuments()
  const [showUpload, setShowUpload] = useState(false)
  const [part, setPart] = useState<DocumentPart>('series')
  if (!module) return <NotFound/>
  const folder = getFolder(module, folderId)
  if (!folder) return <NotFound/>
  const folderSection = module.sections.find((item) => folder.id.startsWith(`${module.id}-${item.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`))
  const isTdSeries = folderSection === 'TD'
  const folderDocs = userDocuments.filter((document) => document.folderId === folder.id && (!isTdSeries || document.part === part))
  return <><div className="breadcrumbs"><Link to="/library">My library</Link><span>/</span><Link to={`/module/${module.id}`}>{module.name}</Link><span>/</span><span>{folder.label}</span></div><SectionHeading eyebrow={folder.kind.toUpperCase()} title={folder.label} description={`${module.name} · ${getFolderDetail(folder.id, userDocuments)}`} action={user && !folder.id.endsWith('-01') ? <button className="quiet-button" onClick={() => { const value = window.prompt('Rename folder', folder.label); if (value) void renameFolder(folder.id, value).catch((cause: unknown) => window.alert(cause instanceof Error ? cause.message : 'Rename failed.')) }}>Rename</button> : undefined}/><div className="section-title-row documents-heading"><div><p className="eyebrow">YOUR MATERIAL</p><h2>{isTdSeries ? part === 'series' ? 'Series' : 'Solution' : 'Documents'}</h2></div><div><button className="quiet-button" onClick={() => setShowUpload(true)}><Icon name="upload" size={15}/> Upload here</button> <Link to={`/module/${module.id}`} className="quiet-button"><Icon name="back" size={15}/> Back to module</Link></div></div>{isTdSeries && <div className="section-tabs" role="tablist" aria-label="TD series material"><button role="tab" aria-selected={part === 'series'} className={part === 'series' ? 'selected' : ''} onClick={() => setPart('series')}>Series</button><button role="tab" aria-selected={part === 'solution'} className={part === 'solution' ? 'selected' : ''} onClick={() => setPart('solution')}>Solution</button></div>}{documentsError ? <p className="auth-error">{documentsError} <button onClick={() => void reloadDocuments()}>Retry</button></p> : documentsLoading ? <p>Loading documents…</p> : folderDocs.length ? <div className="document-list">{folderDocs.map((document) => <DocumentRow key={document.id} document={document}/>)}</div> : <div className="inline-empty"><span className="empty-symbol">▤</span><p>This folder is ready for your notes.</p></div>}{showUpload && <UploadDialog module={module} section={module.sections.find((item) => folder.id.startsWith(`${module.id}-${item.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`))} initialFolderId={folder.id} initialPart={isTdSeries ? part : 'series'} onClose={() => setShowUpload(false)}/>}</>
}

function DocumentPage() {
  const { documentId } = useParams()
  const { user } = useAuth(); const storageKey = user ? userKey(modulesKey, user.id) : modulesKey
  const { documents: userDocuments, loading, error, reload } = useUserDocuments()
  const document = userDocuments.find((item) => item.id === documentId) as StoredDocument | undefined
  const [url, setUrl] = useState('')
  const [actionError, setActionError] = useState('')
  const [editingTitle, setEditingTitle] = useState(false)
  const [editTitleValue, setEditTitleValue] = useState('')
  const [titleError, setTitleError] = useState('')
  const [moveModuleId, setMoveModuleId] = useState('')
  const [moveSection, setMoveSection] = useState('')
  const [moveFolderId, setMoveFolderId] = useState('')
  const [movePart, setMovePart] = useState<DocumentPart | null>(document?.part ?? null)
  useEffect(() => {
    if (!document) return
    setMoveModuleId(document.moduleId)
    setMoveSection(document.section)
    setMoveFolderId(document.folderId)
    setMovePart(document.part)
  }, [document?.id, document?.moduleId, document?.section, document?.folderId, document?.part])
  const activeDocumentId = document?.id
  useEffect(() => { if (activeDocumentId) void documentDownloadUrl(activeDocumentId).then(setUrl).catch((cause: unknown) => setActionError(cause instanceof Error ? cause.message : 'Could not open this document.')) }, [activeDocumentId])
  if (loading) return <div className="empty-state">Loading document…</div>
  if (error) return <div className="empty-state"><h3>Documents could not be loaded</h3><p>{error}</p><button className="quiet-button" onClick={() => void reload()}>Retry</button></div>
  if (!document) return <NotFound/>
  const module = getModule(document.moduleId, storageKey)
  if (!module) return <NotFound/>
  const folder = getFolder(module, document.folderId)
  if (!folder) return <NotFound/>
  const targetModule = getWorkspaceModules(storageKey).find((item) => item.id === moveModuleId) ?? module
  const targetSection = moveSection || document.section
  const selectedPart = movePart ?? document.part
  const targetFolders = targetModule.folders.filter((item) => item.id.startsWith(`${targetModule.id}-${targetSection.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`))
  const targetFolderId = moveFolderId && targetFolders.some((item) => item.id === moveFolderId) ? moveFolderId : targetModule.id === document.moduleId && targetSection === document.section && targetFolders.some((item) => item.id === document.folderId) ? document.folderId : targetFolders[0]?.id ?? folderId(targetModule.id, targetSection)
  const currentDocument = document
  async function saveTitle() {
    const clean = editTitleValue.trim().slice(0, 180)
    if (clean === currentDocument.title) { setEditingTitle(false); setTitleError(''); return }
    const duplicate = clean && userDocuments.some((item) => item.id !== currentDocument.id && item.folderId === currentDocument.folderId && item.part === currentDocument.part && item.title.toLocaleLowerCase() === clean.toLocaleLowerCase())
    if (duplicate) { setTitleError('A file with this name already exists here.'); return }
    try {
      await renameDocument(currentDocument.id, clean || null)
      setTitleError(''); setEditingTitle(false)
    } catch (cause) { setTitleError(cause instanceof Error ? cause.message : 'Could not rename this file.') }
  }
  return <><div className="breadcrumbs"><Link to="/library">My library</Link><span>/</span><Link to={`/module/${module.id}`}>{module.name}</Link><span>/</span><Link to={`/module/${module.id}/folder/${folder.id}`}>{folder.label}</Link><span>/</span><span>{document.title}</span></div><div className="document-header"><div><p className="eyebrow">{document.section.toUpperCase()}</p>{editingTitle ? <div className="inline-title-editor"><input autoFocus maxLength={180} aria-label="File display name" value={editTitleValue} onChange={(event) => { setEditTitleValue(event.target.value); setTitleError('') }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void saveTitle() } else if (event.key === 'Escape') { setEditingTitle(false); setTitleError('') } }}/><button className="quiet-button" onClick={() => void saveTitle()}>Save</button><button className="quiet-button" onClick={() => { setEditingTitle(false); setTitleError('') }}>Cancel</button></div> : <h1>{document.title}<button className="rename-file-icon" aria-label="Rename file" onClick={() => { setEditTitleValue(document.title); setTitleError(''); setEditingTitle(true) }}><Icon name="edit" size={17}/></button></h1>}<p>{document.mimeType} <span>·</span> {(document.sizeBytes / (1024 * 1024)).toFixed(1)} MB <span>·</span> Added {document.updated}</p></div><div><button className="quiet-button" onClick={() => { if (window.confirm(`Delete ${document.title}?`)) void deleteDocument(document.id).catch((cause: unknown) => setActionError(cause instanceof Error ? cause.message : 'Delete failed.')) }}>Delete</button> <Link className="quiet-button" to={`/module/${module.id}/folder/${folder.id}`}><Icon name="back" size={15}/> Back</Link></div></div>{titleError && <p className="auth-error" role="alert">{titleError}</p>}{actionError && <p className="auth-error">{actionError}</p>}<div className="preview-layout"><div className="preview-page"><div className="preview-toolbar"><span><Icon name="file" size={15}/> {document.title}</span><a href={url} target="_blank" rel="noreferrer">Download</a></div>{url ? (document.mimeType === 'application/pdf' || document.mimeType.startsWith('image/') ? <iframe title={`Preview ${document.title}`} src={url} style={{ width: '100%', minHeight: '70vh', border: 0 }}/> : <div className="inline-empty"><p>Preview is not available for this file type.</p><a className="primary-button" href={url} download={document.title}>Download file</a></div>) : <p>{actionError || 'Preparing secure preview…'}</p>}</div><aside className="document-info"><p className="eyebrow">DOCUMENT DETAILS</p><h3>{document.title}</h3><dl><dt>Module</dt><dd>{module.name}</dd><dt>Section</dt><dd>{document.section}</dd><dt>Folder</dt><dd>{folder.label}</dd><dt>Original file</dt><dd>{document.fileName}</dd>{document.section === 'TD' && <><dt>Part</dt><dd>{document.part === 'solution' ? 'Solution' : 'Series'}</dd></>}<dt>Format</dt><dd>{document.mimeType}</dd><dt>Size</dt><dd>{(document.sizeBytes / (1024 * 1024)).toFixed(1)} MB</dd></dl><label>Move module<select value={moveModuleId || document.moduleId} onChange={(event) => { const selected = getWorkspaceModules(storageKey).find((item) => item.id === event.target.value); setMoveModuleId(event.target.value); setMoveSection(selected?.id === document.moduleId ? document.section : selected?.sections[0] ?? ''); setMoveFolderId(selected?.id === document.moduleId ? document.folderId : ''); setMovePart(selected?.id === document.moduleId ? document.part : 'series') }}>{getWorkspaceModules(storageKey).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Move section<select value={targetSection} onChange={(event) => { setMoveSection(event.target.value); setMoveFolderId(''); setMovePart(event.target.value === document.section && targetModule.id === document.moduleId ? document.part : 'series') }}>{targetModule.sections.map((item) => <option key={item}>{item}</option>)}</select></label><label>Move folder<select value={targetFolderId} onChange={(event) => setMoveFolderId(event.target.value)}>{targetFolders.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>{targetSection === 'TD' && <Dropdown label="Series / Solution" value={selectedPart} options={[{ value: 'series', label: 'Series' }, { value: 'solution', label: 'Solution' }]} onChange={(value) => setMovePart(value as DocumentPart)}/>}<button className="quiet-button" disabled={targetModule.id === document.moduleId && targetSection === document.section && targetFolderId === document.folderId && (targetSection !== 'TD' || selectedPart === document.part)} onClick={() => { void moveDocument(document.id, targetModule.id, targetSection, targetFolderId, selectedPart).catch((cause: unknown) => setActionError(cause instanceof Error ? cause.message : 'Move failed.')) }}>Move to section</button><div className="local-info"><span className="sync-dot"/> Backed up</div></aside></div></>
}

function displayTimetableType(type: string) { return type === 'Lecture' || type === 'Cours' ? 'Cours' : type }

function TimetablePage({ data }: { data: ReturnType<typeof useTimetableData> }) {
  const days = ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI']
  const navigate = useNavigate()
  const { user } = useAuth()
  const { sessions: schedule, loading: loadingSchedule, error: scheduleError, reload } = data
  const savedStructure = Boolean(user && localStorage.getItem(userKey(modulesKey, user.id)))
  return <><SectionHeading eyebrow="YOUR WEEK" title="Timetable" description="A quick view of the classes that shape your study library." action={<button className="quiet-button" onClick={() => navigate('/onboarding/timetable')}><Icon name="upload" size={16}/> {savedStructure ? 'Edit timetable setup' : 'Set up timetable'}</button>}/>{scheduleError && <div className="auth-error">Could not load your timetable: {scheduleError} <button onClick={() => void reload()}>Retry</button></div>}{loadingSchedule ? <div className="empty-state">Loading your timetable…</div> : <><div className="week-label"><span className="week-current"><span className="live-dot"/> YOUR CLASSES</span><strong>Weekly schedule</strong><span className="week-controls"><button aria-label="Previous week" disabled>‹</button><button aria-label="Next week" disabled>›</button></span></div><div className="schedule-grid"><div className="time-axis">{Array.from({ length: TIMETABLE_LAST_HOUR - TIMETABLE_FIRST_HOUR }, (_, index) => <span key={index} style={{ top: 48 + index * TIMETABLE_PIXELS_PER_HOUR }}>{`${(TIMETABLE_FIRST_HOUR + index).toString().padStart(2, '0')}:00`}</span>)}</div>{days.map((day) => <div className="schedule-day" key={day}><div className="day-head"><span>{day}</span></div><div className="day-classes">{schedule.filter((session) => session.day === day).map((session) => { const start = timetableMinutes(session.start); const end = timetableMinutes(session.end); return <div className="class-card" key={`${session.day}-${session.start}-${session.moduleId}`} style={{ top: Math.max(0, (start - TIMETABLE_FIRST_HOUR * 60) * TIMETABLE_PIXELS_PER_MINUTE), height: Math.max(0, (end - start) * TIMETABLE_PIXELS_PER_MINUTE) }}><b>{session.module}</b><span>{session.professor ? `${session.professor} · ` : ''}<em className="class-type-badge">{displayTimetableType(session.type)}</em></span><small>{session.start} – {session.end}</small><small>{session.room}</small></div> })}</div></div>)}</div>{schedule.length === 0 && <div className="empty-state"><h3>Your timetable is empty</h3><p>Add classes to start building your weekly schedule.</p><button className="quiet-button" onClick={() => navigate('/onboarding/timetable')}>Add classes</button></div>}</>}<div className="reminder-card"><span className="reminder-icon"><Icon name="clock" size={19}/></span><div><b>After class, capture what matters.</b><p>Your schedule can help prompt you to save board notes and handouts after each session.</p></div><span className="coming-soon">REMINDERS · LATER PHASE</span></div></>
}

function SearchPage() {
  const { user } = useAuth(); const storageKey = user ? userKey(modulesKey, user.id) : modulesKey
  const { documents: userDocuments } = useUserDocuments()
  const location = useLocation()
  const query = new URLSearchParams(location.search).get('q') ?? ''
  const results = useMemo(() => { const needle = query.toLowerCase(); return userDocuments.filter((document) => `${document.title} ${document.fileName} ${document.description} ${getModule(document.moduleId, storageKey)?.name} ${document.section}`.toLowerCase().includes(needle)) }, [query, storageKey, userDocuments])
  return <><div className="breadcrumbs"><Link to="/">Home</Link><span>/</span><span>Search</span></div><SectionHeading eyebrow="LIBRARY SEARCH" title="Search results" description={query ? <>Showing matches for <strong className="query-emphasis">“{query}”</strong></> : 'Search your documents by name, module, or topic.'}/><p className="result-count">{results.length} {results.length === 1 ? 'document' : 'documents'} found</p>{results.length ? <div className="document-list">{results.map((document) => <DocumentRow key={document.id} document={document}/>)}</div> : <div className="empty-state"><span className="empty-symbol">⌕</span><h3>No matches yet</h3><p>Try a module name, topic, or a few different words.</p></div>}<p className="search-note">Search matches document names, modules, and sections.</p></>
}

type DropdownOption = { value: string; label: string }
function Dropdown({ label, value, options, disabled = false, onChange }: { label: string; value: string; options: DropdownOption[]; disabled?: boolean; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value))
  const selected = options[selectedIndex]
  const menuTop = (rect: DOMRect) => {
    const menuHeight = Math.min(options.length * 40 + 8, 248)
    return rect.bottom + menuHeight + 6 <= window.innerHeight ? rect.bottom + 6 : Math.max(8, rect.top - menuHeight - 6)
  }
  function showMenu() {
    if (disabled) return
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) setPosition({ top: menuTop(rect), left: rect.left, width: rect.width })
    setActive(selectedIndex)
    setOpen(true)
  }
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!rootRef.current?.contains(event.target as Node) && !menuRef.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); triggerRef.current?.focus() } }
    const reposition = () => { const rect = triggerRef.current?.getBoundingClientRect(); if (rect) setPosition({ top: menuTop(rect), left: rect.left, width: rect.width }) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    menuRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true) }
  }, [open, active])
  function keyDown(event: React.KeyboardEvent<HTMLButtonElement | HTMLDivElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) { showMenu(); return }
      setActive((current) => (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!open) showMenu()
      else { onChange(options[active]?.value ?? value); setOpen(false); triggerRef.current?.focus() }
    } else if (event.key === 'Home' && open) { event.preventDefault(); setActive(0) }
    else if (event.key === 'End' && open) { event.preventDefault(); setActive(Math.max(0, options.length - 1)) }
  }
  return <div className="upload-field" ref={rootRef}><span className="upload-field-label" id={`${menuId}-label`}>{label}</span><button ref={triggerRef} type="button" className="upload-dropdown-trigger" disabled={disabled || options.length === 0} aria-labelledby={`${menuId}-label`} aria-haspopup="listbox" aria-expanded={open} aria-controls={menuId} onClick={() => open ? setOpen(false) : showMenu()} onKeyDown={keyDown}><span>{selected?.label ?? 'No options'}</span><svg aria-hidden="true" viewBox="0 0 20 20"><path d="m5 7.5 5 5 5-5"/></svg></button>{open && position && <div ref={menuRef} id={menuId} className="upload-dropdown-menu" role="listbox" aria-labelledby={`${menuId}-label`} style={{ position: 'fixed', top: position.top, left: position.left, width: position.width }} onKeyDown={keyDown}>{options.map((option, index) => <button type="button" key={option.value} data-index={index} role="option" aria-selected={value === option.value} className={`upload-dropdown-option ${index === active ? 'active' : ''}`} onMouseEnter={() => setActive(index)} onClick={() => { onChange(option.value); setOpen(false); triggerRef.current?.focus() }}>{option.label}</button>)}</div>}</div>
}

function UploadDialog({ module, section: initialSection, initialFolderId, initialPart, timetableMode, onClose }: { module?: Module; section?: string; initialFolderId?: string; initialPart?: DocumentPart; timetableMode?: boolean; onClose: () => void }) {
  const { user } = useAuth()
  const availableModules = getWorkspaceModules(user ? userKey(modulesKey, user.id) : modulesKey)
  const [moduleId, setModuleId] = useState(module?.id ?? availableModules[0]?.id ?? '')
  const targetModule = availableModules.find((item) => item.id === moduleId) ?? module
  const [section, setSection] = useState(initialSection ?? targetModule?.sections[0] ?? 'Lectures')
  const [part, setPart] = useState<DocumentPart>(initialPart ?? 'series')
  const [file, setFile] = useState<File | null>(null)
  const [state, setState] = useState<'idle' | 'uploading' | 'processing' | 'done' | 'failed'>('idle')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const heading = timetableMode ? 'Add your timetable' : 'Add study material'
  const sectionFolders = targetModule?.folders.filter((item) => item.id.startsWith(`${targetModule.id}-${section.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`)) ?? []
  const [selectedFolderId, setSelectedFolderId] = useState(initialFolderId ?? '')
  const targetFolderId = sectionFolders.some((item) => item.id === selectedFolderId) ? selectedFolderId : sectionFolders[0]?.id ?? (targetModule ? folderId(targetModule.id, section) : '')
  async function startUpload() {
    if (!file || !user || !targetModule || !targetFolderId) { setError('Choose a valid module folder and sign in.'); setState('failed'); return }
    const allowed = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
    if (!allowed.has(file.type)) { setError('Unsupported type. Choose PDF, PNG, JPG, WebP, DOCX, PPTX, or XLSX.'); setState('failed'); return }
    if (!file.size || file.size > 50 * 1024 * 1024) { setError('File size must be between 1 byte and 50 MB.'); setState('failed'); return }
    setError('')
    try {
      setState('uploading')
      const requestUpload = async () => {
        const data = await invokeDocumentFunction<{ uploadUrl?: string; documentId?: string }>('request-upload', { fileName: file.name, mimeType: file.type, sizeBytes: file.size, moduleId: targetModule.id, section, folderId: targetFolderId, part: section === 'TD' ? part : 'series' }, 'Could not start the upload.')
        if (!data.uploadUrl || !data.documentId) throw new Error('Upload URL was not returned.')
        return { uploadUrl: data.uploadUrl, documentId: data.documentId }
      }
      let request = await requestUpload()
      const put = (url: string) => new Promise<number>((resolve, reject) => {
        const xhr = new XMLHttpRequest(); xhr.open('PUT', url); xhr.setRequestHeader('Content-Type', file.type)
        xhr.upload.onprogress = (event) => { if (event.lengthComputable) setProgress(Math.round(event.loaded / event.total * 100)) }
        xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.status) : reject(Object.assign(new Error(`Storage upload failed (${xhr.status}).`), { status: xhr.status }))
        xhr.onerror = () => reject(new Error('Network error during upload. Check your connection and retry.'))
        xhr.onabort = () => reject(new Error('Upload was interrupted. Retry when you are online.'))
        xhr.send(file)
      })
      try { await put(request.uploadUrl) }
      catch (cause) { if ((cause as { status?: number }).status !== 403) throw cause; request = await requestUpload(); await put(request.uploadUrl) }
      setState('processing')
      const data = await invokeDocumentFunction<{ document?: { status?: string; part?: DocumentPart } }>('confirm-upload', { documentId: request.documentId }, 'Could not confirm the uploaded file.')
      if (!data.document || data.document.status !== 'ready') throw new Error('The uploaded file is not ready yet.')
      setState('done'); notifyDocumentsChanged()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Upload failed. Please retry.'); setState('failed') }
  }
  const busy = state === 'uploading' || state === 'processing'
  const [draggingFile, setDraggingFile] = useState(false)
  const dragDepth = useRef(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (busy) { dragDepth.current = 0; setDraggingFile(false); return }
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files')
    const enter = (event: DragEvent) => { if (!hasFiles(event)) return; event.preventDefault(); dragDepth.current += 1; setDraggingFile(true) }
    const over = (event: DragEvent) => { if (hasFiles(event)) event.preventDefault() }
    const leave = (event: DragEvent) => { if (!hasFiles(event)) return; event.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (dragDepth.current === 0 && event.relatedTarget === null) setDraggingFile(false) }
    const drop = (event: DragEvent) => { if (!hasFiles(event)) return; event.preventDefault(); dragDepth.current = 0; setDraggingFile(false); const dropped = event.dataTransfer?.files?.[0]; if (dropped) { setFile(dropped); setState('idle'); setError('') } }
    const cancel = () => { dragDepth.current = 0; setDraggingFile(false) }
    const cancelOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel() }
    window.addEventListener('dragenter', enter, true); window.addEventListener('dragover', over, true); window.addEventListener('dragleave', leave, true); window.addEventListener('drop', drop, true); window.addEventListener('dragend', cancel, true); window.addEventListener('blur', cancel); document.addEventListener('visibilitychange', cancel); window.addEventListener('keydown', cancelOnEscape, true)
    return () => { window.removeEventListener('dragenter', enter, true); window.removeEventListener('dragover', over, true); window.removeEventListener('dragleave', leave, true); window.removeEventListener('drop', drop, true); window.removeEventListener('dragend', cancel, true); window.removeEventListener('blur', cancel); document.removeEventListener('visibilitychange', cancel); window.removeEventListener('keydown', cancelOnEscape, true) }
  }, [busy])
  const fileSize = file ? file.size < 1024 * 1024 ? `${(file.size / 1024).toFixed(1)} KB` : `${(file.size / (1024 * 1024)).toFixed(1)} MB` : ''
  const moduleOptions = availableModules.map((item) => ({ value: item.id, label: item.name }))
  const sectionOptions = (targetModule?.sections ?? []).map((item) => ({ value: item, label: item }))
  const folderOptions = sectionFolders.map((item) => ({ value: item.id, label: item.label }))
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}><section className="upload-dialog" role="dialog" aria-modal="true" aria-labelledby="upload-title"><div className="dialog-top"><div><p className="eyebrow">{timetableMode ? 'TIMETABLE SETUP' : targetModule?.name ?? 'YOUR LIBRARY'}</p><h2 id="upload-title">{heading}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close"/></button></div><p className="dialog-description">{timetableMode ? 'Choose a PDF or image of your weekly schedule.' : 'Upload one file to your private library. It is backed up only after processing completes.'}</p><div className="upload-file-field"><input ref={fileInputRef} className="upload-file-input" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.pptx,.xlsx" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setState('idle'); setError('') }}/><button className="choose-file-button" type="button" onClick={() => fileInputRef.current?.click()}><Icon name="upload" size={16}/> Choose file</button>{file && <p className="selected-file" title={file.name}><b>{file.name}</b><span>{fileSize}</span></p>}<small className="upload-file-hint">PDF, PNG, JPG, WebP, DOCX, PPTX, XLSX · up to 50 MB</small></div>{!timetableMode && <div className="upload-fields"><Dropdown label="Module" value={moduleId} options={moduleOptions} disabled={Boolean(module)} onChange={(next) => { setModuleId(next); const selected = availableModules.find((item) => item.id === next); setSection(selected?.sections[0] ?? 'Lectures'); setSelectedFolderId(''); setPart('series') }}/><Dropdown label="Type" value={section} options={sectionOptions} onChange={(next) => { setSection(next); setSelectedFolderId(''); setPart('series') }}/><Dropdown label="Folder" value={targetFolderId} options={folderOptions} onChange={setSelectedFolderId}/>{section === 'TD' && <Dropdown label="Series / Solution" value={part} options={[{ value: 'series', label: 'Series' }, { value: 'solution', label: 'Solution' }]} onChange={(value) => setPart(value as DocumentPart)}/>}</div>}{state === 'uploading' && <p>Uploading… {progress}%</p>}{state === 'processing' && <p>Checking storage and confirming backup…</p>}{state === 'done' && <p className="local-info"><span className="sync-dot"/> Saved to your library</p>}{error && <p className="auth-error" role="alert">{error}</p>}<div className="dialog-actions"><button className="quiet-button" onClick={onClose} disabled={busy}>Cancel</button>{state === 'done' ? <button className="primary-button" onClick={onClose}>Done</button> : <button className="primary-button" disabled={!file || busy} onClick={() => void startUpload()}>{state === 'failed' ? 'Retry upload' : busy ? 'Please wait…' : 'Upload'}<Icon name="arrow" size={15}/></button>}</div>{draggingFile && <div className="upload-drag-overlay" aria-live="polite"><span><Icon name="upload" size={28}/><b>Drag your file here</b><small>Drop to choose a file</small></span></div>}</section></div>
}

function ProfilePage() {
  const { user, profile, profileLoading, profileError, refreshProfile } = useAuth()
  const [tab, setTab] = useState<'profile' | 'account'>('profile')
  const [name, setName] = useState(profile?.full_name ?? '')
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [bannerBusy, setBannerBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [avatarPreview, setAvatarPreview] = useState('')
  const [bannerUrl, setBannerUrl] = useState(String(user?.user_metadata.banner_url ?? ''))
  const displayName = name || profile?.full_name || String(user?.user_metadata.full_name ?? user?.email ?? 'Account')
  const initials = displayName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'A'
  useEffect(() => { if (profile?.full_name) setName(profile.full_name) }, [profile?.full_name])
  useEffect(() => { setBannerUrl(String(user?.user_metadata.banner_url ?? '')) }, [user?.id, user?.user_metadata.banner_url])
  async function uploadAsset(file: File, kind: 'avatar' | 'banner') {
    if (!user) return ''
    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `${user.id}/${kind}.${extension}`
    const { data, error: uploadError } = await supabase.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type })
    if (uploadError) throw uploadError
    return `${supabase.storage.from('avatars').getPublicUrl(data.path).data.publicUrl}?v=${Date.now()}`
  }
  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !name.trim()) return
    setBusy(true); setError(''); setMessage('')
    try {
      const avatarUrl = avatarFile ? await uploadAsset(avatarFile, 'avatar') : profile?.avatar_url ?? null
      const { error: updateError } = await supabase.from('profiles').upsert({ id: user.id, email: user.email, full_name: name.trim(), avatar_url: avatarUrl, auth_provider: user.app_metadata.provider ?? 'email', profile_completed: true, updated_at: new Date().toISOString() }, { onConflict: 'id' })
      if (updateError) throw updateError
      await refreshProfile(); setAvatarFile(null); setAvatarPreview(''); setMessage('Profile saved.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save your profile.') }
    finally { setBusy(false) }
  }
  async function saveBanner(file?: File) {
    if (!file || !user) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { setError('Choose a PNG, JPG, or WebP image smaller than 5 MB.'); return }
    setBannerBusy(true); setError(''); setMessage('')
    try {
      const url = await uploadAsset(file, 'banner')
      const { error: metadataError } = await supabase.auth.updateUser({ data: { banner_url: url } })
      if (metadataError) throw metadataError
      setBannerUrl(url); setMessage('Banner saved.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save your banner.') }
    finally { setBannerBusy(false) }
  }
  if (profileLoading) return <div className="empty-state">Loading profile…</div>
<<<<<<< HEAD
  return <><div className="profile-tabs" role="tablist" aria-label="Profile pages"><button role="tab" aria-selected={tab === 'profile'} className={tab === 'profile' ? 'selected' : ''} onClick={() => setTab('profile')}>Profile</button><button role="tab" aria-selected={tab === 'account'} className={tab === 'account' ? 'selected' : ''} onClick={() => setTab('account')}>Account</button></div>{(error || profileError) && <p className="auth-error" role="alert">{error || profileError}</p>}{message && <p className="profile-success" role="status">{message}</p>}{tab === 'profile' ? <section className="profile-page-card"><div className="profile-banner" style={bannerUrl ? { backgroundImage: `url(${bannerUrl})` } : undefined}><label className="profile-banner-action">{bannerBusy ? 'Uploading…' : 'Change banner'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={bannerBusy} onChange={(event) => void saveBanner(event.target.files?.[0])}/></label></div><form className="profile-edit-form" onSubmit={(event) => void saveProfile(event)}><div className="profile-avatar-row"><div className="profile-large-avatar">{avatarPreview || profile?.avatar_url ? <img src={avatarPreview || profile?.avatar_url || ''} alt="Profile avatar"/> : initials}</div><label className="quiet-button profile-avatar-action">Change profile picture<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (file.size > 5 * 1024 * 1024) { setError('Choose an image smaller than 5 MB.'); return } setAvatarFile(file); setAvatarPreview(URL.createObjectURL(file)); setError('') }}/></label></div><label className="profile-input-label">Full name<input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} required/></label><div className="profile-readonly-row"><span>Email</span><b>{user?.email ?? profile?.email ?? '—'}</b><small>{user?.email_confirmed_at ? 'Verified' : 'Not verified'}</small></div><button className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button></form></section> : <div className="profile-account-grid"><section className="profile-account-card"><p className="eyebrow">SIGN-IN METHOD</p><h2>{profile?.auth_provider ?? user?.app_metadata.provider ?? 'Email'}</h2><p>Your account uses the sign-in method shown above.</p></section><section className="profile-account-card"><p className="eyebrow">PASSWORD</p><h2>Manage password</h2><p>Request a secure password reset link for your email address.</p><Link className="quiet-button" to="/auth/forgot">Reset password</Link></section><section className="profile-account-card"><p className="eyebrow">SESSION</p><h2>Signed in</h2><p>{user?.email}</p><button className="quiet-button" onClick={() => void supabase.auth.signOut()}>Sign out</button></section></div>}</>
=======
  return <><div className="profile-tabs" role="tablist" aria-label="Profile pages"><button role="tab" aria-selected={tab === 'profile'} className={tab === 'profile' ? 'selected' : ''} onClick={() => setTab('profile')}>Profile</button><button role="tab" aria-selected={tab === 'account'} className={tab === 'account' ? 'selected' : ''} onClick={() => setTab('account')}>Account</button></div>{(error || profileError) && <p className="auth-error" role="alert">{error || profileError}</p>}{message && <p className="profile-success" role="status">{message}</p>}{tab === 'profile' ? <section className="profile-page-card"><div className="profile-avatar-top"><div className="profile-avatar-row"><div className="profile-large-avatar">{avatarPreview || profile?.avatar_url ? <img src={avatarPreview || profile?.avatar_url || ''} alt="Profile avatar"/> : initials}</div><label className="quiet-button profile-avatar-action">Change profile picture<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (file.size > 5 * 1024 * 1024) { setError('Choose an image smaller than 5 MB.'); return } setAvatarFile(file); setAvatarPreview(URL.createObjectURL(file)); setError('') }}/></label></div></div><div className="profile-banner" style={bannerUrl ? { backgroundImage: `url(${bannerUrl})` } : undefined}><label className="profile-banner-action">{bannerBusy ? 'Uploading…' : 'Change banner'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={bannerBusy} onChange={(event) => void saveBanner(event.target.files?.[0])}/></label></div><form className="profile-edit-form" onSubmit={(event) => void saveProfile(event)}><label className="profile-input-label">Full name<input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} required/></label><div className="profile-readonly-row"><span>Email</span><b>{user?.email ?? profile?.email ?? '—'}</b><small>{user?.email_confirmed_at ? 'Verified' : 'Not verified'}</small></div><button className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button></form></section> : <div className="profile-account-grid"><section className="profile-account-card"><p className="eyebrow">SIGN-IN METHOD</p><h2>{profile?.auth_provider ?? user?.app_metadata.provider ?? 'Email'}</h2><p>Your account uses the sign-in method shown above.</p></section><section className="profile-account-card"><p className="eyebrow">PASSWORD</p><h2>Manage password</h2><p>Request a secure password reset link for your email address.</p><Link className="quiet-button" to="/auth/forgot">Reset password</Link></section><section className="profile-account-card"><p className="eyebrow">SESSION</p><h2>Signed in</h2><p>{user?.email}</p><button className="quiet-button" onClick={() => void supabase.auth.signOut()}>Sign out</button></section></div>}</>
>>>>>>> b91973756f2cc78cd71d6f9ce0fdda982b440e0e
}

function NotFound() { return <div className="not-found"><span className="empty-symbol">404</span><h1>That page isn’t here.</h1><p>Choose a module or head back to your library.</p><Link to="/library" className="primary-button">Open my library <Icon name="arrow" size={15}/></Link></div> }

function RoutedApp() {
  const { user, loading, configured, profile, profileLoading, profileError } = useAuth()
  const location = useLocation()
  const timetableData = useTimetableData()
  const [uploadOpen, setUploadOpen] = useState(false)
  const [, setWorkspaceRevision] = useState(0)
  useEffect(() => {
    if (!user) return
    let active = true
    const refresh = async () => {
      const rows = await listFolders(user.id)
      if (!active) return
      const key = userKey(modulesKey, user.id)
      const current = getWorkspaceModules(key, [])
      if (current.length) {
        const extra: Folder[] = rows.map((row) => ({ id: row.folder_id, label: row.label, detail: 'Empty', kind: row.section === 'Lectures' ? 'chapter' : row.section === 'TD' ? 'series' : 'practical' }))
        localStorage.setItem(key, JSON.stringify(current.map((module) => ({ ...module, folders: [...module.folders.filter((folder) => folder.id.endsWith('-01')), ...extra.filter((folder) => rows.some((row) => row.folder_id === folder.id && row.module_id === module.id))] }))))
        setWorkspaceRevision((revision) => revision + 1)
      }
    }
    void refresh().catch((error: unknown) => console.error('Could not load folders', error))
    const unsubscribe = listenForFolderChanges(() => { void refresh() })
    return () => { active = false; unsubscribe() }
  }, [user, timetableData.loading])
  async function confirmWorkspace(_workspaceModules: Module[], sessions: TimetableSession[]) {
    if (!timetableData.userId) throw new Error('Sign in to save your timetable.')
    const newToken = await saveTimetable(sessions, timetableData.updatedAt)
    const derived = deriveModules(sessions)
    localStorage.setItem(userKey(modulesKey, timetableData.userId), JSON.stringify(derived))
    notifyFoldersChanged()
    timetableData.setSessions(sessions); timetableData.setUpdatedAt(newToken)
    setWorkspaceRevision((revision) => revision + 1)
  }
  const authRoute = location.pathname.startsWith('/auth/')
  if (loading || (user && (profileLoading || timetableData.loading))) return <main className="auth-page"><p>Loading your study space…</p></main>
  if (!configured) return <AuthScreen mode="login"/>
  if (user && profileError) return <main className="auth-page"><section className="auth-card"><h1>Profile could not be loaded</h1><p className="auth-error">{profileError}</p><button className="auth-submit" onClick={() => window.location.reload()}>Try again</button></section></main>
  if (user && !profile?.profile_completed) return <ProfileSetup/>
  if (!user) return <Routes><Route path="/auth/signup" element={<AuthScreen mode="signup"/>}/><Route path="/auth/forgot" element={<AuthScreen mode="forgot"/>}/><Route path="/auth/reset" element={<RecoveryScreen/>}/><Route path="/auth/callback" element={<AuthScreen mode="login"/>}/><Route path="*" element={<AuthScreen mode="login"/>}/></Routes>
  if (authRoute) return <Navigate to="/" replace/>
  const savedModules = user ? getWorkspaceModules(userKey(modulesKey, user.id), []) : undefined
  return <><AppFrame onUpload={() => setUploadOpen(true)}><Routes><Route path="/" element={<HomePage/>}/><Route path="/library" element={<LibraryPage/>}/><Route path="/module/:moduleId" element={<ModulePage/>}/><Route path="/module/:moduleId/folder/:folderId" element={<FolderPage/>}/><Route path="/document/:documentId" element={<DocumentPage/>}/><Route path="/profile" element={<ProfilePage/>}/><Route path="/timetable" element={<TimetablePage data={timetableData}/>}/><Route path="/onboarding/timetable" element={timetableData.loading ? <main className="auth-page">Loading…</main> : timetableData.error ? <main className="auth-page"><p>{timetableData.error}</p><button onClick={() => void timetableData.reload()}>Retry</button></main> : <TimetableSetup onConfirm={confirmWorkspace} existingModules={savedModules} existingSessions={timetableData.sessions}/>}/><Route path="/search" element={<SearchPage/>}/><Route path="*" element={<NotFound/>}/></Routes></AppFrame>{uploadOpen && <UploadDialog onClose={() => setUploadOpen(false)}/>}</>
}

function App() { return <BrowserRouter><AuthProvider><RoutedApp/></AuthProvider></BrowserRouter> }

export default App
