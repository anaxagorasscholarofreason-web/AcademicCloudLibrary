import { useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { modules as sampleModules, timetable as sampleTimetable } from '../../data/library'
import type { Folder, Module, TimetableSession } from '../../data/library'

type ProposalModule = { id: string; name: string; code: string }
type ProposalSession = TimetableSession & { id: string }

const days = [
  { value: 'MON', label: 'Monday', date: '14' },
  { value: 'TUE', label: 'Tuesday', date: '15' },
  { value: 'WED', label: 'Wednesday', date: '16' },
  { value: 'THU', label: 'Thursday', date: '17' },
  { value: 'FRI', label: 'Friday', date: '18' },
  { value: 'SAT', label: 'Saturday', date: '19' },
  { value: 'SUN', label: 'Sunday', date: '20' },
]

const colors = [
  { accent: '#b9a5ff', soft: '#322a4c', symbol: '∫' },
  { accent: '#83d9c6', soft: '#203d3a', symbol: 'ϟ' },
  { accent: '#f4b47f', soft: '#47372d', symbol: '⌁' },
  { accent: '#f28fa6', soft: '#492e3d', symbol: '✳' },
  { accent: '#8cb8f5', soft: '#24344d', symbol: '◇' },
  { accent: '#e8cb79', soft: '#403a27', symbol: '◉' },
]

function slug(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `module-${Date.now()}`
}

function folderId(moduleId: string, section: string) { return `${moduleId}-${section.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-01` }

function makeLibrary(proposalModules: ProposalModule[], proposalSessions: ProposalSession[]) {
  const generatedModules: Module[] = proposalModules.map((proposal, index) => {
    const id = slug(proposal.id || proposal.name)
    const color = colors[index % colors.length]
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
      accent: color.accent,
      accentSoft: color.soft,
      symbol: color.symbol,
      sections,
      folders,
    }
  })
  const generatedSchedule: TimetableSession[] = proposalSessions
    .filter((session) => generatedModules.some((module) => module.id === slug(session.moduleId)))
    .map((session) => ({
      day: session.day,
      date: session.date,
      start: session.start,
      end: session.end,
      module: proposalModules.find((module) => module.id === session.moduleId)?.name.trim() || 'New module',
      type: session.type,
      room: session.room,
      moduleId: slug(session.moduleId),
    }))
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

export function TimetableSetup({ onConfirm, existingModules, existingSessions }: { onConfirm: (modules: Module[], sessions: TimetableSession[]) => void; existingModules?: Module[]; existingSessions?: TimetableSession[] }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const hasExisting = Boolean(existingModules?.length)
  const [step, setStep] = useState<'upload' | 'review' | 'complete'>('upload')
  const [fileName, setFileName] = useState('')
  const [fileError, setFileError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [proposal, setProposal] = useState(() => startingProposal(existingModules, existingSessions))

  function beginReview(name = 'Sample timetable.pdf') {
    setFileName(name)
    setFileError('')
    setProposal(startingProposal(existingModules, existingSessions))
    setStep('review')
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > 20 * 1024 * 1024) {
      setFileError('That file is over 20 MB. Choose a smaller PDF or image.')
      event.target.value = ''
      return
    }
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    const isImage = file.type.startsWith('image/')
    if (!isPdf && !isImage) {
      setFileError('Choose a PDF or image file to continue.')
      event.target.value = ''
      return
    }
    beginReview(file.name)
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (!file) return
    if (fileInput.current) {
      const transfer = new DataTransfer()
      transfer.items.add(file)
      fileInput.current.files = transfer.files
      fileInput.current.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }

  function updateModule(id: string, field: 'name' | 'code', value: string) {
    setProposal((current) => ({ ...current, modules: current.modules.map((module) => module.id === id ? { ...module, [field]: value } : module) }))
  }

  function removeModule(id: string) {
    setProposal((current) => ({ modules: current.modules.filter((module) => module.id !== id), sessions: current.sessions.filter((session) => session.moduleId !== id) }))
  }

  function addModule() {
    const id = `new-${Date.now()}`
    setProposal((current) => ({ ...current, modules: [...current.modules, { id, name: '', code: '' }] }))
  }

  function updateSession(id: string, field: keyof ProposalSession, value: string) {
    setProposal((current) => ({ ...current, sessions: current.sessions.map((session) => {
      if (session.id !== id) return session
      const next = { ...session, [field]: value }
      if (field === 'day') next.date = days.find((day) => day.value === value)?.date ?? session.date
      return next
    }) }))
  }

  function addSession(moduleId: string) {
    const module = proposal.modules.find((item) => item.id === moduleId)
    setProposal((current) => ({ ...current, sessions: [...current.sessions, { id: `session-${Date.now()}`, day: 'MON', date: '14', start: '08:30', end: '10:00', module: module?.name || '', moduleId, type: 'TD', room: '' }] }))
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

  return <section className="setup-page">
    <div className="breadcrumbs"><Link to="/">Home</Link><span>/</span><Link to="/timetable">Timetable</Link><span>/</span><span>Set up library</span></div>
    <div className="setup-intro"><p className="eyebrow">BUILD YOUR STUDY SPACE</p><h1>{step === 'upload' ? hasExisting ? 'Update your study structure.' : 'Start with your timetable.' : step === 'review' ? 'Review your timetable.' : 'Your library is ready.'}</h1><p>{step === 'upload' ? hasExisting ? 'Your current structure stays in place until you review and confirm your edits.' : 'We’ll use your weekly schedule to suggest a starting structure for your academic library.' : step === 'review' ? 'Check the proposed modules and sessions. You can edit every detail before creating your library.' : 'Your confirmed modules and folders are now ready to explore.'}</p></div>
    <div className="setup-steps" aria-label="Setup progress"><div className={step === 'upload' ? 'current' : 'done'}><span>{step === 'upload' ? '01' : '✓'}</span><b>Choose timetable</b></div><i/><div className={step === 'review' ? 'current' : step === 'complete' ? 'done' : ''}><span>{step === 'complete' ? '✓' : '02'}</span><b>Review proposal</b></div><i/><div className={step === 'complete' ? 'current done' : ''}><span>{step === 'complete' ? '✓' : '03'}</span><b>Build library</b></div></div>

    {step === 'upload' && <div className="setup-upload-card"><div className="setup-card-heading"><span className="setup-icon">⌁</span><div><h2>{hasExisting ? 'Review your current structure' : 'Upload your weekly schedule'}</h2><p>PDF or image · maximum 20 MB</p></div></div><label className={`setup-dropzone ${dragging ? 'dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={handleDrop}><input ref={fileInput} type="file" accept="application/pdf,image/*,.pdf" onChange={handleFile}/><span className="setup-upload-symbol">↑</span><b>Drop your timetable here</b><span>or <em>browse files</em> on your device</span><small>PDF, JPG, PNG, or WEBP</small></label>{fileError && <p className="setup-error" role="alert">{fileError}</p>}<div className="setup-privacy"><span className="info-mark">i</span><p>Your file is only selected in this browser. This prototype doesn’t upload it or analyze its contents.</p></div><div className="setup-upload-actions"><button className="quiet-button" onClick={() => beginReview(hasExisting ? 'Current saved timetable' : 'Sample timetable.pdf')}>{hasExisting ? 'Review current structure' : 'Try with a sample timetable'}</button><Link className="setup-skip" to="/library">Skip for now</Link></div></div>}

    {step === 'review' && <div className="proposal-area"><div className="proposal-notice"><span className="proposal-spark">✦</span><div><b>{hasExisting ? 'Recognition not connected' : 'Sample recognition proposal'}</b><p>{hasExisting ? `The selected file (“${fileName}”) wasn't analyzed. The proposal below is your currently saved structure; edit it, then confirm to replace the current version.` : `${fileName} is selected. Recognition isn’t connected yet, so these example sessions weren’t read from your file. Review and edit them to preview the setup.`}</p></div><button className="change-file" onClick={() => setStep('upload')}>Change file</button></div><div className="proposal-toolbar"><div><span className="proposal-total">{proposal.modules.length}</span><span className="proposal-total-label">modules proposed</span></div><button className="quiet-button" onClick={addModule}>＋ Add module</button></div><div className="proposal-modules">{proposal.modules.map((module, index) => <article className="proposal-module" key={module.id}><header className="proposal-module-header"><span className="proposal-color" style={{ background: colors[index % colors.length].accent }}/><label className="proposal-name"><small>MODULE NAME</small><input aria-label="Module name" value={module.name} placeholder="e.g. Calculus" onChange={(event) => updateModule(module.id, 'name', event.target.value)}/></label><label className="proposal-code"><small>COURSE CODE</small><input aria-label="Course code" value={module.code} placeholder="MAT 204" onChange={(event) => updateModule(module.id, 'code', event.target.value)}/></label><button className="remove-module" aria-label={`Remove ${module.name || 'module'}`} onClick={() => removeModule(module.id)}>×</button></header><div className="proposal-session-head"><span>DAY & TIME</span><span>CLASS TYPE</span><span>ROOM</span><span/></div>{proposal.sessions.filter((session) => session.moduleId === module.id).map((session) => <div className="proposal-session" key={session.id}><div className="session-time-fields"><select aria-label="Class day" value={session.day} onChange={(event) => updateSession(session.id, 'day', event.target.value)}>{days.map((day) => <option key={day.value} value={day.value}>{day.label}</option>)}</select><input aria-label="Start time" type="time" value={session.start} onChange={(event) => updateSession(session.id, 'start', event.target.value)}/><span>–</span><input aria-label="End time" type="time" value={session.end} onChange={(event) => updateSession(session.id, 'end', event.target.value)}/></div><select aria-label="Class type" value={session.type} onChange={(event) => updateSession(session.id, 'type', event.target.value)}>{['Lecture', 'TD', 'TP', 'Project'].map((type) => <option key={type}>{type}</option>)}</select><input aria-label="Room" className="session-room" value={session.room} placeholder="Room or building" onChange={(event) => updateSession(session.id, 'room', event.target.value)}/><button className="remove-session" aria-label="Remove session" onClick={() => setProposal((current) => ({ ...current, sessions: current.sessions.filter((item) => item.id !== session.id) }))}>×</button></div>)}<button className="add-session" onClick={() => addSession(module.id)}>＋ Add class session</button></article>)}</div>{proposal.modules.length === 0 && <div className="setup-empty"><b>No modules in your proposal</b><span>Add a module to create your academic library.</span><button className="quiet-button" onClick={addModule}>＋ Add module</button></div>}<div className="proposal-footer"><button className="quiet-button" onClick={() => setStep('upload')}>← Back</button><button className="primary-button" disabled={!proposal.modules.some((module) => module.name.trim())} onClick={confirmStructure}>Confirm &amp; build library <span>→</span></button></div></div>}

    {step === 'complete' && <div className="setup-complete"><div className="complete-mark">✓</div><p className="eyebrow">STRUCTURE CONFIRMED</p><h2>Your academic library is ready.</h2><p className="complete-copy">We created {proposal.modules.length} modules with sections based on your class types. Empty folders are ready for your notes.</p><div className="complete-module-list">{proposal.modules.map((module, index) => <div key={module.id}><span className="proposal-color" style={{ background: colors[index % colors.length].accent }}/><b>{module.name}</b><span>{[...new Set(proposal.sessions.filter((session) => session.moduleId === module.id).map((session) => session.type === 'Lecture' ? 'Lectures' : session.type === 'Project' ? 'Projects' : session.type))].join(' · ') || 'Lectures · TD · TP'}</span></div>)}</div><div className="setup-complete-actions"><Link className="primary-button" to="/library">Open my library <span>→</span></Link><Link className="quiet-button" to="/timetable">View timetable</Link></div></div>}
  </section>
}
