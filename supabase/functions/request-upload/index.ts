import { authenticatedUser, allowedMimeTypes, json, maxDocumentBytes, objectUrl, options, presign, r2Config, sanitizeFileName, serviceClient, targetFolderIsValid } from '../_shared/documents.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return options(request)!
  try {
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405)
    const user = await authenticatedUser(request)
    if (!user) return json({ error: 'Authentication is required.' }, 401)
    const input = await request.json()
    const fileName = typeof input.fileName === 'string' ? sanitizeFileName(input.fileName) : ''
    const mimeType = typeof input.mimeType === 'string' ? input.mimeType.toLowerCase() : ''
    const sizeBytes = Number(input.sizeBytes)
    const moduleId = typeof input.moduleId === 'string' ? input.moduleId : ''
    const section = typeof input.section === 'string' ? input.section : ''
    const folderId = typeof input.folderId === 'string' ? input.folderId : ''
    const part = section === 'TD' ? (input.part === undefined ? 'series' : input.part) : 'series'
    if (part !== 'series' && part !== 'solution') return json({ error: 'Choose Series or Solution.' }, 400)
    if (!fileName || !allowedMimeTypes.has(mimeType)) return json({ error: 'Unsupported file type. Choose PDF, PNG, JPG, WebP, DOCX, PPTX, or XLSX.' }, 415)
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > maxDocumentBytes) return json({ error: 'File size must be between 1 byte and 50 MB.' }, 413)
    if (!targetFolderIsValid(moduleId, section, folderId)) return json({ error: 'Choose a valid module section folder.' }, 400)

    const db = serviceClient()
    const expectedSection = section === 'Lectures' ? ['Lecture', 'Cours'] : section === 'Projects' ? ['Project'] : [section]
    const { data: sessions, error: folderError } = await db.from('timetable_sessions').select('id').eq('user_id', user.id).eq('module_id', moduleId).in('type', expectedSection).limit(1)
    if (folderError) throw new Error('Could not verify the selected folder.')
    if (!sessions?.length) return json({ error: 'That folder is not part of your confirmed timetable.' }, 403)
    if (!folderId.endsWith('-01')) {
      const { data: folder, error: savedFolderError } = await db.from('folders').select('folder_id').eq('user_id', user.id).eq('module_id', moduleId).eq('section', section).eq('folder_id', folderId).maybeSingle()
      if (savedFolderError) throw new Error('Could not verify the selected folder.')
      if (!folder) return json({ error: 'That folder is not part of your library.' }, 403)
    }

    const documentId = crypto.randomUUID()
    const key = `users/${user.id}/${documentId}/${fileName}`
    const { error: insertError } = await db.from('documents').insert({ id: documentId, user_id: user.id, module_id: moduleId, section, folder_id: folderId, part, name: fileName, mime_type: mimeType, size_bytes: sizeBytes, r2_key: key, status: 'pending' })
    if (insertError) throw new Error('Could not create the document upload record.')
    const config = r2Config()
    const uploadUrl = await presign('PUT', objectUrl(config.endpoint, config.bucket, key), 300, { 'content-type': mimeType })
    return json({ documentId, uploadUrl })
  } catch (error) {
    console.error('[request-upload] failed', error instanceof Error ? error.message : 'Unknown error')
    return json({ error: 'Something went wrong. Please try again.' }, 500)
  }
})
