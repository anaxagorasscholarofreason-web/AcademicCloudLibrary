import { useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, PointerEvent as ReactPointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { modules as sampleModules, timetable as sampleTimetable } from '../../data/library'
import type { Folder, Module, TimetableSession } from '../../data/library'

type ProposalModule = { id: string; name: string; code: string }
type ProposalSession = TimetableSession & { id: string }
type SessionPatch = Partial<Omit<ProposalSession, 'id'>>

const days = [
  { value: 'MON', label: 'Monday', short: 'MON', date: '14' },
  { value: 'TUE', label: 'Tuesday', short: 'TUE', date: '15' },
  { value: 'WED', label: 'Wednesday', short: 'WED', date: '16' },
  { value: 'THU', label: 'Thursday', short: 'THU', date: '17' },
  { value: 'FRI', label: 'Friday', short: 'FRI', date: '18' },
  { value: 'SAT', label: 'Saturday', short: 'SAT', date: '19' },
  { value: 'SUN', label: 'Sunday', short: 'SUN', date: '20' },
]

const moduleSymbols = ['∫', 'ϟ', '⌁', '</>', '◇', '◉']
const FIRST_HOUR = 7
const LAST_HOUR = 20
const PIXELS_PER_HOUR = 56
const MIN_CLASS_MINUTES = 30

function slug(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `module-${Date.now()}`
}

function folderId(moduleId: string, section: string) { return `${moduleId}-${section.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-01` }
function parseTime(value: string) { const [hours, minutes] = value.split(':').map(Number); return (hours || 0) * 60 + (minutes || 0) }
function formatTime(minutes: number) { const safe = Math.max(0, Math.min(23 * 60 + 59, minutes)); return `${Math.floor(safe / 60).toString().padStart(2, '0')}:${(safe % 60).toString().padStart(2, '0')}` }

function makeLibrary(proposalModules: ProposalModule[], proposalSessions: ProposalSession[]) {
  const generatedModules: Module[] = proposalModules.map((proposal, index) => {
    const id = slug(proposal.id || proposal.name)
    const sectionNames = [...new Set(proposalSessions.filter((session) => session.moduleId === proposal.id).map((session) => session.type === 'Lecture' ? 'Lectures' : session.type === 'Project' ? 'Projects' : session.type))]
    const sections = sectionNames.length ? sectionNames : ['Lectures', 'TD', 'TP']
    const folders: Folder[] = sections.map((section) => {
      const kind = section === 'Lectures' ? 'chapter' : section === 'TD' ? 'series' : 'practical'
      const label = section === 'Lectures' ? 'Chapter 01' : section === 'TD' ? 'Series 01' : section === 'Projects' ? 'Project 01' : 'TP 01'
      return { id: folderId(id, section), label, detail: 'Empty', kind }
    })
    return {
      id,
      name: proposal.name.trim() || 'New module',
      short: proposal.code.trim() || 'NEW 101',
      instructor: 'From your timetable',
      room: proposalSessions.find((session) => session.moduleId === proposal.id)?.room || 'Room to confirm',
      accent: '#ffffff',
      accentSoft: '#252525',
      symbol: moduleSymbols[index % moduleSymbols.length],
      sections,
      folders,
    }
  })
  const generatedSchedule: TimetableSession[] = proposalSessions
    .filter((session) => generatedModules.some((module) => module.id === slug(session.moduleId)))
    .map((session) => {
      const moduleName = proposalModules.find((module) => module.id === session.moduleId)?.name.trim() || 'New module'
      return {
        title: session.title?.trim() || `${moduleName} ${session.type}`,
        day: session.day,
        date: session.date,
        start: session.start,
        end: session.end,
        module: moduleName,
        type: session.type,
        room: session.room,
        moduleId: slug(session.moduleId),
      }
    })
  return { modules: generatedModules, timetable: generatedSchedule }
}

function startingProposal(existingModules?: Module[], existingSessions?: TimetableSession[]) {
  if (existingModules?.length) {
    return {
      modules: existingModules.map(({ id, name, short }) => ({ id, name, code: short })),
      sessions: (existingSessions ?? []).map((session, index) => ({ ...session, id: `session-${index + 1}` })),
    }
  }
  return {
    modules: sampleModules.map(({ id, name, short }) => ({ id, name, code: short })),
    sessions: sampleTimetable.map((session, index) => ({ ...session, id: `session-${index + 1}` })),
  }
}

type DragMode = 'move' | 'resize-start' | 'resize-end'
type DragSession = {
  id: string
  mode: DragMode
  startX: number
  startY: number
  startMinute: number
  endMinute: number
  dayIndex: number
  moved: boolean
}

function InteractiveTimetable({ sessions, onPatch, onEdit }: { sessions: ProposalSession[]; onPatch: (id: string, patch: SessionPatch) => void; onEdit: (id: string) => void }) {
  const editorRef = useRef<HTMLDivElement>(null)
  const columnsRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragSession | null>(null)
  const draggedClickRef = useRef(false)
  const gridHeight = (LAST_HOUR - FIRST_HOUR) * PIXELS_PER_HOUR

  function startDrag(event: ReactPointerEvent, session: ProposalSession, mode: DragMode) {
    event.preventDefault()
    event.stopPropagation()
    dragRef.current = {
      id: session.id,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      startMinute: parseTime(session.start),
      endMinute: parseTime(session.end),
      dayIndex: Math.max(0, days.findIndex((day) => day.value === session.day)),
      moved: false,
    }
    editorRef.current?.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    const columns = columnsRef.current
    if (!drag || !columns) return
    const deltaX = event.clientX - drag.startX
    const deltaY = event.clientY - drag.startY
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 5) return
    drag.moved = true
    draggedClickRef.current = true
    const dayWidth = columns.getBoundingClientRect().width / days.length
    const dayIndex = Math.max(0, Math.min(days.length - 1, drag.dayIndex + Math.round(deltaX / dayWidth)))
    const deltaMinutes = Math.round((deltaY / PIXELS_PER_HOUR * 60) / 15) * 15
    let startMinute = drag.startMinute
    let endMinute = drag.endMinute
    if (drag.mode === 'move') {
      const duration = drag.endMinute - drag.startMinute
      startMinute = Math.max(FIRST_HOUR * 60, Math.min(LAST_HOUR * 60 - duration, drag.startMinute + deltaMinutes))
      endMinute = startMinute + duration
    } else if (drag.mode === 'resize-start') {
      startMinute = Math.max(FIRST_HOUR * 60, Math.min(drag.endMinute - MIN_CLASS_MINUTES, drag.startMinute + deltaMinutes))
    } else {
      endMinute = Math.min(LAST_HOUR * 60, Math.max(drag.startMinute + MIN_CLASS_MINUTES, drag.endMinute + deltaMinutes))
    }
    onPatch(drag.id, {
      day: days[dayIndex].value,
      date: days[dayIndex].date,
      start: formatTime(startMinute),
      end: formatTime(endMinute),
    })
  }

  function finishDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const didMove = dragRef.current?.moved ?? false
    dragRef.current = null
    if (editorRef.current?.hasPointerCapture(event.pointerId)) editorRef.current.releasePointerCapture(event.pointerId)
    if (didMove) window.setTimeout(() => { draggedClickRef.current = false }, 0)
  }

  function handleBlockClick(id: string) {
    if (draggedClickRef.current) return
    onEdit(id)
  }

  return <div className="editor-scroll" ref={editorRef} onPointerMove={moveDrag} onPointerUp={finishDrag} onPointerCancel={finishDrag}>
    <div className="editor-week">
      <div className="editor-header-row"><div className="editor-time-heading">LOCAL TIME</div>{days.map((day) => <div className="editor-day-heading" key={day.value}><span>{day.short}</span><b>{day.date}</b></div>)}</div>
      <div className="editor-body-row">
        <div className="editor-time-axis">{Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, index) => <span key={index} style={{ top: index * PIXELS_PER_HOUR - 6 }}>{`${(FIRST_HOUR + index).toString().padStart(2, '0')}:00`}</span>)}</div>
        <div className="editor-columns" ref={columnsRef} style={{ height: gridHeight }}>
          {days.map((day) => <div className="editor-day-column" key={day.value} data-day={day.value}/>) }
          {sessions.map((session) => {
            const dayIndex = Math.max(0, days.findIndex((day) => day.value === session.day))
            const start = parseTime(session.start)
            const end = parseTime(session.end)
            const top = Math.max(0, ((start - FIRST_HOUR * 60) / 60) * PIXELS_PER_HOUR)
            const height = Math.max(34, ((end - start) / 60) * PIXELS_PER_HOUR)
            return <article
              key={session.id}
              className="editor-class-block"
              style={{ left: `calc(${(dayIndex / days.length) * 100}% + 4px)`, width: `calc(${100 / days.length}% - 8px)`, top, height }}
              onPointerDown={(event) => startDrag(event, session, 'move')}
              onClick={() => handleBlockClick(session.id)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onEdit(session.id) } }}
              role="button"
              tabIndex={0}
              aria-label={`${session.title || session.module}, ${session.type}, ${session.day} ${session.start} to ${session.end}. Click to edit or drag to move.`}
            >
              <button type="button" className="block-resize-handle resize-start" aria-label="Drag to change start time" onPointerDown={(event) => startDrag(event, session, 'resize-start')} onClick={(event) => event.stopPropagation()}><span/></button>
              <b>{session.title || session.module}</b>
              <span>{session.module} · {session.type}</span>
              <small>{session.start} – {session.end}</small>
              {session.room && <small className="block-room">{session.room}</small>}
              <button type="button" className="block-resize-handle resize-end" aria-label="Drag to change end time" onPointerDown={(event) => startDrag(event, session, 'resize-end')} onClick={(event) => event.stopPropagation()}><span/></button>
            </article>
          })}
        </div>
      </div>
    </div>
  </div>
}

function SessionEditDialog({ session, modules, onClose, onPatch, onRemove }: { session: ProposalSession; modules: ProposalModule[]; onClose: () => void; onPatch: (id: string, patch: SessionPatch) => void; onRemove: (id: string) => void }) {
  function changeModule(moduleId: string) {
    const selected = modules.find((module) => module.id === moduleId)
    onPatch(session.id, { moduleId, module: selected?.name ?? session.module })
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="schedule-dialog" role="dialog" aria-modal="true" aria-labelledby="session-dialog-title">
    <header className="schedule-dialog-heading"><div><p className="eyebrow">EDIT CLASS</p><h2 id="session-dialog-title">Class details</h2></div><button className="icon-button" onClick={onClose} aria-label="Close">×</button></header>
    <div className="schedule-edit-grid">
      <label className="schedule-edit-wide">Class name<input autoFocus value={session.title ?? ''} placeholder={`${session.module} ${session.type}`} onChange={(event) => onPatch(session.id, { title: event.target.value })}/></label>
      <label className="schedule-edit-wide">Module<select value={session.moduleId} onChange={(event) => changeModule(event.target.value)}>{modules.map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}</select></label>
      <label>Class type<select value={session.type} onChange={(event) => onPatch(session.id, { type: event.target.value })}>{['Lecture', 'TD', 'TP', 'Project'].map((type) => <option key={type}>{type}</option>)}</select></label>
      <label>Day<select value={session.day} onChange={(event) => { const day = days.find((item) => item.value === event.target.value); onPatch(session.id, { day: event.target.value, date: day?.date ?? session.date }) }}>{days.map((day) => <option value={day.value} key={day.value}>{day.label}</option>)}</select></label>
      <label>Starts<input type="time" value={session.start} onChange={(event) => onPatch(session.id, { start: event.target.value })}/></label>
      <label>Ends<input type="time" value={session.end} onChange={(event) => onPatch(session.id, { end: event.target.value })}/></label>
      <label className="schedule-edit-wide">Room or building<input value={session.room} placeholder="Room or building" onChange={(event) => onPatch(session.id, { room: event.target.value })}/></label>
    </div>
    <footer className="schedule-dialog-actions"><button className="remove-class-action" onClick={() => onRemove(session.id)}>Remove class</button><button className="primary-button" onClick={onClose}>Done</button></footer>
  </section></div>
}

export function TimetableSetup({ onConfirm, existingModules, existingSessions }: { onConfirm: (modules: Module[], sessions: TimetableSession[]) => void; existingModules?: Module[]; existingSessions?: TimetableSession[] }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const hasExisting = Boolean(existingModules?.length)
  const [step, setStep] = useState<'upload' | 'review' | 'complete'>('upload')
  const [fileName, setFileName] = useState('')
  const [fileError, setFileError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null)
  const [manageModulesOpen, setManageModulesOpen] = useState(false)
  const [proposal, setProposal] = useState(() => startingProposal(existingModules, existingSessions))

  function beginReview(name = 'Sample timetable.pdf') {
    setFileName(name)
    setFileError('')
    setProposal(startingProposal(existingModules, existingSessions))
    setStep('review')
  }

  function acceptFile(file?: File) {
    if (!file) return
    if (file.size > 20 * 1024 * 1024) {
      setFileError('That file is over 20 MB. Choose a smaller PDF or image.')
      return
    }
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    if (!isPdf && !file.type.startsWith('image/')) {
      setFileError('Choose a PDF or image file to continue.')
      return
    }
    beginReview(file.name)
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    acceptFile(event.target.files?.[0])
    event.target.value = ''
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    acceptFile(event.dataTransfer.files[0])
  }

  function updateModule(id: string, field: 'name' | 'code', value: string) {
    setProposal((current) => {
      const modules = current.modules.map((module) => module.id === id ? { ...module, [field]: value } : module)
      const updatedName = modules.find((module) => module.id === id)?.name
      const sessions = field === 'name' ? current.sessions.map((session) => session.moduleId === id ? { ...session, module: updatedName ?? session.module } : session) : current.sessions
      return { modules, sessions }
    })
  }

  function removeModule(id: string) {
    setProposal((current) => ({ modules: current.modules.filter((module) => module.id !== id), sessions: current.sessions.filter((session) => session.moduleId !== id) }))
  }

  function addModule() {
    const id = `new-${Date.now()}`
    setProposal((current) => ({ ...current, modules: [...current.modules, { id, name: '', code: '' }] }))
  }

  function updateSession(id: string, patch: SessionPatch) {
    setProposal((current) => ({ ...current, sessions: current.sessions.map((session) => session.id === id ? { ...session, ...patch } : session) }))
  }

  function addSession() {
    const module = proposal.modules.find((item) => item.name.trim())
    if (!module) {
      setManageModulesOpen(true)
      return
    }
    const id = `session-${Date.now()}`
    setProposal((current) => ({ ...current, sessions: [...current.sessions, { id, title: '', day: 'MON', date: days[0].date, start: '08:30', end: '09:30', module: module.name, moduleId: module.id, type: 'TD', room: '' }] }))
    setEditingSessionId(id)
  }

  function removeSession(id: string) {
    setProposal((current) => ({ ...current, sessions: current.sessions.filter((session) => session.id !== id) }))
    setEditingSessionId(null)
  }

  function confirmStructure() {
    const validModules = proposal.modules.filter((module) => module.name.trim())
    const validIds = new Set(validModules.map((module) => module.id))
    const validSessions = proposal.sessions.filter((session) => validIds.has(session.moduleId))
    const generated = makeLibrary(validModules, validSessions)
    onConfirm(generated.modules, generated.timetable)
    setProposal({ modules: validModules, sessions: validSessions })
    setStep('complete')
  }

  const editingSession = proposal.sessions.find((session) => session.id === editingSessionId)

  return <section className="setup-page">
    <div className="breadcrumbs"><Link to="/">Home</Link><span>/</span><Link to="/timetable">Timetable</Link><span>/</span><span>Set up library</span></div>
    <div className="setup-intro"><p className="eyebrow">BUILD YOUR STUDY SPACE</p><h1>{step === 'upload' ? hasExisting ? 'Update your study structure.' : 'Start with your timetable.' : step === 'review' ? 'Review your timetable.' : 'Your library is ready.'}</h1><p>{step === 'upload' ? hasExisting ? 'Your current structure stays in place until you review and confirm your edits.' : 'We’ll use your weekly schedule to suggest a starting structure for your academic library.' : step === 'review' ? 'Compare this weekly view with your timetable. Drag a class to move it, resize its edges, or select it to edit details.' : 'Your confirmed modules and folders are now ready to explore.'}</p></div>
    <div className="setup-steps" aria-label="Setup progress"><div className={step === 'upload' ? 'current' : 'done'}><span>{step === 'upload' ? '01' : '✓'}</span><b>Choose timetable</b></div><i/><div className={step === 'review' ? 'current' : step === 'complete' ? 'done' : ''}><span>{step === 'complete' ? '✓' : '02'}</span><b>Review proposal</b></div><i/><div className={step === 'complete' ? 'current done' : ''}><span>{step === 'complete' ? '✓' : '03'}</span><b>Build library</b></div></div>

    {step === 'upload' && <div className="setup-upload-card"><div className="setup-card-heading"><span className="setup-icon">⌁</span><div><h2>{hasExisting ? 'Review your current structure' : 'Upload your weekly schedule'}</h2><p>PDF or image · maximum 20 MB</p></div></div><label className={`setup-dropzone ${dragging ? 'dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={handleDrop}><input ref={fileInput} type="file" accept="application/pdf,image/*,.pdf" onChange={handleFile}/><span className="setup-upload-symbol">↑</span><b>Drop your timetable here</b><span>or <em>browse files</em> on your device</span><small>PDF, JPG, PNG, or WEBP</small></label>{fileError && <p className="setup-error" role="alert">{fileError}</p>}<div className="setup-privacy"><span className="info-mark">i</span><p>Your file is only selected in this browser. This prototype doesn’t upload it or analyze its contents.</p></div><div className="setup-upload-actions"><button className="quiet-button" onClick={() => beginReview(hasExisting ? 'Current saved timetable' : 'Sample timetable.pdf')}>{hasExisting ? 'Review current structure' : 'Try with a sample timetable'}</button><Link className="setup-skip" to="/library">Skip for now</Link></div></div>}

    {step === 'review' && <div className="proposal-area">
      <div className="proposal-notice"><span className="proposal-spark">✦</span><div><b>{hasExisting ? 'Recognition not connected' : 'Sample recognition proposal'}</b><p>{hasExisting ? `The selected file (“${fileName}”) wasn't analyzed. The proposal below is your currently saved structure; edit it, then approve to replace the current version.` : `${fileName} is selected. Recognition isn’t connected yet, so these example sessions weren’t read from your file. Review and edit them to preview the setup.`}</p></div><button className="change-file" onClick={() => setStep('upload')}>Change file</button></div>
      <div className="editor-toolbar"><div><b>{proposal.sessions.length} classes</b><span> · </span><span>{proposal.modules.length} modules</span></div><div className="editor-toolbar-actions"><button className="quiet-button" onClick={() => setManageModulesOpen(true)}>Manage modules</button><button className="primary-button" disabled={!proposal.modules.some((module) => module.name.trim())} onClick={addSession}>＋ Add class</button></div></div>
      <InteractiveTimetable sessions={proposal.sessions} onPatch={updateSession} onEdit={setEditingSessionId}/>
      <div className="timetable-help"><span>↕</span> Drag a class to move it. Pull the top or bottom edge to change its time. Select a class to edit details.</div>
      <footer className="approve-bar"><div><b>Review before approving</b><span>Your changes create the modules and sections in your library.</span></div><button className="primary-button approve-button" disabled={!proposal.modules.some((module) => module.name.trim())} onClick={confirmStructure}>Approve timetable <span>→</span></button></footer>
    </div>}

    {step === 'complete' && <div className="setup-complete"><div className="complete-mark">✓</div><p className="eyebrow">TIMETABLE APPROVED</p><h2>Your academic library is ready.</h2><p className="complete-copy">We created {proposal.modules.length} modules with sections based on your class types. Empty folders are ready for your notes.</p><div className="complete-module-list">{proposal.modules.map((module, index) => <div key={module.id}><span className="proposal-color">{moduleSymbols[index % moduleSymbols.length]}</span><b>{module.name}</b><span>{[...new Set(proposal.sessions.filter((session) => session.moduleId === module.id).map((session) => session.type === 'Lecture' ? 'Lectures' : session.type === 'Project' ? 'Projects' : session.type))].join(' · ') || 'Lectures · TD · TP'}</span></div>)}</div><div className="setup-complete-actions"><Link className="primary-button" to="/library">Open my library <span>→</span></Link><Link className="quiet-button" to="/timetable">View timetable</Link></div></div>}

    {editingSession && <SessionEditDialog session={editingSession} modules={proposal.modules.filter((module) => module.name.trim())} onClose={() => setEditingSessionId(null)} onPatch={updateSession} onRemove={removeSession}/>}
    {manageModulesOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setManageModulesOpen(false) }}><section className="schedule-dialog modules-dialog" role="dialog" aria-modal="true" aria-labelledby="modules-dialog-title"><header className="schedule-dialog-heading"><div><p className="eyebrow">TIMETABLE STRUCTURE</p><h2 id="modules-dialog-title">Manage modules</h2></div><button className="icon-button" onClick={() => setManageModulesOpen(false)} aria-label="Close">×</button></header><div className="module-manage-list">{proposal.modules.map((module, index) => <div className="module-manage-row" key={module.id}><span className="manage-symbol">{moduleSymbols[index % moduleSymbols.length]}</span><label>Module name<input value={module.name} placeholder="e.g. Calculus" onChange={(event) => updateModule(module.id, 'name', event.target.value)}/></label><label>Course code<input value={module.code} placeholder="MAT 204" onChange={(event) => updateModule(module.id, 'code', event.target.value)}/></label><button className="remove-module" aria-label={`Remove ${module.name || 'module'}`} onClick={() => removeModule(module.id)}>×</button></div>)}</div><div className="module-dialog-actions"><button className="quiet-button" onClick={addModule}>＋ Add module</button><button className="primary-button" onClick={() => setManageModulesOpen(false)}>Done</button></div></section></div>}
  </section>
}
