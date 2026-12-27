'use client'

import { useMemo } from 'react'
import { OptionButtons } from './ui'
import { TLO, DUBINE_STOPE, preporuciTemelje } from '@/lib/statika/temelji'
import { IzborZidova, IzborOkoline } from './StatikaPanel'
import { knm2, udarVetra } from './IzborTereta'

const cm = (v) => Math.round(v * 100)
const Naslov = ({ children }) => <p className="mb-1.5 text-xs font-medium text-gray-600">{children}</p>

// Presek kroz stopu: širina popreko hale i dubina u razmeri
function Skica({ stopa }) {
  const k = 100 / Math.max(stopa.a, 1.4)
  const [w, h] = [stopa.a * k, stopa.h * k]
  const x = 80 - w / 2
  return (
    <svg viewBox={`0 0 160 ${h + 78}`} className="h-36 w-40 shrink-0" role="img" aria-label={`Presek stope: ${cm(stopa.a)} cm široka, ${cm(stopa.h)} cm duboka`}>
      <rect x="0" y="40" width="160" height={h + 12} fill="#e7dcc9" />
      <rect x={x} y="40" width={w} height={h} fill="#c4c8cd" stroke="#6b7280" />
      <rect x="76" y="2" width="8" height="35" fill="#1f3a5f" />
      <rect x="69" y="37" width="22" height="3" fill="#1f3a5f" />
      {[72, 88].map((ax) => <line key={ax} x1={ax} x2={ax} y1="34" y2={40 + 0.3 * k} stroke="#b91c1c" strokeWidth="1.5" />)}
      <line x1="0" x2="160" y1="40" y2="40" stroke="#78716c" strokeWidth="1" />
      <text x="80" y={h + 66} textAnchor="middle" fontSize="11" fill="#111827">{cm(stopa.a)} cm</text>
      <text x="80" y={44 + h / 2 + (0.3 * k) / 2} textAnchor="middle" fontSize="11" fill="#111827">{cm(stopa.h)} cm</text>
    </svg>
  )
}

/** Preporučena veličina betonskih stopa ispod stubova */
export default function BetonskeStope({ rez, racuna, greska, p, setP, imaLetve, visina, promeniTeret }) {
  const set = (x) => setP((prev) => ({ ...prev, ...x }))
  const { tlo, dubina } = p
  const preporuka = useMemo(() => (rez ? preporuciTemelje(rez, { tlo, dubina }) : null), [rez, tlo, dubina])
  const zatvorena = rez?.model.zatvorena
  return (
    <div className="space-y-4 text-sm text-gray-700">
      {greska && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">Proračun nije uspeo: {greska}</p>}
      {!preporuka && !greska && <p className="text-gray-500">{racuna ? 'Računam…' : 'Unesi dimenzije hale.'}</p>}
      {preporuka && (
        <div className={`flex flex-wrap items-center gap-4 rounded-lg border border-gray-200 bg-gray-50 p-3 transition-opacity ${racuna ? 'opacity-50' : ''}`}>
          {preporuka.redovi[0].stopa && <Skica stopa={preporuka.redovi[0].stopa} />}
          <div className="min-w-0 flex-1 basis-52 space-y-2">
            {preporuka.redovi.map((r) => (
              <div key={r.naziv}>
                <p className="text-gray-600">{r.naziv}, {r.broj} kom</p>
                <p className="text-xl font-bold tabular-nums text-gray-900">
                  {r.stopa ? `${cm(r.stopa.a)} × ${cm(r.stopa.b)} × ${cm(r.stopa.h)} cm` : 'veće od 4 m, treba drugačiji temelj'}
                </p>
                {r.stopa && r.stopa.a !== r.stopa.b && <p className="text-xs text-gray-500">Duža strana ide popreko hale.</p>}
              </div>
            ))}
            {preporuka.beton != null && <p className="tabular-nums">Ukupno oko <b className="text-gray-900">{preporuka.beton.toFixed(1).replace('.', ',')} m³</b> betona</p>}
          </div>
        </div>
      )}
      {rez && (
        <p>
          Računato za {zatvorena ? <b>zatvorenu</b> : <b>otvorenu</b>} halu i udare vetra do {udarVetra(p.vb, visina, p.teren)} km/h.
          {!zatvorena && ' Ako će se hala kasnije zatvoriti, izaberi „Sve zatvoreno“, jer stope tada moraju biti veće.'}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Naslov>Sneg i vetar</Naslov>
          <div className="flex items-center justify-between gap-3">
            <p className="tabular-nums text-gray-900">
              <b className="font-semibold">{p.rucno ? 'Izabrana jačina' : p.mesto}</b>
              <span className="block text-xs text-gray-600">Sneg {knm2(p.sk)} kN/m², vetar {p.vb} m/s</span>
            </p>
            <button type="button" onClick={promeniTeret} className="min-h-[46px] shrink-0 rounded-md border border-gray-300 bg-white px-4 text-[15px] font-medium text-gray-900 hover:border-gray-500">Promeni</button>
          </div>
        </div>
        <div><Naslov>Zidovi</Naslov><IzborZidova p={p} set={set} imaLetve={imaLetve} /></div>
        <div><Naslov>Dubina stope (cm)</Naslov><OptionButtons ariaLabel="Dubina stope" value={dubina} onChange={(v) => set({ dubina: v })} options={DUBINE_STOPE.map((v) => ({ value: v, label: String(v), suggested: v === 80 }))} /></div>
        <div>
          <Naslov>Zemlja</Naslov>
          <OptionButtons ariaLabel="Zemlja" value={tlo} onChange={(v) => set({ tlo: v })} options={Object.entries(TLO).map(([value, t]) => ({ value, label: t.naziv }))} />
          <p className="mt-1.5 text-xs text-gray-500">{TLO[tlo].opis[0].toUpperCase() + TLO[tlo].opis.slice(1)}, nosi do {TLO[tlo].dozvoljeno} kPa (oko {String(TLO[tlo].dozvoljeno / 100).replace('.', ',')} kg/cm²).</p>
        </div>
        <div><Naslov>Okolina hale</Naslov><IzborOkoline p={p} set={set} /></div>
      </div>
      <p className="text-xs leading-relaxed text-gray-500">
        Veličinu skoro uvek određuje vetar, koji hoće da prevrne stub, a stopa ga drži svojom težinom. Zato veći stub ne traži uvek veću stopu, a viša hala traži.
        Pomoć zemlje sa strane nije računata, pa je preporuka na sigurnoj strani. Dno stope mora biti ispod zone smrzavanja, u Srbiji obično 80 cm.
        Ovo je početni podatak za dogovor i predmer. Armaturu, ankere i tlo na licu mesta potvrđuje statičar.
      </p>
    </div>
  )
}
