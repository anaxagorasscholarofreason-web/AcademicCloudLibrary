export type Folder = {
  id: string
  label: string
  detail: string
  kind: 'chapter' | 'series' | 'practical'
}

export type StudyDocument = {
  id: string
  title: string
  moduleId: string
  section: string
  folderId: string
  kind: 'PDF' | 'Photo set'
  updated: string
  pages: number
  description: string
}

export type Module = {
  id: string
  name: string
  short: string
  instructor: string
  room: string
  accent: string
  accentSoft: string
  symbol: string
  sections: string[]
  folders: Folder[]
}

export const modules: Module[] = [
  {
    id: 'calculus', name: 'Calculus', short: 'MAT 204', instructor: 'Dr. Amara Diallo',
    room: 'Bâtiment C · 204', accent: '#b9a5ff', accentSoft: '#322a4c', symbol: '∫',
    sections: ['Lectures', 'TD', 'TP'],
    folders: [
      { id: 'limits', label: 'Chapter 01 · Limits', detail: '4 documents', kind: 'chapter' },
      { id: 'derivatives', label: 'Chapter 02 · Derivatives', detail: '2 documents', kind: 'chapter' },
      { id: 'series-01', label: 'Series 01', detail: '3 documents', kind: 'series' },
      { id: 'series-02', label: 'Series 02', detail: '2 documents', kind: 'series' },
      { id: 'tp-01', label: 'TP 01 · Function study', detail: '1 document', kind: 'practical' },
    ],
  },
  {
    id: 'physics', name: 'Physics', short: 'PHY 212', instructor: 'Prof. Louis Martin',
    room: 'Amphi A · 12', accent: '#83d9c6', accentSoft: '#203d3a', symbol: 'ϟ',
    sections: ['Lectures', 'TD', 'TP'],
    folders: [
      { id: 'mechanics', label: 'Chapter 01 · Mechanics', detail: '5 documents', kind: 'chapter' },
      { id: 'electrostatics', label: 'Chapter 02 · Electrostatics', detail: '2 documents', kind: 'chapter' },
      { id: 'series-03', label: 'Series 01', detail: '2 documents', kind: 'series' },
      { id: 'tp-02', label: 'TP 01 · Pendulum', detail: '2 documents', kind: 'practical' },
    ],
  },
  {
    id: 'electronics', name: 'Electronics', short: 'ELN 105', instructor: 'Dr. Camille Bernard',
    room: 'Lab 3 · North wing', accent: '#f4b47f', accentSoft: '#47372d', symbol: '⌁',
    sections: ['Lectures', 'TD', 'TP'],
    folders: [
      { id: 'circuits', label: 'Chapter 01 · Circuit laws', detail: '3 documents', kind: 'chapter' },
      { id: 'amplifiers', label: 'Chapter 02 · Amplifiers', detail: '1 document', kind: 'chapter' },
      { id: 'series-04', label: 'Series 01', detail: '2 documents', kind: 'series' },
      { id: 'tp-03', label: 'TP 01 · Kirchhoff', detail: '3 documents', kind: 'practical' },
    ],
  },
  {
    id: 'computer-science', name: 'Computer Science', short: 'INF 110', instructor: 'Prof. Nora Petit',
    room: 'Aile Est · 301', accent: '#f28fa6', accentSoft: '#492e3d', symbol: '</>',
    sections: ['Lectures', 'TD', 'Projects'],
    folders: [
      { id: 'algorithms', label: 'Chapter 01 · Algorithms', detail: '3 documents', kind: 'chapter' },
      { id: 'complexity', label: 'Chapter 02 · Complexity', detail: '2 documents', kind: 'chapter' },
      { id: 'series-05', label: 'Series 01', detail: '4 documents', kind: 'series' },
      { id: 'project-01', label: 'Project 01 · Sorting', detail: '1 document', kind: 'practical' },
    ],
  },
]

export const documents: StudyDocument[] = [
  { id: 'doc-calculus-1', title: 'Limits & continuity', moduleId: 'calculus', section: 'Lectures', folderId: 'limits', kind: 'PDF', updated: 'Today · 10:42', pages: 8, description: 'Lecture notes covering limit laws, one-sided limits, and continuity at a point.' },
  { id: 'doc-calculus-2', title: 'Series 02 · Integration', moduleId: 'calculus', section: 'TD', folderId: 'series-02', kind: 'PDF', updated: 'Yesterday', pages: 5, description: 'Exercises on integration by parts, substitution, and improper integrals.' },
  { id: 'doc-calculus-3', title: 'Board notes · Derivatives', moduleId: 'calculus', section: 'Lectures', folderId: 'derivatives', kind: 'Photo set', updated: 'Mon, 14 Dec', pages: 6, description: 'Classroom board photos with worked derivative examples.' },
  { id: 'doc-physics-1', title: 'Pendulum measurements', moduleId: 'physics', section: 'TP', folderId: 'tp-02', kind: 'PDF', updated: 'Tue, 15 Dec', pages: 4, description: 'Lab observations, measurements, and period calculations for a simple pendulum.' },
  { id: 'doc-physics-2', title: 'Electrostatics · Gauss law', moduleId: 'physics', section: 'Lectures', folderId: 'electrostatics', kind: 'Photo set', updated: 'Fri, 11 Dec', pages: 7, description: 'Board notes on electric flux and applying Gauss law to symmetric charge distributions.' },
  { id: 'doc-electronics-1', title: 'Kirchhoff exercise set', moduleId: 'electronics', section: 'TD', folderId: 'series-04', kind: 'PDF', updated: 'Today · 09:15', pages: 3, description: 'Practice problems applying Kirchhoff current and voltage laws to circuit loops.' },
  { id: 'doc-electronics-2', title: 'TP 01 · Circuit measurements', moduleId: 'electronics', section: 'TP', folderId: 'tp-03', kind: 'PDF', updated: 'Wed, 9 Dec', pages: 6, description: 'Lab guide and measurement table for a two-loop circuit.' },
  { id: 'doc-cs-1', title: 'Sorting algorithms', moduleId: 'computer-science', section: 'Lectures', folderId: 'algorithms', kind: 'PDF', updated: 'Thu, 10 Dec', pages: 9, description: 'Class notes comparing merge sort, insertion sort, and their complexity.' },
]

export type TimetableSession = {
  title?: string
  professor?: string
  day: string
  date: string
  start: string
  end: string
  module: string
  type: string
  room: string
  moduleId: string
}

export const timetable: TimetableSession[] = [
  { day: 'MON', date: '14', start: '08:30', end: '10:00', module: 'Calculus', type: 'TD', room: 'C · 204', moduleId: 'calculus' },
  { day: 'MON', date: '14', start: '10:15', end: '12:15', module: 'Physics', type: 'Lecture', room: 'Amphi A', moduleId: 'physics' },
  { day: 'TUE', date: '15', start: '09:00', end: '11:00', module: 'Electronics', type: 'TP', room: 'Lab 3', moduleId: 'electronics' },
  { day: 'TUE', date: '15', start: '14:00', end: '15:30', module: 'Computer Science', type: 'TD', room: 'East · 301', moduleId: 'computer-science' },
  { day: 'WED', date: '16', start: '08:30', end: '10:30', module: 'Calculus', type: 'Lecture', room: 'Amphi B', moduleId: 'calculus' },
  { day: 'WED', date: '16', start: '11:00', end: '13:00', module: 'Physics', type: 'TP', room: 'Lab 2', moduleId: 'physics' },
  { day: 'THU', date: '17', start: '10:00', end: '11:30', module: 'Electronics', type: 'TD', room: 'C · 108', moduleId: 'electronics' },
  { day: 'THU', date: '17', start: '13:30', end: '15:30', module: 'Computer Science', type: 'Lecture', room: 'East · 301', moduleId: 'computer-science' },
  { day: 'FRI', date: '18', start: '09:00', end: '11:00', module: 'Calculus', type: 'TP', room: 'Lab 1', moduleId: 'calculus' },
]
