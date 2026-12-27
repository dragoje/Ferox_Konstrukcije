'use client'

import { useEffect, useMemo, useState } from 'react'

/** Prekrivač preko 3D prikaza dok se video pravi */
export function VideoNapredak({ napredak, onPrekini }) {
  const posto = Math.round(napredak * 100)
  return (
    <div className="absolute inset-0 z-[35] flex items-end justify-center bg-slate-900/10 p-4">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-3 shadow-lg" role="status">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium tabular-nums text-slate-900">Pravim video... {posto}%</p>
          <button type="button" onClick={onPrekini} className="min-h-[36px] rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-800 hover:bg-slate-50">
            Prekini
          </button>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
          <div className="h-full bg-red-700" style={{ width: `${posto}%` }} />
        </div>
        <p className="mt-2 text-xs text-slate-600">Ostavite stranicu otvorenu dok ne bude gotovo.</p>
      </div>
    </div>
  )
}

/** Gotov video: pregled, slanje (otvara spisak aplikacija na telefonu) i čuvanje */
export function VideoGotov({ blob, ime, onZatvori }) {
  const [url, setUrl] = useState(null)
  const [greska, setGreska] = useState(null)
  const fajl = useMemo(() => new File([blob], ime, { type: 'video/mp4' }), [blob, ime])
  const mozeDaSalje = useMemo(() => {
    try { return Boolean(navigator.canShare?.({ files: [fajl] })) } catch { return false }
  }, [fajl])
  useEffect(() => {
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])

  const posalji = async () => {
    setGreska(null)
    try {
      await navigator.share({ files: [fajl] })
    } catch (err) {
      if (err.name !== 'AbortError') setGreska('Slanje nije uspelo. Sačuvajte video, pa ga pošaljite iz galerije.')
    }
  }
  const dugme = 'inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg px-4 text-sm font-semibold'
  return (
    <div className="mt-2 rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-900">
          Video je gotov <span className="font-normal tabular-nums text-slate-500">({(blob.size / 1e6).toFixed(1).replace('.', ',')} MB)</span>
        </p>
        <button type="button" onClick={onZatvori} className="min-h-[36px] px-2 text-sm font-medium text-slate-600 hover:text-slate-900">Zatvori</button>
      </div>
      {url && <video src={url} controls playsInline className="mx-auto max-h-[420px] w-full rounded-md bg-slate-900 object-contain" />}
      <div className="mt-3 flex flex-wrap gap-2">
        {mozeDaSalje && (
          <button type="button" onClick={posalji} className={`${dugme} bg-red-700 text-white hover:bg-red-800`}>Pošalji (Viber...)</button>
        )}
        {url && (
          <a href={url} download={ime} className={`${dugme} ${mozeDaSalje ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50' : 'bg-red-700 text-white hover:bg-red-800'}`}>
            Sačuvaj video
          </a>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {mozeDaSalje ? '„Pošalji“ otvara spisak aplikacija: izaberite Viber, pa kupca.' : 'Sačuvajte video, pa ga prevucite u Viber na računaru.'}
      </p>
      {greska && <p className="mt-2 text-sm text-red-700">{greska}</p>}
    </div>
  )
}
