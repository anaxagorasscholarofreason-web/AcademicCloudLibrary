import { createClient } from 'npm:@supabase/supabase-js@2'
import { AwsClient } from 'npm:aws4fetch@1.0.20'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
export const allowedMimeTypes = new Set([
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
])
export const maxDocumentBytes = 50 * 1024 * 1024

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'content-type': 'application/json; charset=utf-8' } })
}
export function options(request: Request) { return request.method === 'OPTIONS' ? new Response(null, { status: 204, headers: corsHeaders }) : null }
export function serviceClient() {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Supabase function database is not configured.')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}
export async function authenticatedUser(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return null
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_ANON_KEY')
  if (!url || !key) throw new Error('Supabase authentication is not configured.')
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.auth.getUser(token)
  return error ? null : data.user
}
export function r2Config() {
  const account = Deno.env.get('R2_ACCOUNT_ID')
  const accessKeyId = Deno.env.get('R2_ACCESS_KEY_ID')
  const secretAccessKey = Deno.env.get('R2_SECRET_ACCESS_KEY')
  const bucket = Deno.env.get('R2_BUCKET')
  if (!account || !accessKeyId || !secretAccessKey || !bucket) throw new Error('R2 storage is not configured.')
  const endpoint = `https://${account}.r2.cloudflarestorage.com`
  const aws = new AwsClient({ accessKeyId, secretAccessKey, region: 'auto', service: 's3' })
  return { endpoint, bucket, aws }
}
export function objectUrl(endpoint: string, bucket: string, key: string) {
  return `${endpoint}/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`
}
export async function presign(method: 'PUT' | 'GET', url: string, expires: number, headers: Record<string, string> = {}, responseHeaders: Record<string, string> = {}) {
  const signedUrl = new URL(url)
  signedUrl.searchParams.set('X-Amz-Expires', String(expires))
  for (const [name, value] of Object.entries(responseHeaders)) signedUrl.searchParams.set(name, value)
  const config = r2Config()
  const request = await config.aws.sign(signedUrl.toString(), { method, headers, aws: { signQuery: true, allHeaders: method === 'PUT' } })
  return request.url
}
export async function signedR2Request(method: 'HEAD' | 'DELETE', key: string) {
  const { endpoint, bucket, aws } = r2Config()
  return aws.fetch(objectUrl(endpoint, bucket, key), { method })
}
export function sanitizeFileName(input: string) {
  const safe = Array.from(input.normalize('NFKC').replace(/[\\/]/g, '_'), (character) => {
    const code = character.charCodeAt(0)
    return code < 32 || code === 127 ? '_' : character
  }).join('').replace(/\.\.+/g, '.').trim().slice(0, 180)
  return safe || 'document'
}
export function targetFolderIsValid(moduleId: string, section: string, folderId: string) {
  if (!moduleId || !section || !folderId) return false
  const slug = section.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const prefix = `${moduleId}-${slug}-`
  if (!folderId.startsWith(prefix)) return false
  const number = folderId.slice(prefix.length)
  if (!/^\d{2,}$/.test(number)) return false
  const parsed = Number(number)
  return parsed === 1 ? number === '01' : parsed >= 2 && number === String(parsed).padStart(2, '0')
}
