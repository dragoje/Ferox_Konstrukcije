// Video montaže (MP4, H.264) napravljen u pregledaču, bez slanja na server.

export const VIDEO = { fps: 25, duzaStrana: 1080, ubrzanje: 1.6, najduze: 30, zadrzi: 2, bitrate: 2_500_000 }
const KODECI = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']

const paran = (x) => 2 * Math.round(x / 2)

/** Mere slike i trake sa nazivom koraka ispod nje, iz odnosa strana prikaza */
export function getMereVidea(width, height) {
  const k = VIDEO.duzaStrana / Math.max(width, height)
  const w = paran(width * k)
  const slika = paran(height * k)
  const traka = paran(Math.min(150, Math.max(96, w * 0.13)))
  return { w, slika, traka, h: slika + traka }
}

async function getKodek(width, height) {
  if (typeof VideoEncoder === 'undefined') return null
  for (const codec of KODECI) {
    const config = { codec, width, height, bitrate: VIDEO.bitrate, framerate: VIDEO.fps, avc: { format: 'avc' } }
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config
    } catch { /* probaj sledeći */ }
  }
  return null
}

/**
 * crtaj(i, brojKadrova) crta jedan kadar na `canvas`; naNapredak dobija 0–1; signal prekida izradu.
 * Vraća Blob (video/mp4) ili null ako je prekinuto.
 */
export async function napraviVideo({ canvas, brojKadrova, crtaj, naNapredak, signal }) {
  const { width, height } = canvas
  const config = await getKodek(width, height)
  if (!config) throw new Error('Ovaj pregledač ne može da napravi video. Otvorite kalkulator u novijem Chrome-u ili Safari-ju.')
  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer')
  const target = new ArrayBufferTarget()
  const muxer = new Muxer({ target, video: { codec: 'avc', width, height, frameRate: VIDEO.fps }, fastStart: 'in-memory' })
  let greska = null
  const encoder = new VideoEncoder({ output: (deo, meta) => muxer.addVideoChunk(deo, meta), error: (e) => { greska = e } })
  try {
    encoder.configure(config)
    const korak = 1e6 / VIDEO.fps
    for (let i = 0; i < brojKadrova; i++) {
      if (signal.aborted) return null
      if (greska) throw greska
      crtaj(i, brojKadrova)
      const kadar = new VideoFrame(canvas, { timestamp: Math.round(i * korak), duration: Math.round(korak) })
      encoder.encode(kadar, { keyFrame: i % (2 * VIDEO.fps) === 0 })
      kadar.close()
      naNapredak((i + 1) / brojKadrova)
      // Pusti stranicu da diše i sačekaj koder ako kasni
      do { await new Promise((r) => setTimeout(r, 0)) } while (encoder.encodeQueueSize > 4 && !greska && !signal.aborted)
    }
    await encoder.flush()
    if (greska) throw greska
    muxer.finalize()
    return new Blob([target.buffer], { type: 'video/mp4' })
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
}
