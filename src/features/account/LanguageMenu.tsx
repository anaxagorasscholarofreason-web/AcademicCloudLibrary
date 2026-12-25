import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import i18n, { changeLanguage, tr } from '../../i18n'
import type { Language } from '../../i18n'

const choices: [Language, string][] = [['ar', 'العربية'], ['fr', 'Français'], ['en', 'English']]

export function LanguageMenu() {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0 })
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    function place() {
      const anchor = trigger.current?.getBoundingClientRect()
      if (!anchor) return
      const parent = trigger.current?.closest('.account-popover')?.getBoundingClientRect()
      const rtl = document.documentElement.dir === 'rtl'
      const width = Math.min(200, window.innerWidth - 24)
      const height = panel.current?.offsetHeight || 150
      const desired = parent ? (rtl ? parent.left - width - 8 : parent.right + 8) : (rtl ? anchor.right - width : anchor.left)
      const fallback = parent ? (rtl ? parent.right + 8 : parent.left - width - 8) : desired
      const left = desired >= 12 && desired + width <= window.innerWidth - 12 ? desired : fallback
      setPosition({ left: Math.max(12, Math.min(left, window.innerWidth - width - 12)), top: Math.max(12, Math.min(anchor.top, window.innerHeight - height - 12)) })
    }
    function outside(e: PointerEvent) {
      if (!trigger.current?.contains(e.target as Node) && !panel.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setOpen(false); trigger.current?.focus() }
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape, true)
    return () => {
      window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true)
      document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true)
    }
  }, [open])
  return <>
    <button ref={trigger} type="button" className="language-trigger" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>{tr('Language')} <span aria-hidden="true">›</span></button>
    {open && createPortal(<div ref={panel} id={id} className="language-panel" data-language-menu-panel="" style={position} role="group" aria-label={tr('Language')}>
      {choices.map(([code, label]) => <button type="button" key={code} lang={code} aria-pressed={i18n.language === code} onClick={() => { changeLanguage(code); setOpen(false); trigger.current?.focus() }}>{label} {i18n.language === code && '✓'}</button>)}
    </div>, document.body)}
  </>
}
