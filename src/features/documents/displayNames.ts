export type DisplayNameDocument = { id: string; folderId: string; part: 'series' | 'solution'; customTitle: string | null; createdAt: string }

export function documentDisplayNames<T extends DisplayNameDocument>(documents: T[], folderLabels: ReadonlyMap<string, string>) {
  const groups = new Map<string, T[]>()
  for (const document of documents) {
    const key = `${document.folderId}\0${document.part}`
    groups.set(key, [...(groups.get(key) ?? []), document])
  }
  const names = new Map<string, string>()
  for (const group of groups.values()) {
    const ordered = [...group].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    const used = new Set<string>()
    const unique = (base: string) => {
      let candidate = base
      let suffix = 2
      while (used.has(candidate.toLocaleLowerCase())) candidate = `${base} · ${suffix++}`
      used.add(candidate.toLocaleLowerCase())
      return candidate
    }
    for (const document of ordered.filter((item) => item.customTitle?.trim())) names.set(document.id, unique(document.customTitle!.trim()))
    const first = ordered[0]
    const folderLabel = folderLabels.get(first.folderId) ?? 'Document'
    const base = first.part === 'solution' ? `${folderLabel} — Solution` : folderLabel
    let number = 1
    for (const document of ordered.filter((item) => !item.customTitle?.trim())) {
      let candidate = number === 1 ? base : `${base} · ${number}`
      while (used.has(candidate.toLocaleLowerCase())) candidate = `${base} · ${++number}`
      used.add(candidate.toLocaleLowerCase())
      names.set(document.id, candidate)
      number += 1
    }
  }
  return names
}
