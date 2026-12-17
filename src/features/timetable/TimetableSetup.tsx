import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { modules as sampleModules, timetable as sampleTimetable } from '../../data/library'
import type { Folder, Module, TimetableSession } from '../../data/library'

type ProposalModule = { id: string; name: string; code: string; instructor?: string }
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
function displayClassType(type: string) { return type === 'Lecture' || type === 'Cours' ? 'Cours' : type === 'TD' ? 'TD' : 'TP' }

function makeLibrary(proposalModules: ProposalModule[], proposalSessions: ProposalSession[]) {
  const generatedModules: Module[] = proposalModules.map((proposal, index) => {
    const id = slug(proposal.id || proposal.name)
    const sectionNames = [...new Set(proposalSessions.filter((session) => session.moduleId === proposal.id).map((session) => session.type === 'Lecture' || session.type === 'Cours' ? 'Lectures' : session.type === 'Project' ? 'Projects' : session.type))]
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
      instructor: proposalSessions.find((session) => session.moduleId === proposal.id)?.professor || proposal.instructor || 'From your timetable',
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
        professor: session.professor,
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
      modules: existingModules.map(({ id, name, short, instructor }) => ({ id, name, code: short, instructor })),
      sessions: (existingSessions ?? []).map((session, index) => ({ ...session, professor: session.professor ?? existingModules.find((module) => module.id === session.moduleId)?.instructor, id: `session-${index + 1}` })),
    }
  }
  return {
    modules: sampleModules.map(({ id, name, short, instructor }) => ({ id, name, code: short, instructor })),
    sessions: sampleTimetable.map((session, index) => ({ ...session, professor: session.professor ?? sampleModules.find((module) => module.id === session.moduleId)?.instructor, id: `session-${index + 1}` })),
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

function InteractiveTimetable({ sessions, onPatch, onEdit }: { sessions: ProposalSession[]; onPatch: (id: string, patch: SessionPatch) => void; onEdit: (id: string, anchor: HTMLElement) => void }) {
  const editorRef = useRef<HTMLDivElement>(null)
  const columnsRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragSession | null>(null)
  const captureTargetRef = useRef<HTMLElement | null>(null)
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
    // Keep pointer capture on the element that received pointerdown. Capturing
    // on the scroll wrapper changes the synthesized click target to that
    // wrapper, so the class block never receives its click on desktop.
    const captureTarget = event.currentTarget as HTMLElement
    if (captureTarget.setPointerCapture) {
      captureTarget.setPointerCapture(event.pointerId)
      captureTargetRef.current = captureTarget
    }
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
    const captureTarget = captureTargetRef.current
    if (captureTarget?.hasPointerCapture(event.pointerId)) captureTarget.releasePointerCapture(event.pointerId)
    captureTargetRef.current = null
    if (didMove) window.setTimeout(() => { draggedClickRef.current = false }, 0)
  }

  function handleBlockClick(id: string, anchor: HTMLElement) {
    if (draggedClickRef.current) return
    onEdit(id, anchor)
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
              data-session-id={session.id}
              style={{ left: `calc(${(dayIndex / days.length) * 100}% + 4px)`, width: `calc(${100 / days.length}% - 8px)`, top, height }}
              onPointerDown={(event) => startDrag(event, session, 'move')}
              onClick={(event) => handleBlockClick(session.id, event.currentTarget)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onEdit(session.id, event.currentTarget) } }}
              role="button"
              tabIndex={0}
              aria-label={`${session.title || session.module}, ${session.type}, ${session.day} ${session.start} to ${session.end}. Click to edit or drag to move.`}
            >
              <button type="button" className="block-resize-handle resize-start" aria-label="Drag to change start time" onPointerDown={(event) => startDrag(event, session, 'resize-start')} onClick={(event) => event.stopPropagation()}><span/></button>
              <b>{session.title || session.module}</b>
              <span>{session.professor ? `${session.professor} · ` : ''}{displayClassType(session.type)}</span>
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

type EditField = 'name' | 'professor' | 'type' | 'time'
type TimeFormat = '24h' | '12h'
type EditAnchor = { id: string; element: HTMLElement }
type TimeDraft = { start: string; end: string; startPeriod: 'AM' | 'PM'; endPeriod: 'AM' | 'PM'; format: TimeFormat }

function to12Hour(value: string) {
  const [hourText, minute] = value.split(':')
  const hour = Number(hourText)
  return { value: `${(hour % 12 || 12).toString().padStart(2, '0')}:${minute}`, period: hour < 12 ? 'AM' as const : 'PM' as const }
}

function parseEditorTime(value: string, format: TimeFormat, period: 'AM' | 'PM') {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (minute > 59 || (format === '24h' ? hour > 23 : hour < 1 || hour > 12)) return null
  const hour24 = format === '24h' ? hour : (hour % 12) + (period === 'PM' ? 12 : 0)
  return `${hour24.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`
}

function timeDigits(value: string) { return value.replace(/\D/g, '').padEnd(4, '0').slice(0, 4).split('') }

function validTimeDigits(digits: string[], format: TimeFormat) {
  const hour = Number(`${digits[0]}${digits[1]}`)
  const minute = Number(`${digits[2]}${digits[3]}`)
  return (format === '24h' ? hour >= 0 && hour <= 23 : hour >= 1 && hour <= 12) && minute >= 0 && minute <= 59
}

function allowedTimeDigit(index: number, digit: string, current: string[], format: TimeFormat) {
  const value = Number(digit)
  if (index === 0 && value > (format === '24h' ? 2 : 1)) return false
  if (index === 1) {
    const first = Number(current[0])
    if (format === '24h' && first === 2 && value > 3) return false
    if (format === '12h' && (first === 0 ? value < 1 : value > 2)) return false
  }
  if (index === 2 && value > 5) return false
  const next = [...current]
  next[index] = digit
  return validTimeDigits(next, format)
}

function FixedTimeInput({ value, format, label, onChange }: { value: string; format: TimeFormat; label: string; onChange: (value: string) => void }) {
  const refs = useRef<Array<HTMLInputElement | null>>([])
  const digits = timeDigits(value)

  function focusDigit(index: number) {
    const input = refs.current[index]
    input?.focus()
    input?.select()
  }

  function commit(next: string[], cursor: number) {
    onChange(`${next[0]}${next[1]}:${next[2]}${next[3]}`)
    focusDigit(cursor)
  }

  function replaceDigit(index: number, digit: string) {
    if (!/^\d$/.test(digit) || !allowedTimeDigit(index, digit, digits, format)) return
    const next = [...digits]
    next[index] = digit
    commit(next, Math.min(index + 1, 3))
  }

  function clearDigit(index: number, moveBack: boolean) {
    let target = index
    const next = [...digits]
    if (moveBack && next[target] === '0' && target > 0) target -= 1
    next[target] = '0'
    if (!validTimeDigits(next, format) && format === '12h' && next[0] === '0' && next[1] === '0') next[1] = '1'
    if (!validTimeDigits(next, format)) {
      focusDigit(moveBack ? Math.max(0, index - 1) : index)
      return
    }
    commit(next, moveBack ? target : index)
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault()
      const cleared = format === '24h' ? ['0', '0', '0', '0'] : ['0', '1', '0', '0']
      commit(cleared, 0)
      return
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      clearDigit(index, event.key === 'Backspace')
      return
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      focusDigit(Math.max(0, Math.min(3, index + (event.key === 'ArrowLeft' ? -1 : 1))))
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      focusDigit(event.key === 'Home' ? 0 : 3)
    }
  }

  function handlePaste(index: number, event: React.ClipboardEvent<HTMLInputElement>) {
    event.preventDefault()
    const pastedDigits = event.clipboardData.getData('text').replace(/\D/g, '')
    if (!pastedDigits) return
    if (index === 0 && pastedDigits.length >= 4) {
      const pasted = pastedDigits.slice(0, 4).split('')
      if (pasted.every((digit, digitIndex) => allowedTimeDigit(digitIndex, digit, pasted, format))) commit(pasted, 3)
      return
    }
    const next = [...digits]
    let cursor = index
    for (const digit of pastedDigits) {
      if (cursor > 3) break
      if (allowedTimeDigit(cursor, digit, next, format)) next[cursor] = digit
      cursor += 1
    }
    commit(next, Math.min(cursor, 3))
  }

  return <div className="time-digit-group" role="group" aria-label={`${label} time in ${format === '24h' ? '24-hour' : '12-hour'} format`}>
    {digits.slice(0, 2).map((digit, index) => <input key={`${label}-hour-${index}`} ref={(element) => { refs.current[index] = element }} className="time-digit-slot" aria-label={`${label} hour digit ${index + 1}`} inputMode="numeric" maxLength={1} value={digit} onFocus={(event) => event.currentTarget.select()} onChange={(event) => replaceDigit(index, event.target.value.slice(-1))} onKeyDown={(event) => handleKeyDown(index, event)} onPaste={(event) => handlePaste(index, event)}/>) }
    <span className="time-digit-colon" aria-hidden="true">:</span>
    {digits.slice(2, 4).map((digit, offset) => { const index = offset + 2; return <input key={`${label}-minute-${index}`} ref={(element) => { refs.current[index] = element }} className="time-digit-slot" aria-label={`${label} minute digit ${offset + 1}`} inputMode="numeric" maxLength={1} value={digit} onFocus={(event) => event.currentTarget.select()} onChange={(event) => replaceDigit(index, event.target.value.slice(-1))} onKeyDown={(event) => handleKeyDown(index, event)} onPaste={(event) => handlePaste(index, event)}/> })}
  </div>
}

function PencilIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m10.8 2.2 3 3L5.2 13.8l-3.5.7.7-3.5z"/><path d="m9.4 3.6 3 3"/></svg>
}

function SessionEditPopup({ session, anchor, onClose, onPatch, onRemove }: { session: ProposalSession; anchor: HTMLElement; onClose: () => void; onPatch: (id: string, patch: SessionPatch) => void; onRemove: (id: string) => void }) {
  const popupRef = useRef<HTMLElement>(null)
  const [position, setPosition] = useState({ left: 12, top: 12, ready: false })
  const [editing, setEditing] = useState<EditField | null>(null)
  const [error, setError] = useState('')
  const [name, setName] = useState(session.title || session.module)
  const [professor, setProfessor] = useState(session.professor || '')
  const [type, setType] = useState(displayClassType(session.type))
  const start12 = to12Hour(session.start)
  const end12 = to12Hour(session.end)
  const [timeDraft, setTimeDraft] = useState<TimeDraft>({ start: session.start, end: session.end, startPeriod: start12.period, endPeriod: end12.period, format: '24h' })

  useLayoutEffect(() => {
    const place = () => {
      const popup = popupRef.current
      if (!popup) return
      const target = anchor.getBoundingClientRect()
      const bounds = popup.getBoundingClientRect()
      const margin = 12
      const left = Math.max(margin, Math.min(target.left, window.innerWidth - bounds.width - margin))
      let top = target.bottom + 10
      if (top + bounds.height > window.innerHeight - margin) top = target.top - bounds.height - 10
      top = Math.max(margin, Math.min(top, window.innerHeight - bounds.height - margin))
      setPosition({ left, top, ready: true })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [anchor, editing, error])

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !popupRef.current?.contains(target) && !anchor.contains(target)) onClose()
    }
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [anchor, onClose])

  function switchTimeFormat(next: TimeFormat) {
    if (next === timeDraft.format) return
    const start = parseEditorTime(timeDraft.start, timeDraft.format, timeDraft.startPeriod)
    const end = parseEditorTime(timeDraft.end, timeDraft.format, timeDraft.endPeriod)
    if (!start || !end) { setError('Enter valid start and end times before changing format.'); return }
    if (next === '12h') {
      const start12 = to12Hour(start)
      const end12 = to12Hour(end)
      setTimeDraft({ start: start12.value, end: end12.value, startPeriod: start12.period, endPeriod: end12.period, format: next })
    } else {
      setTimeDraft({ ...timeDraft, start, end, format: next })
    }
    setError('')
  }

  function confirmField() {
    if (!editing) return
    if (editing === 'name') {
      if (!name.trim()) { setError('Enter a class name.'); return }
      onPatch(session.id, { title: name.trim() })
    } else if (editing === 'professor') {
      onPatch(session.id, { professor: professor.trim() })
    } else if (editing === 'type') {
      onPatch(session.id, { type })
    } else {
      const start = parseEditorTime(timeDraft.start, timeDraft.format, timeDraft.startPeriod)
      const end = parseEditorTime(timeDraft.end, timeDraft.format, timeDraft.endPeriod)
      if (!start || !end) { setError(timeDraft.format === '24h' ? 'Use hours 00–23 and minutes 00–59.' : 'Use hours 01–12, minutes 00–59, and select AM or PM.'); return }
      if (parseTime(end) <= parseTime(start)) { setError('End time must be later than start time.'); return }
      onPatch(session.id, { start, end })
    }
    onClose()
  }

  function editField(field: EditField) { setError(''); setEditing(field) }
  const fieldRow = (field: EditField, label: string, value: string, editor: React.ReactNode) => <div className={`class-edit-field ${editing === field ? 'is-editing' : ''}`} key={field}>
    <div className="class-edit-field-copy"><span className="class-edit-label">{label}</span>{editing === field ? editor : <span className="class-edit-value">{value}</span>}</div>
    {editing === field ? <span className="class-edit-active">Editing</span> : <button className="field-edit-button" type="button" aria-label={`Edit ${label}`} title={`Edit ${label}`} onClick={() => editField(field)}><PencilIcon/></button>}
  </div>

  return createPortal(<section ref={popupRef} className="class-edit-popover" style={{ left: position.left, top: position.top, visibility: position.ready ? 'visible' : 'hidden' }} aria-label="Edit timetable class">
    <header className="class-edit-heading"><div><span>CLASS DETAILS</span><h2>{session.title || session.module}</h2></div><button type="button" className="class-edit-close" onClick={onClose} aria-label="Close class details">×</button></header>
    <div className="class-edit-fields">
      {fieldRow('name', 'Class name', session.title || session.module, <input autoFocus value={name} aria-label="Class name" onChange={(event) => { setName(event.target.value); setError('') }}/>) }
      {fieldRow('professor', 'Professor', professor || 'Not provided', <input value={professor} aria-label="Professor name (optional)" placeholder="Optional" onChange={(event) => { setProfessor(event.target.value); setError('') }}/>) }
      {fieldRow('type', 'Type', displayClassType(session.type), <select value={type} aria-label="Class type" onChange={(event) => setType(event.target.value)}>{['TD', 'TP', 'Cours'].map((item) => <option key={item} value={item}>{item}</option>)}</select>)}
      {fieldRow('time', 'Time', `${session.start} – ${session.end}`, <div className="class-time-editor">
        <div className="time-format-toggle" aria-label="Time format"><button type="button" className={timeDraft.format === '24h' ? 'selected' : ''} aria-pressed={timeDraft.format === '24h'} onClick={() => switchTimeFormat('24h')}>24-hour</button><button type="button" className={timeDraft.format === '12h' ? 'selected' : ''} aria-pressed={timeDraft.format === '12h'} onClick={() => switchTimeFormat('12h')}>12-hour</button></div>
        <div className="time-pair"><label>Start<div className="time-entry-control"><FixedTimeInput label="Start" value={timeDraft.start} format={timeDraft.format} onChange={(start) => { setTimeDraft({ ...timeDraft, start }); setError('') }}/>{timeDraft.format === '12h' && <select aria-label="Start AM or PM" value={timeDraft.startPeriod} onChange={(event) => setTimeDraft({ ...timeDraft, startPeriod: event.target.value as 'AM' | 'PM' })}><option>AM</option><option>PM</option></select>}</div></label>
          <label>End<div className="time-entry-control"><FixedTimeInput label="End" value={timeDraft.end} format={timeDraft.format} onChange={(end) => { setTimeDraft({ ...timeDraft, end }); setError('') }}/>{timeDraft.format === '12h' && <select aria-label="End AM or PM" value={timeDraft.endPeriod} onChange={(event) => setTimeDraft({ ...timeDraft, endPeriod: event.target.value as 'AM' | 'PM' })}><option>AM</option><option>PM</option></select>}</div></label></div>
        {error && editing === 'time' && <span className="class-edit-error" role="alert">{error}</span>}
      </div>)}
    </div>
    {error && editing !== 'time' && <p className="class-edit-error" role="alert">{error}</p>}
    <footer className="class-edit-actions"><button type="button" className="class-remove-action" onClick={() => onRemove(session.id)}>Remove class</button><button type="button" className="primary-button" disabled={!editing} onClick={confirmField}>Confirm</button></footer>
  </section>, document.body)
}

export function TimetableSetup({ onConfirm, existingModules, existingSessions }: { onConfirm: (modules: Module[], sessions: TimetableSession[]) => void; existingModules?: Module[]; existingSessions?: TimetableSession[] }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const hasExisting = Boolean(existingModules?.length)
  const [step, setStep] = useState<'upload' | 'review' | 'complete'>('upload')
  const [fileName, setFileName] = useState('')
  const [fileError, setFileError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [editAnchor, setEditAnchor] = useState<EditAnchor | null>(null)
  const [manageModulesOpen, setManageModulesOpen] = useState(false)
  const [proposal, setProposal] = useState<{ modules: ProposalModule[]; sessions: ProposalSession[] }>(() => startingProposal(existingModules, existingSessions))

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
    setProposal((current) => ({ ...current, sessions: [...current.sessions, { id, title: '', day: 'MON', date: days[0].date, start: '08:30', end: '09:30', module: module.name, professor: module.instructor, moduleId: module.id, type: 'TD', room: '' }] }))
    requestAnimationFrame(() => {
      const element = [...document.querySelectorAll<HTMLElement>('[data-session-id]')].find((item) => item.dataset.sessionId === id)
      if (element) setEditAnchor({ id, element })
    })
  }

  function removeSession(id: string) {
    setProposal((current) => ({ ...current, sessions: current.sessions.filter((session) => session.id !== id) }))
    setEditAnchor(null)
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

  const editingSession = proposal.sessions.find((session) => session.id === editAnchor?.id)

  return <section className="setup-page">
    <div className="breadcrumbs"><Link to="/">Home</Link><span>/</span><Link to="/timetable">Timetable</Link><span>/</span><span>Set up library</span></div>
    <div className="setup-intro"><p className="eyebrow">BUILD YOUR STUDY SPACE</p><h1>{step === 'upload' ? hasExisting ? 'Update your study structure.' : 'Start with your timetable.' : step === 'review' ? 'Review your timetable.' : 'Your library is ready.'}</h1><p>{step === 'upload' ? hasExisting ? 'Your current structure stays in place until you review and confirm your edits.' : 'We’ll use your weekly schedule to suggest a starting structure for your academic library.' : step === 'review' ? 'Compare this weekly view with your timetable. Drag a class to move it, resize its edges, or select it to edit details.' : 'Your confirmed modules and folders are now ready to explore.'}</p></div>
    <div className="setup-steps" aria-label="Setup progress"><div className={step === 'upload' ? 'current' : 'done'}><span>{step === 'upload' ? '01' : '✓'}</span><b>Choose timetable</b></div><i/><div className={step === 'review' ? 'current' : step === 'complete' ? 'done' : ''}><span>{step === 'complete' ? '✓' : '02'}</span><b>Review proposal</b></div><i/><div className={step === 'complete' ? 'current done' : ''}><span>{step === 'complete' ? '✓' : '03'}</span><b>Build library</b></div></div>

    {step === 'upload' && <div className="setup-upload-card"><div className="setup-card-heading"><span className="setup-icon">⌁</span><div><h2>{hasExisting ? 'Review your current structure' : 'Upload your weekly schedule'}</h2><p>PDF or image · maximum 20 MB</p></div></div><label className={`setup-dropzone ${dragging ? 'dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={handleDrop}><input ref={fileInput} type="file" accept="application/pdf,image/*,.pdf" onChange={handleFile}/><span className="setup-upload-symbol">↑</span><b>Drop your timetable here</b><span>or <em>browse files</em> on your device</span><small>PDF, JPG, PNG, or WEBP</small></label>{fileError && <p className="setup-error" role="alert">{fileError}</p>}<div className="setup-privacy"><span className="info-mark">i</span><p>Your file is only selected in this browser. This prototype doesn’t upload it or analyze its contents.</p></div><div className="setup-upload-actions"><button className="quiet-button" onClick={() => beginReview(hasExisting ? 'Current saved timetable' : 'Sample timetable.pdf')}>{hasExisting ? 'Review current structure' : 'Try with a sample timetable'}</button><Link className="setup-skip" to="/library">Skip for now</Link></div></div>}

    {step === 'review' && <div className="proposal-area">
      <div className="proposal-notice"><span className="proposal-spark">✦</span><div><b>{hasExisting ? 'Recognition not connected' : 'Sample recognition proposal'}</b><p>{hasExisting ? `The selected file (“${fileName}”) wasn't analyzed. The proposal below is your currently saved structure; edit it, then approve to replace the current version.` : `${fileName} is selected. Recognition isn’t connected yet, so these example sessions weren’t read from your file. Review and edit them to preview the setup.`}</p></div><button className="change-file" onClick={() => setStep('upload')}>Change file</button></div>
      <div className="editor-toolbar"><div><b>{proposal.sessions.length} classes</b><span> · </span><span>{proposal.modules.length} modules</span></div><div className="editor-toolbar-actions"><button className="quiet-button" onClick={() => setManageModulesOpen(true)}>Manage modules</button><button className="primary-button" disabled={!proposal.modules.some((module) => module.name.trim())} onClick={addSession}>＋ Add class</button></div></div>
      <InteractiveTimetable sessions={proposal.sessions} onPatch={updateSession} onEdit={(id, element) => setEditAnchor({ id, element })}/>
      <div className="timetable-help"><span>↕</span> Drag a class to move it. Pull the top or bottom edge to change its time. Select a class to edit details.</div>
      <footer className="approve-bar"><div><b>Review before approving</b><span>Your changes create the modules and sections in your library.</span></div><button className="primary-button approve-button" disabled={!proposal.modules.some((module) => module.name.trim())} onClick={confirmStructure}>Approve timetable <span>→</span></button></footer>
    </div>}

    {step === 'complete' && <div className="setup-complete"><div className="complete-mark">✓</div><p className="eyebrow">TIMETABLE APPROVED</p><h2>Your academic library is ready.</h2><p className="complete-copy">We created {proposal.modules.length} modules with sections based on your class types. Empty folders are ready for your notes.</p><div className="complete-module-list">{proposal.modules.map((module, index) => <div key={module.id}><span className="proposal-color">{moduleSymbols[index % moduleSymbols.length]}</span><b>{module.name}</b><span>{[...new Set(proposal.sessions.filter((session) => session.moduleId === module.id).map((session) => session.type === 'Lecture' || session.type === 'Cours' ? 'Lectures' : session.type === 'Project' ? 'Projects' : session.type))].join(' · ') || 'Lectures · TD · TP'}</span></div>)}</div><div className="setup-complete-actions"><Link className="primary-button" to="/library">Open my library <span>→</span></Link><Link className="quiet-button" to="/timetable">View timetable</Link></div></div>}

    {editingSession && editAnchor && <SessionEditPopup session={editingSession} anchor={editAnchor.element} onClose={() => setEditAnchor(null)} onPatch={updateSession} onRemove={removeSession}/>}
    {manageModulesOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setManageModulesOpen(false) }}><section className="schedule-dialog modules-dialog" role="dialog" aria-modal="true" aria-labelledby="modules-dialog-title"><header className="schedule-dialog-heading"><div><p className="eyebrow">TIMETABLE STRUCTURE</p><h2 id="modules-dialog-title">Manage modules</h2></div><button className="icon-button" onClick={() => setManageModulesOpen(false)} aria-label="Close">×</button></header><div className="module-manage-list">{proposal.modules.map((module, index) => <div className="module-manage-row" key={module.id}><span className="manage-symbol">{moduleSymbols[index % moduleSymbols.length]}</span><label>Module name<input value={module.name} placeholder="e.g. Calculus" onChange={(event) => updateModule(module.id, 'name', event.target.value)}/></label><label>Course code<input value={module.code} placeholder="MAT 204" onChange={(event) => updateModule(module.id, 'code', event.target.value)}/></label><button className="remove-module" aria-label={`Remove ${module.name || 'module'}`} onClick={() => removeModule(module.id)}>×</button></div>)}</div><div className="module-dialog-actions"><button className="quiet-button" onClick={addModule}>＋ Add module</button><button className="primary-button" onClick={() => setManageModulesOpen(false)}>Done</button></div></section></div>}
  </section>
}
