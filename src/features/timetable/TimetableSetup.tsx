import { tr } from '../../i18n'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import type { Module, TimetableSession } from '../../data/library'
import { makeLibrary, moduleSymbols } from './libraryFromTimetable'
import { TIMETABLE_FIRST_HOUR, TIMETABLE_LAST_HOUR, TIMETABLE_MIN_CLASS_MINUTES, TIMETABLE_PIXELS_PER_HOUR, TIMETABLE_PIXELS_PER_MINUTE, timetableMinutes } from './timeGeometry'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'
import { stripClassType } from './classType'

type ProposalModule = { id: string; name: string; instructor?: string }
type ProposalSession = TimetableSession & { id: string }
type SessionPatch = Partial<Omit<ProposalSession, 'id'>>
type ParsedTimetable = { sessions: Array<{ day: string; start: string; end: string; moduleName: string; type: string; room?: string }>; warnings: string[] }

function moduleIdForName(name: string) {
  return name.toLocaleLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `module-${Date.now()}`
}

const days = [
  { value: 'SAT', label: 'Saturday', short: 'SAT', date: '19' },
  { value: 'SUN', label: 'Sunday', short: 'SUN', date: '20' },
  { value: 'MON', label: 'Monday', short: 'MON', date: '14' },
  { value: 'TUE', label: 'Tuesday', short: 'TUE', date: '15' },
  { value: 'WED', label: 'Wednesday', short: 'WED', date: '16' },
  { value: 'THU', label: 'Thursday', short: 'THU', date: '17' },
  { value: 'FRI', label: 'Friday', short: 'FRI', date: '18' },
]

function formatTime(minutes: number) { const safe = Math.max(0, Math.min(23 * 60 + 59, minutes)); return `${Math.floor(safe / 60).toString().padStart(2, '0')}:${(safe % 60).toString().padStart(2, '0')}` }
function displayClassType(type: string) { return type === 'Lecture' || type === 'Cours' ? 'Cours' : type === 'TD' ? 'TD' : 'TP' }

function startingProposal(existingModules?: Module[], existingSessions?: TimetableSession[]) {
  if (existingModules?.length) {
    return {
      modules: existingModules.map(({ id, name, instructor }) => ({ id, name, instructor })),
      sessions: (existingSessions ?? []).map((session, index) => ({ ...session, professor: session.professor ?? existingModules.find((module) => module.id === session.moduleId)?.instructor, id: `session-${index + 1}` })),
    }
  }
  return { modules: [], sessions: [] }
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
  const gridHeight = (TIMETABLE_LAST_HOUR - TIMETABLE_FIRST_HOUR) * TIMETABLE_PIXELS_PER_HOUR

  function startDrag(event: ReactPointerEvent, session: ProposalSession, mode: DragMode) {
    event.preventDefault()
    event.stopPropagation()
    dragRef.current = {
      id: session.id,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      startMinute: timetableMinutes(session.start),
      endMinute: timetableMinutes(session.end),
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
    const dayIndex = Math.max(0, Math.min(days.length - 1, drag.dayIndex + Math.round((document.documentElement.dir === 'rtl' ? -deltaX : deltaX) / dayWidth)))
    const dayCode = columns.querySelectorAll<HTMLElement>('.editor-day-column').item(dayIndex)?.dataset.day
    const targetDay = days.find((day) => day.value === dayCode) ?? days.find((day) => day.value === 'MON')
    if (!targetDay) return
    const deltaMinutes = Math.round((deltaY * TIMETABLE_PIXELS_PER_MINUTE) / 15) * 15
    let startMinute = drag.startMinute
    let endMinute = drag.endMinute
    if (drag.mode === 'move') {
      const duration = drag.endMinute - drag.startMinute
      startMinute = Math.max(TIMETABLE_FIRST_HOUR * 60, Math.min(TIMETABLE_LAST_HOUR * 60 - duration, drag.startMinute + deltaMinutes))
      endMinute = startMinute + duration
    } else if (drag.mode === 'resize-start') {
      startMinute = Math.max(TIMETABLE_FIRST_HOUR * 60, Math.min(drag.endMinute - TIMETABLE_MIN_CLASS_MINUTES, drag.startMinute + deltaMinutes))
    } else {
      endMinute = Math.min(TIMETABLE_LAST_HOUR * 60, Math.max(drag.startMinute + TIMETABLE_MIN_CLASS_MINUTES, drag.endMinute + deltaMinutes))
    }
    onPatch(drag.id, {
      day: targetDay.value,
      date: targetDay.date,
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
      <div className="editor-header-row"><div className="editor-time-heading">{tr("LOCAL TIME")}</div>{days.map((day) => <div className="editor-day-heading" key={day.value}><span>{tr(day.short)}</span></div>)}</div>
      <div className="editor-body-row">
        <div className="editor-time-axis">{Array.from({ length: TIMETABLE_LAST_HOUR - TIMETABLE_FIRST_HOUR + 1 }, (_, index) => <span key={index} style={{ top: index * TIMETABLE_PIXELS_PER_HOUR - 6 }}>{`${(TIMETABLE_FIRST_HOUR + index).toString().padStart(2, '0')}:00`}</span>)}</div>
        <div className="editor-columns" ref={columnsRef} style={{ height: gridHeight }}>
          {days.map((day) => <div className="editor-day-column" key={day.value} data-day={day.value}/>) }
          {sessions.map((session) => {
            const dayIndex = Math.max(0, days.findIndex((day) => day.value === session.day))
            const start = timetableMinutes(session.start)
            const end = timetableMinutes(session.end)
            const top = Math.max(0, (start - TIMETABLE_FIRST_HOUR * 60) * TIMETABLE_PIXELS_PER_MINUTE)
            const height = Math.max(0, (end - start) * TIMETABLE_PIXELS_PER_MINUTE)
            return <article
              key={session.id}
              className="editor-class-block"
              data-session-id={session.id}
              style={{ insetInlineStart: `calc(${(dayIndex / days.length) * 100}% + 4px)`, width: `calc(${100 / days.length}% - 8px)`, top, height }}
              onPointerDown={(event) => startDrag(event, session, 'move')}
              onClick={(event) => handleBlockClick(session.id, event.currentTarget)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onEdit(session.id, event.currentTarget) } }}
              role="button"
              tabIndex={0}
              aria-label={`${session.module}, ${session.type}, ${session.day} ${session.start} to ${session.end}. Click to edit or drag to move.`}
            >
              <button type="button" className="block-resize-handle resize-start" aria-label={tr("Drag to change start time")} onPointerDown={(event) => startDrag(event, session, 'resize-start')} onClick={(event) => event.stopPropagation()}><span/></button>
              <b>{session.module}</b>
              <span>{session.professor ? `${session.professor} · ` : ''}<em className="class-type-badge">{tr(displayClassType(session.type))}</em></span>
              <small>{session.start} – {session.end}</small>
              {session.room && <small className="block-room">{session.room}</small>}
              <button type="button" className="block-resize-handle resize-end" aria-label={tr("Drag to change end time")} onPointerDown={(event) => startDrag(event, session, 'resize-end')} onClick={(event) => event.stopPropagation()}><span/></button>
            </article>
          })}
        </div>
      </div>
    </div>
  </div>
}

type EditField = 'module' | 'professor' | 'type' | 'time'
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

  return <div className="time-digit-group" role="group" aria-label={tr("{{name}} time in {{format}} format", { name: tr(label), format: tr(format === "24h" ? "24-hour" : "12-hour") })}>
    {digits.slice(0, 2).map((digit, index) => <input key={`${label}-hour-${index}`} ref={(element) => { refs.current[index] = element }} className="time-digit-slot" aria-label={tr("{{name}} hour digit {{index}}", { name: tr(label), index: index + 1 })} inputMode="numeric" maxLength={1} value={digit} onFocus={(event) => event.currentTarget.select()} onChange={(event) => replaceDigit(index, event.target.value.slice(-1))} onKeyDown={(event) => handleKeyDown(index, event)} onPaste={(event) => handlePaste(index, event)}/>) }
    <span className="time-digit-colon" aria-hidden="true">:</span>
    {digits.slice(2, 4).map((digit, offset) => { const index = offset + 2; return <input key={`${label}-minute-${index}`} ref={(element) => { refs.current[index] = element }} className="time-digit-slot" aria-label={tr("{{name}} minute digit {{index}}", { name: tr(label), index: offset + 1 })} inputMode="numeric" maxLength={1} value={digit} onFocus={(event) => event.currentTarget.select()} onChange={(event) => replaceDigit(index, event.target.value.slice(-1))} onKeyDown={(event) => handleKeyDown(index, event)} onPaste={(event) => handlePaste(index, event)}/> })}
  </div>
}

function PencilIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m10.8 2.2 3 3L5.2 13.8l-3.5.7.7-3.5z"/><path d="m9.4 3.6 3 3"/></svg>
}

function SessionEditPopup({ session, anchor, modules, onClose, onPatch, onRemove }: { session: ProposalSession; anchor: HTMLElement; modules: ProposalModule[]; onClose: () => void; onPatch: (id: string, patch: SessionPatch) => void; onRemove: (id: string) => void }) {
  const popupRef = useRef<HTMLElement>(null)
  const [position, setPosition] = useState({ left: 12, top: 12, ready: false })
  const [editing, setEditing] = useState<EditField | null>(null)
  const [error, setError] = useState('')
  const [professor, setProfessor] = useState(session.professor || '')
  const [type, setType] = useState(displayClassType(session.type))
  const [moduleId, setModuleId] = useState(session.moduleId)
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
    if (!start || !end) { setError(tr("Enter valid start and end times before changing format.")); return }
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
    if (editing === 'module') {
      const selected = modules.find((module) => module.id === moduleId)
      if (selected) onPatch(session.id, { moduleId: selected.id, module: selected.name, professor: selected.instructor })
    } else if (editing === 'professor') {
      onPatch(session.id, { professor: professor.trim() })
    } else if (editing === 'type') {
      onPatch(session.id, { type })
    } else {
      const start = parseEditorTime(timeDraft.start, timeDraft.format, timeDraft.startPeriod)
      const end = parseEditorTime(timeDraft.end, timeDraft.format, timeDraft.endPeriod)
      if (!start || !end) { setError(timeDraft.format === '24h' ? 'Use hours 00–23 and minutes 00–59.' : 'Use hours 01–12, minutes 00–59, and select AM or PM.'); return }
      if (timetableMinutes(end) <= timetableMinutes(start)) { setError(tr("End time must be later than start time.")); return }
      onPatch(session.id, { start, end })
    }
    onClose()
  }

  function editField(field: EditField) { setError(''); setEditing(field) }
  const fieldRow = (field: EditField, label: string, value: string, editor: React.ReactNode) => <div className={`class-edit-field ${editing === field ? 'is-editing' : ''}`} key={field}>
    <div className="class-edit-field-copy"><span className="class-edit-label">{tr(label)}</span>{editing === field ? editor : <span className="class-edit-value">{value}</span>}</div>
    {editing === field ? <span className="class-edit-active">{tr("Editing")}</span> : <button className="field-edit-button" type="button" aria-label={tr("Edit {{name}}", { name: tr(label) })} title={tr("Edit {{name}}", { name: tr(label) })} onClick={() => editField(field)}><PencilIcon/></button>}
  </div>

  return createPortal(<section ref={popupRef} className="class-edit-popover" style={{ left: position.left, top: position.top, visibility: position.ready ? 'visible' : 'hidden' }} aria-label={tr("Edit timetable class")}>
    <header className="class-edit-heading"><div><span>{tr("CLASS DETAILS")}</span><h2>{session.module}</h2></div><button type="button" className="class-edit-close" onClick={onClose} aria-label={tr("Close class details")}>×</button></header>
    <div className="class-edit-fields">
      <div className="class-edit-field"><div className="class-edit-field-copy"><span className="class-edit-label">{tr("Class")}</span><span className="class-edit-value">{session.module} {tr(displayClassType(session.type))}</span></div></div>
      {fieldRow('module', 'Module', session.module, <select value={moduleId} aria-label={tr("Module")} onChange={(event) => setModuleId(event.target.value)}>{modules.filter((module) => module.name.trim()).map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}</select>)}
      {fieldRow('professor', 'Professor', professor || tr("Not provided"), <input value={professor} aria-label={tr("Professor name (optional)")} placeholder={tr("Optional")} onChange={(event) => { setProfessor(event.target.value); setError('') }}/>) }
      {fieldRow('type', 'Type', displayClassType(session.type), <select value={type} aria-label={tr("Class type")} onChange={(event) => setType(event.target.value)}>{['Lecture', 'TD', 'TP', 'Cours'].map((item) => <option key={item} value={item}>{tr(item)}</option>)}</select>)}
      {fieldRow('time', 'Time', `${session.start} – ${session.end}`, <div className="class-time-editor">
        <div className="time-format-toggle" aria-label={tr("Time format")}><button type="button" className={timeDraft.format === '24h' ? 'selected' : ''} aria-pressed={timeDraft.format === '24h'} onClick={() => switchTimeFormat('24h')}>{tr("24-hour")}</button><button type="button" className={timeDraft.format === '12h' ? 'selected' : ''} aria-pressed={timeDraft.format === '12h'} onClick={() => switchTimeFormat('12h')}>{tr("12-hour")}</button></div>
        <div className="time-pair"><label>{tr("Start")}<div className="time-entry-control"><FixedTimeInput label="Start" value={timeDraft.start} format={timeDraft.format} onChange={(start) => { setTimeDraft({ ...timeDraft, start }); setError('') }}/>{timeDraft.format === '12h' && <select aria-label={tr("Start AM or PM")} value={timeDraft.startPeriod} onChange={(event) => setTimeDraft({ ...timeDraft, startPeriod: event.target.value as 'AM' | 'PM' })}><option value="AM">{tr("AM")}</option><option value="PM">{tr("PM")}</option></select>}</div></label>
          <label>End<div className="time-entry-control"><FixedTimeInput label="End" value={timeDraft.end} format={timeDraft.format} onChange={(end) => { setTimeDraft({ ...timeDraft, end }); setError('') }}/>{timeDraft.format === '12h' && <select aria-label={tr("End AM or PM")} value={timeDraft.endPeriod} onChange={(event) => setTimeDraft({ ...timeDraft, endPeriod: event.target.value as 'AM' | 'PM' })}><option value="AM">{tr("AM")}</option><option value="PM">{tr("PM")}</option></select>}</div></label></div>
        {error && editing === 'time' && <span className="class-edit-error" role="alert">{tr(error)}</span>}
      </div>)}
    </div>
    {error && editing !== 'time' && <p className="class-edit-error" role="alert">{tr(error)}</p>}
    <footer className="class-edit-actions"><button type="button" className="class-remove-action" onClick={() => onRemove(session.id)}>{tr("Remove class")}</button><button type="button" className="primary-button" disabled={!editing} onClick={confirmField}>{tr("Confirm")}</button></footer>
  </section>, document.body)
}

export function TimetableSetup({ onConfirm, existingModules, existingSessions }: { onConfirm: (modules: Module[], sessions: TimetableSession[]) => Promise<void> | void; existingModules?: Module[]; existingSessions?: TimetableSession[] }) {
  const { session } = useAuth()
  const fileInput = useRef<HTMLInputElement>(null)
  const hasExisting = Boolean(existingModules?.length)
  const [step, setStep] = useState<'upload' | 'review' | 'complete'>('upload')
  const [fileName, setFileName] = useState('')
  const [fileError, setFileError] = useState('')
  const [parseWarnings, setParseWarnings] = useState<string[]>([])
  const [parsing, setParsing] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [editAnchor, setEditAnchor] = useState<EditAnchor | null>(null)
  const [manageModulesOpen, setManageModulesOpen] = useState(false)
  const [modulePickerOpen, setModulePickerOpen] = useState(false)
  const [selectedModuleId, setSelectedModuleId] = useState('')
  const [proposal, setProposal] = useState<{ modules: ProposalModule[]; sessions: ProposalSession[] }>(() => startingProposal(existingModules, existingSessions))

  function beginReview(name = 'Sample timetable.pdf') {
    setFileName(name)
    setFileError('')
    setParseWarnings([])
    setProposal(startingProposal(existingModules, existingSessions))
    setStep('review')
  }

  async function acceptFile(file?: File) {
    if (!file || parsing) return
    setFileError('')
    setParseWarnings([])
    if (file.size > 5 * 1024 * 1024) {
      setFileError('That file is over 5 MB. Choose a smaller PNG, JPG, or PDF.')
      return
    }
    if (file.size === 0) {
      setFileError('That file is empty. Choose a PNG, JPG, or PDF with timetable content.')
      return
    }
    const extension = file.name.toLowerCase().split('.').pop()
    const detectedType = file.type.toLowerCase()
    const mimeType = detectedType === 'image/jpg' ? 'image/jpeg' : detectedType || ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', pdf: 'application/pdf' }[extension ?? ''] ?? '')
    if (!['image/png', 'image/jpeg', 'application/pdf'].includes(mimeType)) {
      setFileError('Unsupported file type. Choose a PNG, JPG, or PDF.')
      return
    }
    if (!session?.access_token) {
      setFileError('Your session has expired. Sign in again, then upload the timetable.')
      return
    }

    setFileName(file.name)
    setParsing(true)
    try {
      const upload = mimeType === file.type ? file : new File([file], file.name, { type: mimeType })
      const form = new FormData()
      form.append('file', upload)
      const { data, error } = await supabase.functions.invoke<ParsedTimetable>('parse-timetable', {
        body: form,
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (error) {
        let message = error.message || 'Could not read this timetable. Please try again.'
        if (error.context instanceof Response) {
          try {
            const payload = await error.context.clone().json() as { error?: unknown }
            if (typeof payload.error === 'string' && payload.error.trim()) message = payload.error
          } catch { /* retain the function client's message */ }
        }
        throw new Error(message)
      }
      if (!data || !Array.isArray(data.sessions) || !Array.isArray(data.warnings)) {
        throw new Error(tr("The timetable reader returned an unexpected response. Please try another file."))
      }

      const modulesById = new Map<string, ProposalModule>()
      const parsedSessions: ProposalSession[] = data.sessions.flatMap((item, index) => {
        if (!item || typeof item !== 'object') return []
        const originalName = typeof item.moduleName === 'string' ? item.moduleName.trim().replace(/\s+/g, ' ') : ''
        const stripped = stripClassType(originalName)
        const cleanedName = stripped.name.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean).map((word) => /^[A-Z0-9]{2,4}$/.test(word) ? word : word.charAt(0).toLocaleUpperCase() + word.slice(1).toLocaleLowerCase()).join(' ')
        const moduleName = cleanedName || originalName || 'Unknown module'
        const moduleId = moduleIdForName(moduleName)
        if (!modulesById.has(moduleId)) modulesById.set(moduleId, { id: moduleId, name: moduleName })
        const day = days.find((candidate) => candidate.value === item.day)
        if (!day) return []
        const type = stripped.type ?? item.type
        return [{
          id: `parsed-session-${index + 1}`,
          day: day.value,
          date: day.date,
          start: item.start,
          end: item.end,
          module: moduleName,
          moduleId,
          type,
          room: item.room ?? '',
        }]
      })
      setProposal({ modules: [...modulesById.values()], sessions: parsedSessions })
      setParseWarnings(parsedSessions.length === 0 && data.warnings.length === 0 ? ['No classes were recognized. Check the file and try again, or add classes manually in the review editor.'] : data.warnings)
      setStep('review')
    } catch (error) {
      setFileError(error instanceof Error ? error.message : 'Could not read this timetable. Please try again.')
    } finally {
      setParsing(false)
    }
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    void acceptFile(event.target.files?.[0])
    event.target.value = ''
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    void acceptFile(event.dataTransfer.files[0])
  }

  function updateModule(id: string, field: 'name', value: string) {
    setProposal((current) => {
      const modules = current.modules.map((module) => module.id === id ? { ...module, [field]: value } : module)
      const updatedName = modules.find((module) => module.id === id)?.name
      const sessions = current.sessions.map((session) => session.moduleId === id ? { ...session, module: updatedName ?? session.module } : session)
      return { modules, sessions }
    })
  }

  function removeModule(id: string) {
    setProposal((current) => ({ modules: current.modules.filter((module) => module.id !== id), sessions: current.sessions.filter((session) => session.moduleId !== id) }))
  }

  function addModule() {
    const id = `new-${Date.now()}`
    setProposal((current) => ({ ...current, modules: [...current.modules, { id, name: '' }] }))
  }

  function updateSession(id: string, patch: SessionPatch) {
    setProposal((current) => ({ ...current, sessions: current.sessions.map((session) => session.id === id ? { ...session, ...patch } : session) }))
  }

  function addSession() {
    if (!proposal.modules.some((item) => item.name.trim())) { setModulePickerOpen(true); return }
    setSelectedModuleId(proposal.modules.find((item) => item.name.trim())?.id ?? '')
    setModulePickerOpen(true)
  }

  function createSession(module: ProposalModule) {
    const id = `session-${Date.now()}`
    setModulePickerOpen(false)
    const monday = days.find((day) => day.value === 'MON')
    setProposal((current) => ({ ...current, sessions: [...current.sessions, { id, day: 'MON', date: monday?.date ?? '', start: '08:30', end: '09:30', module: module.name, professor: module.instructor, moduleId: module.id, type: 'TD', room: '' }] }))
    requestAnimationFrame(() => {
      const element = [...document.querySelectorAll<HTMLElement>('[data-session-id]')].find((item) => item.dataset.sessionId === id)
      if (element) setEditAnchor({ id, element })
    })
  }

  function removeSession(id: string) {
    setProposal((current) => ({ ...current, sessions: current.sessions.filter((session) => session.id !== id) }))
    setEditAnchor(null)
  }

  async function confirmStructure() {
    const validModules = proposal.modules.filter((module) => module.name.trim())
    const validIds = new Set(validModules.map((module) => module.id))
    const validSessions = proposal.sessions.filter((session) => validIds.has(session.moduleId))
    const generated = makeLibrary(validModules, validSessions)
    setSaving(true); setSaveError('')
    try {
      await onConfirm(generated.modules, generated.timetable)
      setProposal({ modules: validModules, sessions: validSessions })
      setStep('complete')
    } catch (error) { setSaveError(error instanceof Error ? error.message : 'Could not save timetable. Please try again.') }
    finally { setSaving(false) }
  }

  const editingSession = proposal.sessions.find((session) => session.id === editAnchor?.id)

  return <section className="setup-page">
    <div className="breadcrumbs"><Link to="/">{tr("Home")}</Link><span>/</span><Link to="/timetable">{tr("Timetable")}</Link><span>/</span><span>{tr("Set up library")}</span></div>
    <div className="setup-intro"><p className="eyebrow">{tr("BUILD YOUR STUDY SPACE")}</p><h1>{step === 'upload' ? hasExisting ? tr("Update your study structure.") : tr("Start with your timetable.") : step === 'review' ? tr("Review your timetable.") : tr("Your library is ready.")}</h1><p>{step === 'upload' ? hasExisting ? tr("Your current structure stays in place until you review and confirm your edits.") : tr("We’ll use your weekly schedule to suggest a starting structure for your academic library.") : step === 'review' ? tr("Compare this weekly view with your timetable. Drag a class to move it, resize its edges, or select it to edit details.") : tr("Your confirmed modules and folders are now ready to explore.")}</p></div>
    <div className="setup-steps" aria-label={tr("Setup progress")}><div className={step === 'upload' ? 'current' : 'done'}><span>{step === 'upload' ? '01' : '✓'}</span><b>{tr("Choose timetable")}</b></div><i/><div className={step === 'review' ? 'current' : step === 'complete' ? 'done' : ''}><span>{step === 'complete' ? '✓' : '02'}</span><b>{tr("Review proposal")}</b></div><i/><div className={step === 'complete' ? 'current done' : ''}><span>{step === 'complete' ? '✓' : '03'}</span><b>{tr("Build library")}</b></div></div>

    {step === 'upload' && <div className="setup-upload-card"><div className="setup-card-heading"><span className="setup-icon">⌁</span><div><h2>{hasExisting ? tr("Review your current structure") : tr("Upload your weekly schedule")}</h2><p>{tr("PDF, JPG, or PNG · maximum 5 MB")}</p></div></div><label className={`setup-dropzone ${dragging ? 'dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); if (!parsing) setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={handleDrop}><input ref={fileInput} type="file" accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg" disabled={parsing} onChange={handleFile}/><span className="setup-upload-symbol">↑</span><b>{parsing ? tr("Uploading and reading timetable…") : tr("Drop your timetable here")}</b><span>{parsing ? tr("This can take a short moment.") : <>{tr("or")} <em>{tr("browse files")}</em> {tr("on your device")}</>}</span><small>{tr("PDF, JPG, or PNG")}</small></label>{fileError && <p className="setup-error" role="alert">{fileError}</p>}{parsing && <p className="setup-privacy" role="status">{tr("Reading")} {fileName}{tr(". Please keep this page open.")}</p>}<div className="setup-privacy"><span className="info-mark">i</span><p>{tr("Your timetable is read for this review. It is not saved until you confirm the proposal.")}</p></div><div className="setup-upload-actions">{hasExisting && <button className="quiet-button" disabled={parsing} onClick={() => beginReview('Current saved timetable')}>{tr("Review current structure")}</button>}<Link className="setup-skip" to="/library">{tr("Skip for now")}</Link></div></div>}

    {step === 'review' && <div className="proposal-area">
      <div className="proposal-notice"><span className="proposal-spark">✦</span><div><b>{tr("Timetable read")}</b><p>{tr("{{file}}: {{sessions}} across {{modules}}. Review and adjust the draft before confirming.", { file: fileName, sessions: tr("classes", { count: proposal.sessions.length }), modules: tr("moduleCount", { count: proposal.modules.length }) })}</p>{parseWarnings.length > 0 && <ul>{parseWarnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}</ul>}</div><button className="change-file" onClick={() => setStep('upload')}>{tr("Change file")}</button></div>
      <div className="editor-toolbar"><div><b>{proposal.sessions.length} {tr("classes")}</b><span> · </span><span>{proposal.modules.length} {tr("modules")}</span></div><div className="editor-toolbar-actions"><button className="quiet-button" onClick={() => setManageModulesOpen(true)}>{tr("Manage modules")}</button><button className="primary-button" onClick={addSession}>{tr("Add class")}</button></div></div>
      <InteractiveTimetable sessions={proposal.sessions} onPatch={updateSession} onEdit={(id, element) => setEditAnchor({ id, element })}/>
      <div className="timetable-help"><span>↕</span> {tr("Drag a class to move it. Pull the top or bottom edge to change its time. Select a class to edit details.")}</div>
      {saveError && <p className="setup-error" role="alert">{tr(saveError)}</p>}<footer className="approve-bar"><div><b>{tr("Review before approving")}</b><span>{tr("Your changes create the modules and sections in your library.")}</span></div><button className="primary-button approve-button" disabled={saving || !proposal.modules.some((module) => module.name.trim())} onClick={() => void confirmStructure()}>{saving ? tr("Saving…") : tr("Approve timetable")} <span>→</span></button></footer>
    </div>}

    {step === 'complete' && <div className="setup-complete"><div className="complete-mark">✓</div><p className="eyebrow">{tr("TIMETABLE APPROVED")}</p><h2>{tr("Your academic library is ready.")}</h2><p className="complete-copy">{tr("We created")} {proposal.modules.length} {tr("modules with sections based on your class types. Empty folders are ready for your notes.")}</p><div className="complete-module-list">{proposal.modules.map((module, index) => <div key={module.id}><span className="proposal-color">{moduleSymbols[index % moduleSymbols.length]}</span><b>{module.name}</b><span>{[...new Set(proposal.sessions.filter((session) => session.moduleId === module.id).map((session) => session.type === 'Lecture' || session.type === 'Cours' ? tr("Lectures") : session.type === 'Project' ? tr("Projects") : session.type))].join(' · ') || 'Lectures · TD · TP'}</span></div>)}</div><div className="setup-complete-actions"><Link className="primary-button" to="/library">{tr("Open my library")} <span>→</span></Link><Link className="quiet-button" to="/timetable">{tr("View timetable")}</Link></div></div>}

    {editingSession && editAnchor && <SessionEditPopup session={editingSession} anchor={editAnchor.element} modules={proposal.modules} onClose={() => setEditAnchor(null)} onPatch={updateSession} onRemove={removeSession}/>}
    {modulePickerOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModulePickerOpen(false) }}><section className="schedule-dialog" role="dialog" aria-modal="true" aria-labelledby="new-class-title"><header className="schedule-dialog-heading"><div><p className="eyebrow">{tr("NEW CLASS")}</p><h2 id="new-class-title">{tr("Choose a module")}</h2></div><button className="icon-button" onClick={() => setModulePickerOpen(false)} aria-label={tr("Close")}>×</button></header>{proposal.modules.filter((module) => module.name.trim()).length ? <><label className="class-edit-field-copy">{tr("Module")}<select className="class-edit-field" value={selectedModuleId} onChange={(event) => setSelectedModuleId(event.target.value)}>{proposal.modules.filter((module) => module.name.trim()).map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}</select></label><div className="module-dialog-actions"><button className="quiet-button" onClick={() => setModulePickerOpen(false)}>{tr("Cancel")}</button><button className="primary-button" disabled={!selectedModuleId} onClick={() => { const module = proposal.modules.find((item) => item.id === selectedModuleId); if (module) createSession(module) }}>{tr("Add class")}</button></div></> : <><p>{tr("No modules are available yet. Add a module first.")}</p><button className="primary-button" onClick={() => { setModulePickerOpen(false); setManageModulesOpen(true) }}>{tr("Manage modules")}</button></>}</section></div>}
    {manageModulesOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setManageModulesOpen(false) }}><section className="schedule-dialog modules-dialog" role="dialog" aria-modal="true" aria-labelledby="modules-dialog-title"><header className="schedule-dialog-heading"><div><p className="eyebrow">{tr("TIMETABLE STRUCTURE")}</p><h2 id="modules-dialog-title">{tr("Manage modules")}</h2></div><button className="icon-button" onClick={() => setManageModulesOpen(false)} aria-label={tr("Close")}>×</button></header><div className="module-manage-list">{proposal.modules.map((module, index) => <div className="module-manage-row" key={module.id}><span className="manage-symbol">{moduleSymbols[index % moduleSymbols.length]}</span><label>{tr("Module name")}<input value={module.name} placeholder={tr("e.g. Calculus")} onChange={(event) => updateModule(module.id, 'name', event.target.value)}/></label><button className="remove-module" aria-label={tr("Remove {{name}}", { name: module.name || tr("Module") })} onClick={() => removeModule(module.id)}>×</button></div>)}</div><div className="module-dialog-actions"><button className="quiet-button" onClick={addModule}>{tr("Add module")}</button><button className="primary-button" onClick={() => setManageModulesOpen(false)}>{tr("Done")}</button></div></section></div>}
  </section>
}
