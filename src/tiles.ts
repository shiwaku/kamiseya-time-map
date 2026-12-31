import { FetchSource, PMTiles, type Source } from 'pmtiles'
import aiURL from './data/20261222-ai.pmtiles?url'
import directURL from './data/20261222-direct.pmtiles?url'
import twoPassURL from './data/20261222-two-pass.pmtiles?url'
import { aiId, directId, twoPassId, overlay } from './catalog.ts'

// Bound every Range read, including the archive header and directory.
class TimedSource extends FetchSource {
  override async getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 12500)
    const stop = () => controller.abort()
    if (signal?.aborted) stop()
    else signal?.addEventListener('abort', stop, { once: true })
    try {
      return await super.getBytes(offset, length, controller.signal, etag)
    } finally {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', stop)
    }
  }
}

// The standalone HTML embeds the archive. Decode just the requested part
// (four base64 characters represent three bytes), including unaligned reads.
function embeddedTiles(url: string, key: string): Source {
  const base = url.indexOf(',') + 1
  return {
    getKey: () => key,
    async getBytes(offset, length) {
      const first = base + Math.floor(offset / 3) * 4
      const end = base + Math.ceil((offset + length) / 3) * 4
      const bytes = atob(url.slice(first, end)).slice(offset % 3, offset % 3 + length)
      return { data: Uint8Array.from(bytes, c => c.charCodeAt(0)).buffer }
    },
  }
}

export function aiTiles() {
  const archives = new Map<string, PMTiles>()
  for (const [id, url] of [[aiId, aiURL], [directId, directURL], [twoPassId, twoPassURL]]) {
    archives.set(id, new PMTiles(url.startsWith('data:') ? embeddedTiles(url, id) : new TimedSource(url)))
  }
  return archives
}

// One directory and tile request for the two views. MapLibre transfers the returned
// buffer to a worker, so give each view its own copy. Nothing is persisted.
export class OptimalTiles {
  private archive = new PMTiles(new TimedSource(overlay.url))
  private cache = new Map<string, Promise<ArrayBuffer>>()

  async read(z: number, x: number, y: number, signal: AbortSignal) {
    const key = [z, x, y].join('/')
    let load = this.cache.get(key)
    if (!load) {
      load = this.archive.getZxy(z, x, y).then(tile => tile?.data ?? new ArrayBuffer(0))
      this.cache.set(key, load)
      if (this.cache.size > 48) this.cache.delete(this.cache.keys().next().value!)
    }
    try {
      const bytes = await load
      signal.throwIfAborted()
      return bytes.slice(0)
    } catch (error) {
      if (!signal.aborted && this.cache.get(key) === load) this.cache.delete(key)
      throw error
    }
  }
}
