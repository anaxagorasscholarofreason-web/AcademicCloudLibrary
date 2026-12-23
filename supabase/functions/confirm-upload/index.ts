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
    const { data: document, error } = await db.from('documents').select('id,user_id,module_id,section,folder_id,part,name,mime_type,size_bytes,r2_key,status,created_at,updated_at').eq('id', documentId).eq('user_id', user.id).maybeSingle()
    if (error || !document) return json({ error: 'Upload record not found.' }, 404)
    if (document.status === 'ready') return json({ document })
    const response = await signedR2Request('HEAD', document.r2_key)
    if (!response.ok) return json({ error: 'The uploaded file is not available in storage yet. Retry confirmation.' }, 409)
    const actualSize = Number(response.headers.get('content-length'))
    if (!Number.isSafeInteger(actualSize) || actualSize !== Number(document.size_bytes)) {
      const storageDelete = await signedR2Request('DELETE', document.r2_key)
      if (!storageDelete.ok && storageDelete.status !== 404) throw new Error('Could not remove the mismatched uploaded file.')
      const { error: rowDeleteError } = await db.from('documents').delete().eq('id', documentId).eq('user_id', user.id)
      if (rowDeleteError) throw new Error('Could not remove the mismatched document record.')
      return json({ error: 'The uploaded file size did not match the selected file.' }, 422)
    }
    const { data: ready, error: updateError } = await db.from('documents').update({ status: 'ready', updated_at: new Date().toISOString() }).eq('id', documentId).eq('user_id', user.id).select('id,user_id,module_id,section,folder_id,part,name,mime_type,size_bytes,status,created_at,updated_at').single()
    if (updateError) throw new Error('The file uploaded, but its record could not be marked ready.')
    return json({ document: ready })
  } catch (error) {
    console.error('[confirm-upload] failed', error instanceof Error ? error.message : 'Unknown error')
    return json({ error: 'Something went wrong. Please try again.' }, 500)
  }
})
