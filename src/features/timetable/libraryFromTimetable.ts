import type { Folder, Module, TimetableSession } from '../../data/library'

type ProposalModule = { id: string; name: string; instructor?: string }
type ProposalSession = TimetableSession & { id: string }
export const moduleSymbols = ['∫', 'ϟ', '⌁', '</>', '◇', '◉']
export function slug(value: string) { return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `module-${Date.now()}` }
export function folderId(moduleId: string, section: string) { return `${moduleId}-${section.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-01` }
export function makeLibrary(proposalModules: ProposalModule[], proposalSessions: ProposalSession[]) {
  const generatedModules: Module[] = proposalModules.map((proposal, index) => {
    const id = slug(proposal.id || proposal.name)
    const sectionNames = [...new Set(proposalSessions.filter((session) => session.moduleId === proposal.id).map((session) => session.type === 'Lecture' || session.type === 'Cours' ? 'Lectures' : session.type === 'Project' ? 'Projects' : session.type))]
    const sections = sectionNames.length ? sectionNames : ['Lectures', 'TD', 'TP']
    const folders: Folder[] = sections.map((section) => ({ id: folderId(id, section), label: section === 'Lectures' ? 'Chapter 01' : section === 'TD' ? 'Series 01' : section === 'Projects' ? 'Project 01' : 'TP 01', detail: 'Empty', kind: section === 'Lectures' ? 'chapter' : section === 'TD' ? 'series' : 'practical' }))
    return { id, name: proposal.name.trim() || 'New module', instructor: proposalSessions.find((session) => session.moduleId === proposal.id)?.professor || proposal.instructor || 'From your timetable', room: proposalSessions.find((session) => session.room)?.room || 'Room to confirm', accent: '#ffffff', accentSoft: '#252525', symbol: moduleSymbols[index % moduleSymbols.length], sections, folders }
  })
  const generatedSchedule: TimetableSession[] = proposalSessions.filter((session) => generatedModules.some((module) => module.id === slug(session.moduleId))).map((session) => {
    const moduleName = proposalModules.find((module) => module.id === session.moduleId)?.name.trim() || 'New module'
    return { title: session.title?.trim() || `${moduleName} ${session.type}`, day: session.day, date: session.date, start: session.start, end: session.end, module: moduleName, professor: session.professor, type: session.type, room: session.room, moduleId: slug(session.moduleId) }
  })
  return { modules: generatedModules, timetable: generatedSchedule }
}
