const MAX_FILE_BYTES = 5 * 1024 * 1024
const GEMINI_MODEL = 'gemini-3.5-flash-lite'
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'application/pdf'])
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const DAYS: Record<string, string> = {
  mon: 'MON', monday: 'MON', tue: 'TUE', tuesday: 'TUE', wed: 'WED', wednesday: 'WED',
  thu: 'THU', thursday: 'THU', fri: 'FRI', friday: 'FRI', sat: 'SAT', saturday: 'SAT', sun: 'SUN', sunday: 'SUN',
}
const CLASS_TYPES: Record<string, string> = {
  lecture: 'Lecture', cours: 'Cours', cm: 'Cours', td: 'TD', tp: 'TP',
}

type ParsedSession = {
  day: string
  start: string
  end: string
  moduleName: string
  type: string
  room?: string
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'content-type': 'application/json; charset=utf-8' },
  })
}

function normalizeModuleName(value: string) {
  return value.trim().replace(/\s+/g, ' ').split(' ').map((word) => {
    if (/^[A-Z0-9]{2,4}$/.test(word)) return word
    return word.charAt(0).toLocaleUpperCase() + word.slice(1).toLocaleLowerCase()
  }).join(' ')
}

function stripClassType(rawName: string): { name: string; type?: string } {
  const original = rawName.trim().replace(/\s+/g, ' ')
  const pattern = '(lectures?|cours|cm|td|tp)'
  const typeOnly = original.match(new RegExp(`^${pattern}$`, 'i'))
  if (typeOnly) return { name: original, type: CLASS_TYPES[typeOnly[1].toLowerCase()] ?? 'Lecture' }
  let name = original
  let type: string | undefined

  for (let pass = 0; pass < 2; pass += 1) {
    const leading = name.match(new RegExp(`^${pattern}\\b[\\s\\-:·/]*(.*)$`, 'i'))
    if (leading) {
      const cleaned = leading[2].trim().replace(/[\s\-:·/]+$/g, '').trim()
      const detectedType = CLASS_TYPES[leading[1].toLowerCase()] ?? 'Lecture'
      if (!cleaned) return { name: original, type: type ?? detectedType }
      if (cleaned) {
        type ??= detectedType
        name = cleaned
        continue
      }
    }

    const trailing = name.match(new RegExp(`^(.*?)[\\s\\-:·/]+${pattern}$`, 'i'))
    if (trailing) {
      const cleaned = trailing[1].trim().replace(/[\s\-:·/]+$/g, '').trim()
      const detectedType = CLASS_TYPES[trailing[2].toLowerCase()] ?? 'Lecture'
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

function timeToMinutes(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

function extractGeminiText(payload: unknown) {
  const data = payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
  return data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? ''
}

function safeErrorText(error: unknown, secret?: string) {
  const message = typeof error === 'string' ? error : error instanceof Error ? error.message : 'Unknown error'
  return (secret ? message.split(secret).join('[redacted]').split(encodeURIComponent(secret)).join('[redacted]') : message).slice(0, 240)
}

async function handleRequest(request: Request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...corsHeaders } })
  if (request.method !== 'POST') return jsonResponse({ error: 'Use POST to upload a timetable.' }, 405)

  const authorization = request.headers.get('authorization')
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!bearer) return jsonResponse({ error: 'Authentication is required.' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse({ error: 'Authentication service is not configured.' }, 500)
  }

  try {
    const authResponse = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, authorization: `Bearer ${bearer}` },
    })
    if (!authResponse.ok) return jsonResponse({ error: 'Authentication is required.' }, 401)
  } catch {
    return jsonResponse({ error: 'Could not verify the authenticated user.' }, 503)
  }

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return jsonResponse({ error: 'Send the timetable as multipart form data in a file field named "file".' }, 400)
  }
  const files = [...form.values()].filter((value): value is File => value instanceof File)
  const file = form.get('file')
  if (files.length !== 1 || !(file instanceof File)) {
    return jsonResponse({ error: 'Upload exactly one file in the "file" field.' }, 400)
  }
  if (!ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
    return jsonResponse({ error: 'Unsupported file type. Upload a PNG, JPG, or PDF.' }, 415)
  }
  if (file.size === 0) return jsonResponse({ error: 'The uploaded file is empty.' }, 400)
  if (file.size > MAX_FILE_BYTES) return jsonResponse({ error: 'The file is too large. Maximum size is 5 MB.' }, 413)

  const geminiApiKey = Deno.env.get('GEMINI_API_KEY')
  if (!geminiApiKey) return jsonResponse({ error: 'Timetable parsing is not configured yet.' }, 503)

  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    let binary = ''
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
    }
    const base64 = btoa(binary)
    const prompt = [
      'Read the attached timetable and return only the requested structured JSON.',
      'Extract one session per scheduled class. Use weekday codes MON, TUE, WED, THU, FRI, SAT, SUN.',
      'Use 24-hour HH:MM times. Use one of the existing class types: Lecture, Cours, TD, TP.',
      'moduleName must contain only the subject name and never a class type word (TD, TP, Cours, CM, or Lecture); put the class type only in type.',
      'Examples: block "TD analyse" means moduleName "Analyse", type "TD"; "Cours Electronique" means moduleName "Electronique", type "Cours"; "Analyse TP" means moduleName "Analyse", type "TP"; "CM Statique" means moduleName "Statique", type "Cours".',
      'Use an empty room string when no room is shown. Do not invent missing sessions or details.',
    ].join(' ')
    let geminiResponse: Response
    try {
      geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(geminiApiKey)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }, { inline_data: { mime_type: file.type.toLowerCase(), data: base64 } }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              sessions: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    day: { type: 'STRING' }, start: { type: 'STRING' }, end: { type: 'STRING' },
                    moduleName: { type: 'STRING', description: 'Subject name only. Exclude the class type, such as TD, TP, Cours, CM, or Lecture.' },
                    type: { type: 'STRING', description: 'Class type only: Lecture, Cours, TD, or TP.' },
                    room: { type: 'STRING' },
                  },
                  required: ['day', 'start', 'end', 'moduleName', 'type'],
                },
              },
            },
            required: ['sessions'],
          },
        },
        }),
      })
    } catch (error) {
      console.error('[parse-timetable] Gemini request failed', safeErrorText(error, geminiApiKey))
      return jsonResponse({ error: 'The timetable could not be parsed right now. Please try again later.' }, 502)
    }
    if (!geminiResponse.ok) {
      console.error('[parse-timetable] Gemini HTTP status', geminiResponse.status)
      let googleMessage = 'No short error message returned'
      try {
        const errorPayload = await geminiResponse.json() as { error?: { message?: unknown } }
        if (typeof errorPayload.error?.message === 'string' && errorPayload.error.message.trim()) {
          googleMessage = safeErrorText(errorPayload.error.message, geminiApiKey).replace(/\s+/g, ' ')
        }
      } catch (error) {
        console.error('[parse-timetable] Google error body JSON parse error', safeErrorText(error, geminiApiKey))
      }
      console.error('[parse-timetable] Google short error message', googleMessage)
      return jsonResponse({ error: 'The timetable could not be parsed right now. Please try again later.' }, 502)
    }

    let geminiPayload: unknown
    try {
      geminiPayload = await geminiResponse.json()
    } catch (error) {
      console.error('[parse-timetable] Gemini response JSON parse error', safeErrorText(error, geminiApiKey))
      return jsonResponse({ error: 'The timetable could not be parsed right now. Please try again later.' }, 502)
    }
    const rawText = extractGeminiText(geminiPayload)
    let parsed: { sessions?: unknown }
    try {
      parsed = JSON.parse(rawText)
    } catch (error) {
      console.error('[parse-timetable] Structured session JSON parse error', safeErrorText(error, geminiApiKey))
      return jsonResponse({ error: 'The parser returned an invalid response. Please try again.' }, 502)
    }
    if (!Array.isArray(parsed.sessions)) {
      console.error('[parse-timetable] Structured response validation error', 'sessions must be an array')
      return jsonResponse({ error: 'The parser did not return a session list.' }, 502)
    }

    const sessions: ParsedSession[] = []
    const warnings: string[] = []
    parsed.sessions.forEach((candidate, index) => {
      const row = candidate as Partial<ParsedSession> | null
      const label = `Session ${index + 1}`
      if (!row || typeof row !== 'object') {
        console.error('[parse-timetable] Session validation error', { session: index + 1, field: 'session object' })
        warnings.push(`${label}: invalid session data was skipped.`)
        return
      }
      const day = typeof row.day === 'string' ? DAYS[row.day.trim().toLowerCase()] : undefined
      const start = typeof row.start === 'string' ? row.start.trim() : ''
      const end = typeof row.end === 'string' ? row.end.trim() : ''
      const startMinutes = timeToMinutes(start)
      const endMinutes = timeToMinutes(end)
      const strippedModule = typeof row.moduleName === 'string' ? stripClassType(row.moduleName) : { name: '' }
      const moduleName = typeof row.moduleName === 'string' ? normalizeModuleName(strippedModule.name) : ''
      const parsedType = typeof row.type === 'string' ? CLASS_TYPES[row.type.trim().toLowerCase()] : undefined
      const type = strippedModule.type ?? parsedType
      let invalid = false

      if (!day) { console.error('[parse-timetable] Session validation error', { session: index + 1, field: 'day' }); warnings.push(`${label}: invalid or missing weekday; session skipped.`); invalid = true }
      if (startMinutes === null || endMinutes === null || startMinutes >= endMinutes) {
        console.error('[parse-timetable] Session validation error', { session: index + 1, field: 'start/end time' })
        warnings.push(`${label}: invalid time or end time is not later than start time; session skipped.`)
        invalid = true
      }
      if (!type) { console.error('[parse-timetable] Session validation error', { session: index + 1, field: 'type' }); warnings.push(`${label}: unknown class type "${typeof row.type === 'string' ? row.type.trim() : ''}"; session skipped.`); invalid = true }
      if (!moduleName) { console.error('[parse-timetable] Session validation error', { session: index + 1, field: 'moduleName' }); warnings.push(`${label}: missing module name; session skipped.`); invalid = true }
      if (invalid || !day || !type) return

      sessions.push({
        day,
        start,
        end,
        moduleName,
        type,
        ...(typeof row.room === 'string' && row.room.trim() ? { room: row.room.trim() } : {}),
      })
    })

    return jsonResponse({ sessions, warnings })
  } catch {
    return jsonResponse({ error: 'Timetable parsing failed. Please try again later.' }, 502)
  }
}

Deno.serve(async (request) => {
  try {
    return await handleRequest(request)
  } catch {
    return jsonResponse({ error: 'Timetable request failed. Please try again later.' }, 500)
  }
})
