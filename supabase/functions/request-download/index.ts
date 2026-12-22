import { authenticatedUser, json, objectUrl, options, presign, r2Config, serviceClient, sanitizeFileName } from '../_shared/documents.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return options(request)!
  try {
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405)
    const user = await authenticatedUser(request)
    if (!user) return json({ error: 'Authentication is required.' }, 401)
    const { documentId } = await request.json()
    if (typeof documentId !== 'string') return json({ error: 'A document ID is required.' }, 400)
    const db = serviceClient()
    const { data: document, error } = await db.from('documents').select('id,name,mime_type,r2_key,status').eq('id', documentId).eq('user_id', user.id).maybeSingle()
    if (error || !document || document.status !== 'ready') return json({ error: 'Ready document not found.' }, 404)
    const config = r2Config()
    const fileName = sanitizeFileName(document.name)
    const asciiFallback = fileName.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'document'
    const disposition = `inline; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
    const downloadUrl = await presign('GET', objectUrl(config.endpoint, config.bucket, document.r2_key), 600, {}, { 'response-content-disposition': disposition, 'response-content-type': document.mime_type })
    return json({ downloadUrl })
  } catch (error) {
    console.error('[request-download] failed', error instanceof Error ? error.message : 'Unknown error')
    return json({ error: 'Something went wrong. Please try again.' }, 500)
  }
})
