const TYPE_PATTERN = '(lectures?|cours|cm|td|tp)'

function canonicalClassType(value: string) {
  const normalized = value.toLowerCase()
  if (normalized === 'cm' || normalized === 'cours') return 'Cours'
  if (normalized === 'lecture' || normalized === 'lectures') return 'Lecture'
  return normalized.toUpperCase()
}

export function stripClassType(rawName: string): { name: string; type?: string } {
  const original = rawName.trim().replace(/\s+/g, ' ')
  const typeOnly = original.match(new RegExp(`^${TYPE_PATTERN}$`, 'i'))
  if (typeOnly) return { name: original, type: canonicalClassType(typeOnly[1]) }
  let name = original
  let type: string | undefined

  for (let pass = 0; pass < 2; pass += 1) {
    const leading = name.match(new RegExp(`^${TYPE_PATTERN}\\b[\\s\\-:·/]*(.*)$`, 'i'))
    if (leading) {
      const cleaned = leading[2].trim().replace(/[\s\-:·/]+$/g, '').trim()
      const detectedType = canonicalClassType(leading[1])
      if (!cleaned) return { name: original, type: type ?? detectedType }
      if (cleaned) {
        type ??= detectedType
        name = cleaned
        continue
      }
    }

    const trailing = name.match(new RegExp(`^(.*?)[\\s\\-:·/]+${TYPE_PATTERN}$`, 'i'))
    if (trailing) {
      const cleaned = trailing[1].trim().replace(/[\s\-:·/]+$/g, '').trim()
      const detectedType = canonicalClassType(trailing[2])
      if (!cleaned) return { name: original, type: type ?? detectedType }
      if (cleaned) {
        type ??= detectedType
        name = cleaned
        continue
      }
    }
    break
  }

  return { name: name || original, type }
}
