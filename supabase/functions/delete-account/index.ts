import { authenticatedUser, json, options, serviceClient, signedR2Request } from '../_shared/documents.ts'

const pageSize = 1000

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return options(request)!
  try {
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405)
    // The user id comes only from the verified token, never from the request body.
    const user = await authenticatedUser(request)
    if (!user) return json({ error: 'Authentication is required.' }, 401)
    const body = await request.json().catch(() => null)
    if (body?.confirm !== 'DELETE') return json({ error: 'Confirmation is required.' }, 400)
    const db = serviceClient()

    // 1. R2 files. Rows stay until the user is deleted, so a retry finds them again.
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await db.from('documents').select('id,r2_key')
        .eq('user_id', user.id).order('id').range(from, from + pageSize - 1)
      if (error) throw new Error('Could not list documents.')
      for (let i = 0; i < data.length; i += 20) {
        await Promise.all(data.slice(i, i + 20).map(async ({ r2_key }) => {
          const response = await signedR2Request('DELETE', r2_key)
          if (!response.ok && response.status !== 404) throw new Error('Could not delete a stored file.')
        }))
      }
      if (data.length < pageSize) break
    }

    // 2. Avatars and banners.
    const avatars = db.storage.from('avatars')
    for (;;) {
      const { data, error } = await avatars.list(user.id, { limit: pageSize })
      if (error) throw new Error('Could not list profile images.')
      if (!data.length) break
      const { data: removed, error: removeError } = await avatars.remove(data.map(file => `${user.id}/${file.name}`))
      if (removeError || !removed?.length) throw new Error('Could not delete profile images.')
    }

    // 3. The account. Database rows cascade from auth.users.
    const { error } = await db.auth.admin.deleteUser(user.id)
    if (error) throw new Error('Could not delete the account.')
    return json({ deleted: true })
  } catch (error) {
    console.error('[delete-account] failed', error instanceof Error ? error.message : 'Unknown error')
    return json({ error: 'Something went wrong. Please try again.' }, 500)
  }
})
