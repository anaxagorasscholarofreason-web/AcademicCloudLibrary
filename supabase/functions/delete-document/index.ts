import { authenticatedUser, json, options, serviceClient, signedR2Request } from '../_shared/documents.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return options(request)!
  try {
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405)
    const user = await authenticatedUser(request)
    if (!user) return json({ error: 'Authentication is required.' }, 401)
    const { documentId } = await request.json()
    if (typeof documentId !== 'string') return json({ error: 'A document ID is required.' }, 400)
    const db = serviceClient()
    const { data: document, error } = await db.from('documents').select('id,r2_key').eq('id', documentId).eq('user_id', user.id).maybeSingle()
    if (error || !document) return json({ error: 'Document not found.' }, 404)
    const response = await signedR2Request('DELETE', document.r2_key)
    if (!response.ok && response.status !== 404) return json({ error: 'Storage could not delete the file. The document record was kept.' }, 502)
    const { error: deleteError } = await db.from('documents').delete().eq('id', documentId).eq('user_id', user.id)
    if (deleteError) throw new Error('The file was removed from storage, but its record could not be deleted.')
    return json({ deleted: true })
  } catch (error) {
    console.error('[delete-document] failed', error instanceof Error ? error.message : 'Unknown error')
    return json({ error: error instanceof Error ? error.message : 'Could not delete the document.' }, 500)
  }
})
