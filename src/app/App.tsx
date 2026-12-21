import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { documents, modules } from '../data/library'
import type { Folder, Module, StudyDocument, TimetableSession } from '../data/library'
import { TimetableSetup } from '../features/timetable/TimetableSetup'
import { AuthProvider, useAuth } from '../auth/AuthContext'
import { AuthScreen, ProfileSetup, RecoveryScreen } from '../auth/AuthScreens'
import { deriveModules, loadTimetable, saveTimetable } from '../features/timetable/timetablePersistence'
import { TIMETABLE_FIRST_HOUR, TIMETABLE_LAST_HOUR, TIMETABLE_PIXELS_PER_HOUR, TIMETABLE_PIXELS_PER_MINUTE, timetableMinutes } from '../features/timetable/timeGeometry'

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

function getWorkspaceDocuments(storageKey = modulesKey): StudyDocument[] {
  if (localStorage.getItem(storageKey)) return []
  const activeIds = new Set(getWorkspaceModules(storageKey).map((module) => module.id))
  return documents.filter((document) => activeIds.has(document.moduleId))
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
    plus: <><path d="M12 5v14M5 12h14"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
  }
  return <svg {...common}>{paths[name] ?? paths.file}</svg>
}

function getModule(id?: string, storageKey = modulesKey) { return getWorkspaceModules(storageKey).find((module) => module.id === id) }
function getFolder(module: Module, folderId?: string) { return module.folders.find((folder) => folder.id === folderId) }
function getDocumentsForModule(moduleId: string, storageKey = modulesKey) { return getWorkspaceDocuments(storageKey).filter((document) => document.moduleId === moduleId) }
function getFolderDetail(folderId: string) {
  const count = documents.filter((document) => document.folderId === folderId).length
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
        <div className="sidebar-bottom"><div className="sync-note"><span className="sync-dot"/> Prototype mode</div><div className="profile">{profile?.avatar_url ? <img className="avatar" src={profile.avatar_url} alt=""/> : <span className="avatar">{initials}</span>}<span><b>{identityName}</b><small>{user?.email ?? 'Signed in'}</small></span><span className="profile-more">···</span></div></div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="mobile-brand"><span className="brand-mark">A</span><b>Study Library</b></div>
          <form className="search-box" onSubmit={submitSearch}>
            <Icon name="search" size={17}/><input aria-label="Search your library" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your library..."/><kbd>↵</kbd>
          </form>
          <div className="top-actions"><span className="cloud-status"><span className={localStorage.getItem(storageKey) ? 'sync-dot' : 'preview-dot'}/>{localStorage.getItem(storageKey) ? 'Structure saved' : 'Preview data'}</span><button className="icon-button mobile-upload" aria-label="Upload a document" onClick={onUpload}><Icon name="plus"/></button><span className="avatar avatar-small" aria-label={identityName}>{profile?.avatar_url ? <img src={profile.avatar_url} alt=""/> : initials}</span></div>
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
  const { user } = useAuth(); const storageKey = user ? userKey(modulesKey, user.id) : modulesKey
  const count = getDocumentsForModule(module.id, storageKey).length
  return <Link to={`/module/${module.id}`} className="module-card">
    <div className="module-card-top"><span className="module-symbol">{module.symbol}</span><span className="card-arrow"><Icon name="arrow" size={16}/></span></div>
    <div className="module-card-copy"><h3>{module.name}</h3><p>{count} documents <span>·</span> {module.sections.length} sections</p></div>
  </Link>
}

function DocumentRow({ document }: { document: StudyDocument }) {
  const { user } = useAuth(); const module = getModule(document.moduleId, user ? userKey(modulesKey, user.id) : modulesKey)!
  return <Link to={`/document/${document.id}`} className="document-row">
    <span className={`file-icon ${document.kind === 'Photo set' ? 'photo-file' : ''}`}><Icon name="file" size={19}/></span>
    <span className="document-main"><b>{document.title}</b><small>{module.name} <span>·</span> {document.section}</small></span>
    <span className="document-kind">{document.kind}</span><span className="document-date">{document.updated}</span><span className="row-arrow"><Icon name="arrow" size={15}/></span>
  </Link>
}

function HomePage() {
  const { profile, user, profileLoading } = useAuth()
  const storageKey = user ? userKey(modulesKey, user.id) : modulesKey
  const firstName = (profile?.full_name || String(user?.user_metadata.full_name ?? user?.user_metadata.name ?? user?.email ?? 'there')).trim().split(/\s+/)[0] || 'there'
  const recent = [...getWorkspaceDocuments(storageKey)].slice(0, 4)
  return <>
    <section className="welcome-panel">
      <div className="welcome-orbit orbit-one"/><div className="welcome-orbit orbit-two"/>
      <div className="welcome-copy"><p className="eyebrow">YOUR STUDY SPACE</p><h1>{profileLoading ? 'Loading your profile' : `Welcome, ${firstName}`}<span>.</span></h1><p>Your notes are right where you left them. Keep your momentum going.</p><Link className="text-link" to="/library">Explore your library <Icon name="arrow" size={15}/></Link></div>
      <div className="welcome-art" aria-hidden="true"><div className="art-back-sheet"/><div className="art-paper"><span/><span/><span/><i>∫</i></div><div className="art-badge"><Icon name="file" size={16}/><span>8 pages</span></div></div>
    </section>
    <div className="content-section modules-section"><div className="section-title-row"><div><p className="eyebrow">YOUR SEMESTER</p><h2>Pick a module</h2></div><Link className="subtle-link" to="/library">All modules <Icon name="arrow" size={15}/></Link></div><div className="module-grid">{getWorkspaceModules(storageKey).map((module) => <ModuleCard key={module.id} module={module}/>)}</div></div>
    <div className="content-section recent-section"><div className="section-title-row"><div><p className="eyebrow">RECENTLY ADDED</p><h2>Continue where you left off</h2></div><Link className="subtle-link" to="/library">View all <Icon name="arrow" size={15}/></Link></div><div className="document-list">{recent.map((document) => <DocumentRow key={document.id} document={document}/>)}</div></div>
  </>
}

function LibraryPage() {
  const { user } = useAuth(); const storageKey = user ? userKey(modulesKey, user.id) : modulesKey
  const [filter, setFilter] = useState('')
  const workspaceModules = getWorkspaceModules(storageKey)
  const filtered = workspaceModules.filter((module) => module.name.toLowerCase().includes(filter.toLowerCase()))
  const sectionCount = workspaceModules.reduce((total, module) => total + module.sections.length, 0)
  return <><SectionHeading eyebrow="YOUR STUDY SPACE" title="My library" description="A home for everything you learn, organized by module." action={<label className="library-filter"><Icon name="search" size={16}/><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter modules"/></label>}/><div className="library-overview"><div><strong>{workspaceModules.length.toString().padStart(2, '0')}</strong><span>modules</span></div><div><strong>{sectionCount.toString().padStart(2, '0')}</strong><span>sections</span></div><div><strong>{getWorkspaceDocuments(storageKey).length.toString().padStart(2, '0')}</strong><span>documents</span></div><div className="overview-note"><span className="preview-dot"/> {localStorage.getItem(storageKey) ? 'Your structure' : 'Sample content'}</div></div><div className="module-grid library-grid">{filtered.map((module) => <ModuleCard key={module.id} module={module}/>)}</div>{filtered.length === 0 && <div className="empty-state"><span className="empty-symbol">⌕</span><h3>No modules found</h3><p>Try a different name or course code.</p></div>}<div className="library-footnote"><span className="info-mark">i</span><span>Modules are organized from your academic structure. You can keep sections empty and add material whenever you're ready.</span></div></>
}

function FolderCard({ folder, module }: { folder: Folder; module: Module }) {
  const symbol = folder.kind === 'chapter' ? '▤' : folder.kind === 'series' ? '≋' : '⌁'
  return <Link className="folder-card" to={`/module/${module.id}/folder/${folder.id}`}><span className="folder-icon">{symbol}</span><span className="folder-copy"><b>{folder.label}</b><small>{getFolderDetail(folder.id)}</small></span><Icon name="arrow" size={15}/></Link>
}

function ModulePage() {
  const { moduleId } = useParams()
  const { user } = useAuth(); const storageKey = user ? userKey(modulesKey, user.id) : modulesKey
  const module = getModule(moduleId, storageKey)
  const [selectedSections, setSelectedSections] = useState<Record<string, string>>({})
  const sectionKey = moduleId ?? ''
  const section = selectedSections[sectionKey] ?? module?.sections[0] ?? 'Lectures'
  const setSection = (value: string) => setSelectedSections((current) => ({ ...current, [sectionKey]: value }))
  const [showUpload, setShowUpload] = useState(false)
  if (!module) return <NotFound/>
  const folders = module.folders.filter((folder) => section === 'Lectures' ? folder.kind === 'chapter' : section === 'TD' ? folder.kind === 'series' : folder.kind === 'practical')
  const sectionDocs = documents.filter((document) => document.moduleId === module.id && document.section === section)
  return <>
    <div className="breadcrumbs"><Link to="/library">My library</Link><span>/</span><span>{module.name}</span></div>
    <section className="module-hero"><div className="module-hero-copy"><p className="eyebrow">SEMESTER 1</p><h1>{module.name}</h1><p>{module.instructor} <span>·</span> {module.room}</p></div><button className="primary-button" onClick={() => setShowUpload(true)}><Icon name="plus" size={17}/> Add material</button></section>
    <div className="section-tabs" role="tablist" aria-label={`${module.name} sections`}>{module.sections.map((item) => <button key={item} role="tab" aria-selected={section === item} className={section === item ? 'selected' : ''} onClick={() => setSection(item)}>{item}<span>{item === 'Lectures' ? module.folders.filter((folder) => folder.kind === 'chapter').length : item === 'TD' ? module.folders.filter((folder) => folder.kind === 'series').length : module.folders.filter((folder) => folder.kind === 'practical').length}</span></button>)}</div>
    <div className="section-title-row folder-heading"><div><p className="eyebrow">{section.toUpperCase()} MATERIAL</p><h2>{section === 'Lectures' ? 'Chapters' : section === 'TD' ? 'Problem series' : section === 'Projects' ? 'Projects' : 'Practical work'}</h2></div><button className="quiet-button" onClick={() => setShowUpload(true)}><Icon name="plus" size={16}/> Add {section === 'TD' ? 'series' : section === 'Lectures' ? 'chapter' : section === 'Projects' ? 'project' : 'TP'}</button></div>
    <div className="folder-grid">{folders.map((folder) => <FolderCard key={folder.id} folder={folder} module={module}/>)}</div>
    <div className="section-title-row documents-heading"><div><p className="eyebrow">IN THIS SECTION</p><h2>Recent documents</h2></div><button className="quiet-button" onClick={() => setShowUpload(true)}><Icon name="upload" size={15}/> Upload</button></div>
    {sectionDocs.length ? <div className="document-list">{sectionDocs.map((document) => <DocumentRow key={document.id} document={document}/>)}</div> : <div className="inline-empty"><span className="empty-symbol">▤</span><p>No documents here yet. Add your first {section.toLowerCase()} notes when you’re ready.</p><button className="text-link" onClick={() => setShowUpload(true)}>Add a document <Icon name="arrow" size={15}/></button></div>}
    {showUpload && <UploadDialog module={module} onClose={() => setShowUpload(false)}/>}
  </>
}

function FolderPage() {
  const { moduleId, folderId } = useParams()
  const { user } = useAuth(); const module = getModule(moduleId, user ? userKey(modulesKey, user.id) : modulesKey)
  if (!module) return <NotFound/>
  const folder = getFolder(module, folderId)
  if (!folder) return <NotFound/>
  const folderDocs = documents.filter((document) => document.folderId === folder.id)
  return <><div className="breadcrumbs"><Link to="/library">My library</Link><span>/</span><Link to={`/module/${module.id}`}>{module.name}</Link><span>/</span><span>{folder.label}</span></div><SectionHeading eyebrow={folder.kind.toUpperCase()} title={folder.label} description={`${module.name} · ${getFolderDetail(folder.id)}`}/><div className="section-title-row documents-heading"><div><p className="eyebrow">YOUR MATERIAL</p><h2>Documents</h2></div><Link to={`/module/${module.id}`} className="quiet-button"><Icon name="back" size={15}/> Back to module</Link></div>{folderDocs.length ? <div className="document-list">{folderDocs.map((document) => <DocumentRow key={document.id} document={document}/>)}</div> : <div className="inline-empty"><span className="empty-symbol">▤</span><p>This folder is ready for your notes.</p></div>}</>
}

function DocumentPage() {
  const { documentId } = useParams()
  const { user } = useAuth(); const storageKey = user ? userKey(modulesKey, user.id) : modulesKey
  const document = getWorkspaceDocuments(storageKey).find((item) => item.id === documentId)
  if (!document) return <NotFound/>
  const module = getModule(document.moduleId, storageKey)
  if (!module) return <NotFound/>
  const folder = getFolder(module, document.folderId)
  if (!folder) return <NotFound/>
  return <><div className="breadcrumbs"><Link to="/library">My library</Link><span>/</span><Link to={`/module/${module.id}`}>{module.name}</Link><span>/</span><Link to={`/module/${module.id}/folder/${folder.id}`}>{folder.label}</Link><span>/</span><span>{document.title}</span></div><div className="document-header"><div><p className="eyebrow">{document.section.toUpperCase()}</p><h1>{document.title}</h1><p>{document.kind} <span>·</span> {document.pages} pages <span>·</span> Added {document.updated}</p></div><Link className="quiet-button" to={`/module/${module.id}/folder/${folder.id}`}><Icon name="back" size={15}/> Back</Link></div><div className="preview-layout"><div className="preview-page"><div className="preview-toolbar"><span><Icon name="file" size={15}/> {document.title}</span><span>Page 1 of {document.pages} <span className="preview-zoom">− &nbsp; 100% &nbsp; +</span></span></div><div className="paper-preview"><div className="paper-topline">{module.name.toUpperCase()}</div><h2>{document.title}</h2><p className="paper-subtitle">{document.section} · Semester 1</p><div className="paper-rule"/><p>{document.description}</p><div className="paper-formula">{module.id === 'calculus' ? 'lim  f(x) = L' : module.id === 'physics' ? 'T = 2π √(L / g)' : module.id === 'electronics' ? 'Σ Iᵢ = 0   ·   Σ Vᵢ = 0' : 'T(n) = O(n log n)'}</div><div className="paper-lines"><i/><i/><i/><i/><i/><i/></div><div className="paper-note">Class notes · {document.updated}</div></div></div><aside className="document-info"><p className="eyebrow">DOCUMENT DETAILS</p><h3>About this material</h3><p>{document.description}</p><div className="detail-divider"/><dl><dt>Module</dt><dd>{module.name}</dd><dt>Section</dt><dd>{document.section}</dd><dt>Folder</dt><dd>{folder.label}</dd><dt>Format</dt><dd>{document.kind}</dd><dt>Pages</dt><dd>{document.pages}</dd></dl><div className="local-info"><span className="preview-dot"/> Sample preview</div></aside></div></>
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
  const location = useLocation()
  const query = new URLSearchParams(location.search).get('q') ?? ''
  const results = useMemo(() => { const needle = query.toLowerCase(); return getWorkspaceDocuments(storageKey).filter((document) => `${document.title} ${document.description} ${getModule(document.moduleId, storageKey)?.name} ${document.section}`.toLowerCase().includes(needle)) }, [query, storageKey])
  return <><div className="breadcrumbs"><Link to="/">Home</Link><span>/</span><span>Search</span></div><SectionHeading eyebrow="LIBRARY SEARCH" title="Search results" description={query ? <>Showing matches for <strong className="query-emphasis">“{query}”</strong></> : 'Search your documents by name, module, or topic.'}/><p className="result-count">{results.length} {results.length === 1 ? 'document' : 'documents'} found</p>{results.length ? <div className="document-list">{results.map((document) => <DocumentRow key={document.id} document={document}/>)}</div> : <div className="empty-state"><span className="empty-symbol">⌕</span><h3>No matches yet</h3><p>Try a module name, topic, or a few different words.</p></div>}<p className="search-note">Content search is using sample document descriptions in this prototype.</p></>
}

function UploadDialog({ module, timetableMode, onClose }: { module?: Module; timetableMode?: boolean; onClose: () => void }) {
  const [fileName, setFileName] = useState('')
  const [notice, setNotice] = useState(false)
  const heading = timetableMode ? 'Add your timetable' : 'Add study material'
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="upload-dialog" role="dialog" aria-modal="true" aria-labelledby="upload-title"><div className="dialog-top"><div><p className="eyebrow">{timetableMode ? 'TIMETABLE SETUP' : module?.name ?? 'YOUR LIBRARY'}</p><h2 id="upload-title">{heading}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close"/></button></div><p className="dialog-description">{timetableMode ? 'Choose a PDF or image of your weekly schedule. You’ll be able to review it before anything is organized.' : 'Choose a PDF or add photos of your notes. Your material stays on this device in this prototype.'}</p><label className="dropzone"><input type="file" accept={timetableMode ? 'application/pdf,image/*' : 'application/pdf,image/*'} multiple={!timetableMode} onChange={(event) => { const files = [...(event.target.files ?? [])]; setFileName(files.length > 1 ? `${files.length} photos selected` : files[0]?.name ?? '') }}/><span className="drop-icon"><Icon name="upload" size={20}/></span><b>{fileName || 'Drop a file here or browse'}</b><small>{timetableMode ? 'PDF or image · up to 20 MB' : 'PDF or images · PDF recommended for clear notes'}</small><span className="browse-button">Browse files</span></label>{!timetableMode && <div className="suggestion-row"><span>✦</span><p><b>PDF works best</b><small>One tidy file is easier to browse and review.</small></p></div>}<div className="dialog-actions"><button className="quiet-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={!fileName} onClick={() => setNotice(true)}>{notice ? 'Ready for prototype review' : 'Continue'}<Icon name="arrow" size={15}/></button></div>{notice && <p className="prototype-notice">This is a clickable prototype; files aren’t saved yet.</p>}</section></div>
}

function NotFound() { return <div className="not-found"><span className="empty-symbol">404</span><h1>That page isn’t here.</h1><p>Choose a module or head back to your library.</p><Link to="/library" className="primary-button">Open my library <Icon name="arrow" size={15}/></Link></div> }

function RoutedApp() {
  const { user, loading, configured, profile, profileLoading, profileError } = useAuth()
  const location = useLocation()
  const timetableData = useTimetableData()
  const [uploadOpen, setUploadOpen] = useState(false)
  const [, setWorkspaceRevision] = useState(0)
  async function confirmWorkspace(_workspaceModules: Module[], sessions: TimetableSession[]) {
    if (!timetableData.userId) throw new Error('Sign in to save your timetable.')
    const newToken = await saveTimetable(sessions, timetableData.updatedAt)
    const derived = deriveModules(sessions)
    localStorage.setItem(userKey(modulesKey, timetableData.userId), JSON.stringify(derived))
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
  return <><AppFrame onUpload={() => setUploadOpen(true)}><Routes><Route path="/" element={<HomePage/>}/><Route path="/library" element={<LibraryPage/>}/><Route path="/module/:moduleId" element={<ModulePage/>}/><Route path="/module/:moduleId/folder/:folderId" element={<FolderPage/>}/><Route path="/document/:documentId" element={<DocumentPage/>}/><Route path="/timetable" element={<TimetablePage data={timetableData}/>}/><Route path="/onboarding/timetable" element={timetableData.loading ? <main className="auth-page">Loading…</main> : timetableData.error ? <main className="auth-page"><p>{timetableData.error}</p><button onClick={() => void timetableData.reload()}>Retry</button></main> : <TimetableSetup onConfirm={confirmWorkspace} existingModules={savedModules} existingSessions={timetableData.sessions}/>}/><Route path="/search" element={<SearchPage/>}/><Route path="*" element={<NotFound/>}/></Routes></AppFrame>{uploadOpen && <UploadDialog onClose={() => setUploadOpen(false)}/>}</>
}

function App() { return <BrowserRouter><AuthProvider><RoutedApp/></AuthProvider></BrowserRouter> }

export default App
