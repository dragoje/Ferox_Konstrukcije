'use client'

import { OptionButtons, Stepper } from './ui'
import { SNEG_NIVOI, VETAR_BRZINE, KG_PO_KN, skIzNadmorskeVisine } from '@/lib/statika/opterecenja'

export const POCETNA_PODESAVANJA = {
  snegNacin: 'zona', zonaSk: 1.0, visina: 200, kgNaKrovu: 80, vb: 23, zidovi: 'letve', puno: false, kosnici: false,
}

export const kgNaKrovu = (sk) => Math.round(0.8 * sk * KG_PO_KN)
export function skIzPodesavanja(p) {
  if (p.snegNacin === 'visina') return skIzNadmorskeVisine(p.visina)
  if (p.snegNacin === 'rucno') return Math.max(0.05, p.kgNaKrovu / KG_PO_KN / 0.8)
  return p.zonaSk
}

const zarez = (v, d = 1) => v.toFixed(d).replace('.', ',')
const procenat = (u) => `${Math.round(u * 100)}%`
const Naslov = ({ children }) => <p className="mb-1.5 text-xs font-medium text-gray-600">{children}</p>

/** Podešavanje opterećenja */
export function StatikaOpterecenja({ p, setP, otvorena, imaLetve }) {
  const set = (x) => setP((prev) => ({ ...prev, ...x }))
  const sk = skIzPodesavanja(p)
  return (
    <div className="space-y-4">
      <div>
        <Naslov>Sneg</Naslov>
        <OptionButtons
          ariaLabel="Način izbora snega"
          stretch
          value={p.snegNacin}
          onChange={(v) => set({ snegNacin: v })}
          options={[{ value: 'zona', label: 'Zona' }, { value: 'visina', label: 'Visina' }, { value: 'rucno', label: 'Ručno' }]}
        />
        <div className="mt-2">
          {p.snegNacin === 'zona' && (
            <div role="radiogroup" aria-label="Zona snega" className="space-y-1.5">
              {SNEG_NIVOI.map((z) => {
                const izabrano = p.zonaSk === z.sk
                return (
                  <button
                    key={z.sk}
                    type="button"
                    role="radio"
                    aria-checked={izabrano}
                    onClick={() => set({ zonaSk: z.sk })}
                    className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 ${
                      izabrano ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-gray-800 hover:border-gray-500'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{z.naziv}</span>
                      <span className={`block text-xs ${izabrano ? 'text-gray-300' : 'text-gray-500'}`}>{z.opis}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{kgNaKrovu(z.sk)} kg/m²</span>
                  </button>
                )
              })}
            </div>
          )}
          {p.snegNacin === 'visina' && (
            <>
              <Stepper ariaLabel="Nadmorska visina u metrima" value={p.visina} onChange={(v) => set({ visina: v })} min={0} max={1500} step={50} unit="m" />
              <p className="mt-1.5 text-xs text-gray-500">Orijentaciono. Merodavna je karta snega: neka niža mesta (Bor, Bosilegrad) imaju više snega nego što daje visina.</p>
            </>
          )}
          {p.snegNacin === 'rucno' && (
            <Stepper ariaLabel="Sneg na krovu u kg po kvadratu" value={p.kgNaKrovu} onChange={(v) => set({ kgNaKrovu: v })} min={5} max={650} step={5} unit="kg/m²" />
          )}
          <p className="mt-1.5 text-xs tabular-nums text-gray-600">
            Na krovu {kgNaKrovu(sk)} kg/m² · na tlu sk = {zarez(sk, 2)} kN/m²
          </p>
        </div>
      </div>

      <div>
        <Naslov>Vetar, osnovna brzina (m/s)</Naslov>
        <OptionButtons ariaLabel="Brzina vetra" value={p.vb} onChange={(vb) => set({ vb })} options={VETAR_BRZINE.map((v) => ({ value: v, label: String(v) }))} />
        <p className="mt-1.5 text-xs text-gray-500">Sa karte: Novi Sad 21, Priština 23. U košavskom području idu veće vrednosti.</p>
      </div>

      <div>
        <Naslov>Zidovi</Naslov>
        <OptionButtons
          ariaLabel="Zidovi za proračun vetra"
          value={p.zidovi}
          onChange={(zidovi) => set({ zidovi })}
          options={[{ value: 'letve', label: imaLetve ? 'Kao kod letvi' : 'Otvorena' }, { value: 'zatvorena', label: 'Sve zatvoreno' }]}
        />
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

function Ocena({ naslov, u, opis, grupa }) {
  const dobro = u <= 1
  return (
    <div className={`rounded-lg border p-3 ${dobro ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
      <p className="text-xs font-medium text-gray-700">{naslov}</p>
      <p className={`mt-0.5 text-2xl font-bold tabular-nums ${dobro ? 'text-green-800' : 'text-red-700'}`}>{procenat(u)}</p>
      <p className="text-xs text-gray-700">{dobro ? 'Zadovoljava' : 'Preopterećeno'}, najviše: {grupa.toLowerCase()}</p>
      {opis && <p className="mt-1 text-xs text-gray-600">{opis}</p>}
    </div>
  )
}

const SAVETI = {
  gornji: 'jača nosivost bindera ili manji razmak bindera',
  donji: 'jača nosivost bindera',
  ispuna: 'jača ispuna (veća nosivost bindera)',
  stub: 'jači stubovi, kosnici na uglu stuba i bindera, a duž hale zatege u zidovima',
  kalkanski: 'jači kalkanski stubovi, ili da im se vrh pridrži zategama ka susednom binderu',
  resetka: 'veća nosivost ili kraća rešetka, i da binder legne tačno na čvor ispune',
  roznjaca: 'jača rožnjača ili manji razmak bindera',
  zatega: 'X u još nekom polju, ili cev 40x40 umesto šipke Ø16',
  kosnik: 'jači kosnik',
}

/** Rezultati ispod 3D prikaza */
export function StatikaRezultati({ rez, GRUPE, sk, vb }) {
  const { najgori, tabela, granicni, stopa, temelj, ugibi, kontrole, model } = rez
  const naziv = (k) => GRUPE[najgori[k].grupa]
  const celija = (x) => (
    <td className={`px-2 py-2 text-right tabular-nums ${x && x.u > 1 ? 'font-semibold text-red-700' : 'text-gray-800'}`}>{x ? procenat(x.u) : '–'}</td>
  )
  const lose = tabela.filter((r) => ['sneg', 'vetar', 'oba'].some((k) => r[k]?.u > 1))
  const red = (ime, x) => (
    <tr className="border-t border-gray-100">
      <td className="py-2 pr-2">{ime}</td>
      <td className={`px-2 py-2 text-right tabular-nums ${x.mm > x.dozvoljeno ? 'font-semibold text-amber-800' : ''}`}>{Math.round(x.mm)} mm</td>
      <td className="py-2 pl-2 text-right tabular-nums text-gray-500">{Math.round(x.dozvoljeno)} mm</td>
    </tr>
  )
  return (
    <div className="mt-4 space-y-5 text-sm text-gray-700">
      <div className="grid gap-2 sm:grid-cols-3">
        <Ocena
          naslov={`Sneg ${kgNaKrovu(sk)} kg/m²`} u={najgori.sneg.u} grupa={naziv('sneg')}
          opis={granicni == null ? 'Ne zadovoljava ni bez snega.' : `Od snega nosi najviše ${kgNaKrovu(granicni)} kg/m² na krovu.`}
        />
        <Ocena naslov={`Vetar ${vb} m/s`} u={najgori.vetar.u} grupa={naziv('vetar')} opis={`Udarni pritisak ${Math.round(model.qp * KG_PO_KN)} kg/m², bez pomoći obloge.`} />
        <Ocena naslov="Sneg i vetar zajedno" u={najgori.oba.u} grupa={naziv('oba')} />
      </div>

      {(lose.length > 0 || stopa.u > 1) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
          <p className="font-medium">Šta bi pomoglo</p>
          <ul className="mt-1 space-y-1">
            {lose.map((r) => <li key={r.grupa}>{r.naziv}: {SAVETI[r.grupa]}.</li>)}
            {stopa.u > 1 && <li>Donja ploča stuba ({procenat(stopa.u)}): ploča od 10 mm je pretanka za ovaj moment. Pomažu ukrućenja (rebra) uz stub, deblja ploča ili veći razmak ankera.</li>}
          </ul>
        </div>
      )}

      <div>
        <table className="w-full text-sm">
          <caption className="pb-1 text-left font-semibold text-gray-900">Iskorišćenost po delovima (100% je granica propisa)</caption>
          <thead>
            <tr className="text-xs text-gray-500">
              <th className="py-1.5 pr-2 text-left font-medium">Deo</th>
              <th className="px-2 py-1.5 text-right font-medium">Sneg</th>
              <th className="px-2 py-1.5 text-right font-medium">Vetar</th>
              <th className="px-2 py-1.5 text-right font-medium">Zajedno</th>
            </tr>
          </thead>
          <tbody>
            {tabela.map((r) => (
              <tr key={r.grupa} className="border-t border-gray-100">
                <td className="py-2 pr-2">{r.naziv} <span className="block text-xs text-gray-500 sm:inline">{r.profil}</span></td>
                {celija(r.sneg)}{celija(r.vetar)}{celija(r.oba)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <table className="w-full text-sm">
          <caption className="pb-1 text-left font-semibold text-gray-900">Pomeranja</caption>
          <thead>
            <tr className="text-xs text-gray-500"><th /><th className="px-2 text-right font-medium">Računato</th><th className="pl-2 text-right font-medium">Preporuka</th></tr>
          </thead>
          <tbody>
            {red('Ugib bindera od snega', ugibi.binder)}
            {red('Ugib rožnjače od snega', ugibi.roznjaca)}
            {red('Vrh stuba od vetra', ugibi.stub)}
          </tbody>
        </table>
        <div>
          <p className="pb-1 font-semibold text-gray-900">Temelj, računske sile po stubu</p>
          <ul className="space-y-1 tabular-nums">
            <li>Pritisak do {Math.round(temelj.pritisak)} kN, odizanje do {Math.round(temelj.odizanje)} kN</li>
            <li>Horizontalno do {Math.round(temelj.horizontalna)} kN, moment do {Math.round(temelj.moment)} kNm</li>
            <li className={stopa.u > 1 ? 'font-semibold text-red-700' : ''}>Donja ploča 10 mm (približno): {procenat(stopa.u)}</li>
          </ul>
        </div>
      </div>

      <details className="rounded-lg border border-gray-200">
        <summary className="flex min-h-[44px] cursor-pointer items-center px-3 py-2 font-medium text-gray-900">
          {kontrole.ok ? 'Samoprovera računa: sve se slaže' : 'Samoprovera računa: NE slaže se, ne koristiti rezultat'}
        </summary>
        <ul className="space-y-2 border-t border-gray-100 p-3">
          {kontrole.stavke.map((s) => (
            <li key={s.naziv}>
              <span className={`font-medium ${s.ok ? 'text-green-800' : 'text-red-700'}`}>{s.ok ? 'U redu' : 'Greška'}: {s.naziv}</span>
              <span className="block text-xs text-gray-500">{s.opis}, odstupanje {s.greska < 1e-5 ? 'ispod 0,001' : zarez(s.greska * 100, 2)}%</span>
            </li>
          ))}
        </ul>
      </details>

      <details className="rounded-lg border border-gray-200">
        <summary className="flex min-h-[44px] cursor-pointer items-center px-3 py-2 font-medium text-gray-900">Kako je računato i šta nije provereno</summary>
        <div className="space-y-2 border-t border-gray-100 p-3 leading-relaxed">
          <p>Prostorni model svih štapova, čelik S235, Evrokod 1 i 3 sa srpskim prilozima. Stubovi su uklješteni u temelj preko ankera zalivenih u beton, binder je zglobno oslonjen na stub, a rožnjače su proste grede između bindera. Ako su rožnjače neprekidne preko bindera, ugib im je znatno manji.</p>
          <p>Panel i lim u stvarnosti ukrućuju halu, ali se ovde ne računa na njih. Zato je vetar na strožoj strani.</p>
          <p className="font-medium text-gray-900">Nije provereno: varovi i čvorovi ispune, šrafovi, čupanje ankera i beton, zemljotres, nanosi snega uz viši objekat.</p>
          <p>Ovo je kontrolni proračun. Konačnu proveru i odobrenje daje statičar.</p>
        </div>
      </details>
    </div>
  )
}
