'use client'

import { OptionButtons } from './ui'
import { SNEG_NIVOI, VETAR_BRZINE, KG_PO_KN, TERENI, udarniPritisak, udarKmh } from '@/lib/statika/opterecenja'
import { MESTA, KARTA_SNEGA, KARTA_VETRA } from '@/lib/statika/mesta'

export const POCETNA_PODESAVANJA = {
  mesto: 'Beograd', // null = ručno, sa karte
  sk: 1, vb: 21, teren: 'otvoreno', zidovi: 'letve', puno: false, kosnici: false, tlo: 'srednje', dubina: 80,
}

export const kgNaKrovu = (sk) => Math.round(0.8 * sk * KG_PO_KN)
export const cmSnega = (sk) => Math.round(kgNaKrovu(sk) / 2 / 5) * 5 // slegnut sneg oko 200 kg/m³
export const udarVetra = (vb, visina, teren) => Math.round(udarKmh(udarniPritisak(vb, visina, teren)))
export const gdeJe = (p) => p.mesto || 'izabrano mesto'

const zarez = (v, d = 1) => v.toFixed(d).replace('.', ',')
const Naslov = ({ children }) => <p className="mb-1.5 text-xs font-medium text-gray-600">{children}</p>
const Karta = ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-gray-900 underline">{children}</a>

/** Izbor mesta: iz njega dolaze i sneg i vetar */
export function IzborMesta({ p, set, id }) {
  return (
    <label htmlFor={id} className="block">
      <Naslov>Gde se gradi</Naslov>
      <select
        id={id}
        value={p.mesto ?? ''}
        onChange={(e) => {
          const m = MESTA.find((x) => x.naziv === e.target.value)
          set(m ? { mesto: m.naziv, sk: m.sk, vb: m.vb } : { mesto: null })
        }}
        className="min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900"
      >
        <option value="">Drugo mesto, sa karte</option>
        {MESTA.map((m) => <option key={m.naziv} value={m.naziv}>{m.naziv}</option>)}
      </select>
    </label>
  )
}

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

/** Podešavanje opterećenja */
export function StatikaOpterecenja({ p, setP, otvorena, imaLetve, visina }) {
  const set = (x) => setP((prev) => ({ ...prev, ...x }))
  return (
    <div className="space-y-4">
      <div>
        <IzborMesta p={p} set={set} id="statika-mesto" />
        {!p.mesto && (
          <div className="mt-3 space-y-3">
            <div>
              <Naslov>Sneg na tlu (kN/m²)</Naslov>
              <OptionButtons ariaLabel="Sneg na tlu" value={p.sk} onChange={(sk) => set({ sk })} options={SNEG_NIVOI.map((z) => ({ value: z.sk, label: String(z.sk).replace('.', ',') }))} />
              <p className="mt-1.5 text-xs text-gray-500">{SNEG_NIVOI.find((z) => z.sk === p.sk)?.opis}. U brdima obavezno pogledaj <Karta href={KARTA_SNEGA}>kartu snega</Karta>.</p>
            </div>
            <div>
              <Naslov>Osnovna brzina vetra (m/s)</Naslov>
              <OptionButtons ariaLabel="Brzina vetra" value={p.vb} onChange={(vb) => set({ vb })} options={VETAR_BRZINE.map((v) => ({ value: v, label: String(v) }))} />
              <p className="mt-1.5 text-xs text-gray-500">Najveći deo Srbije je 19 ili 21, košavsko područje 23 do 27. <Karta href={KARTA_VETRA}>Karta vetra</Karta>.</p>
            </div>
          </div>
        )}
        <ul className="mt-2 space-y-0.5 text-xs tabular-nums text-gray-600">
          <li>Sneg: {kgNaKrovu(p.sk)} kg/m² na krovu (na tlu {zarez(p.sk)} kN/m²)</li>
          <li>Vetar: udari do {udarVetra(p.vb, visina, p.teren)} km/h (osnovna brzina {p.vb} m/s)</li>
        </ul>
        {p.mesto && <p className="mt-1.5 text-xs text-gray-500">Važi za samo mesto. Za brdo iznad njega izaberi „Drugo mesto, sa karte“.</p>}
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
