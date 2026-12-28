'use client'

import { OptionButtons } from './ui'
import { IzborTereta } from './IzborTereta'
import { TERENI } from '@/lib/statika/opterecenja'

export const POCETNA_PODESAVANJA = {
  // rucno: teret izabran po jačini, a ne po mestu; visinaM je nadmorska visina
  rucno: false, mesto: 'Beograd', okrug: 'Beograd', visinaM: 132, lat: 44.82, lon: 20.46, zvanicno: true,
  sk: 1, vb: 21, teren: 'otvoreno', zidovi: 'letve', puno: false, kosnici: false, tlo: 'srednje', dubina: 80,
}

const Naslov = ({ children }) => <p className="mb-1.5 text-xs font-medium text-gray-600">{children}</p>

export function IzborZidova({ p, set, imaLetve }) {
  return (
    <OptionButtons
      ariaLabel="Zidovi za proračun vetra"
      value={p.zidovi}
      onChange={(zidovi) => set({ zidovi })}
      options={[{ value: 'letve', label: imaLetve ? 'Kao kod letvi' : 'Otvorena' }, { value: 'zatvorena', label: 'Sve zatvoreno' }]}
    />
  )
}

export function IzborOkoline({ p, set }) {
  return (
    <OptionButtons
      ariaLabel="Okolina hale" value={p.teren} onChange={(teren) => set({ teren })}
      options={Object.entries(TERENI).map(([value, t]) => ({ value, label: t.naziv }))}
    />
  )
}

/** Zatege po dužini hale u proračunu. zategeInfo: { izabrane, cena (šta bi koštale), dodaj() } */
export function ZategePoDuzini({ zategeInfo }) {
  if (zategeInfo.izabrane) return <p className="text-sm text-gray-700">Računa se sa zategama koje su izabrane u kalkulatoru, i one su u ceni.</p>
  return (
    <p className="text-sm leading-snug text-gray-700">
      Uvek se računa X u jednom polju po dužini, na obe strane. Nije u ceni, a košta {zategeInfo.cena}.{' '}
      <button type="button" onClick={zategeInfo.dodaj} className="min-h-[36px] font-semibold text-red-700 underline underline-offset-4">Dodaj u cenu</button>
    </p>
  )
}

/** Podešavanje opterećenja */
export function StatikaOpterecenja({ p, setP, otvorena, imaLetve, visina, zategeInfo }) {
  const set = (x) => setP((prev) => ({ ...prev, ...x }))
  return (
    <div className="space-y-4">
      <IzborTereta p={p} set={set} id="statika-mesto" visina={visina} />

      <div>
        <Naslov>Zatege po dužini hale</Naslov>
        <ZategePoDuzini zategeInfo={zategeInfo} />
      </div>

      <div>
        <Naslov>Okolina hale</Naslov>
        <IzborOkoline p={p} set={set} />
        <p className="mt-1.5 text-xs text-gray-500">Naselje samo ako su kuće, hale ili šuma svuda oko hale.</p>
      </div>

      <div>
        <Naslov>Zidovi</Naslov>
        <IzborZidova p={p} set={set} imaLetve={imaLetve} />
        {otvorena && (
          <label className="mt-2 flex cursor-pointer items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={p.puno} onChange={(e) => set({ puno: e.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-gray-900" />
            <span>Ispod je puno robe do krova (vetar jače odiže krov)</span>
          </label>
        )}
      </div>

      <label className="flex cursor-pointer items-start gap-2 text-sm text-gray-700">
        <input type="checkbox" checked={p.kosnici} onChange={(e) => set({ kosnici: e.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-gray-900" />
        <span>Probaj sa kosnicima 60x60 (samo u proračunu)</span>
      </label>
    </div>
  )
}
