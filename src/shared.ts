/** Récupère (une seule fois) le fichier partagé depuis une autre application Android. */
export async function takeShared(type?: string): Promise<File | null> {
  if (!('caches' in window)) return null
  const cache = await caches.open('shared')
  const res = await cache.match('./shared-file')
  if (!res) return null
  const mime = res.headers.get('Content-Type') ?? ''
  if (type && !mime.startsWith(type)) return null
  await cache.delete('./shared-file')
  return new File([await res.blob()], decodeURIComponent(res.headers.get('X-Name') ?? 'fichier'), { type: mime })
}
export async function sharedKind(): Promise<'photo' | 'import' | null> {
  if (!('caches' in window)) return null
  const res = await (await caches.open('shared')).match('./shared-file')
  return res ? (res.headers.get('Content-Type')?.startsWith('image/') ? 'photo' : 'import') : null
}
