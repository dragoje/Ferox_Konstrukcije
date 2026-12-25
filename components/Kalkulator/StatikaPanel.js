'use client'

import { OptionButtons } from './ui'
import { SNEG_NIVOI, VETAR_BRZINE, KG_PO_KN, TERENI, udarniPritisak, udarKmh } from '@/lib/statika/opterecenja'
import { MESTA, KARTA_SNEGA, KARTA_VETRA } from '@/lib/statika/mesta'

export const POCETNA_PODESAVANJA = {
  mesto: 'Beograd', // null = ručno, sa karte
  sk: 1, vb: 21, teren: 'otvoreno', zidovi: 'letve', puno: false, kosnici: false, tlo: 'srednje', dubina: 80,
}

export const kgNaKrovu = (sk) => Math.round(0.8 * sk * KG_PO_KN)
const cmSnega = (sk) => Math.round(kgNaKrovu(sk) / 2 / 5) * 5 // slegnut sneg oko 200 kg/m³
export const udarVetra = (vb, visina, teren) => Math.round(udarKmh(udarniPritisak(vb, visina, teren)))
export const gdeJe = (p) => p.mesto || 'izabrano mesto'

const zarez = (v, d = 1) => v.toFixed(d).replace('.', ',')
const procenat = (u) => `${Math.round(u * 100)}%`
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

// ------------------------------------------------------------------ rezultati
const OPIS = {
  gornji: 'Kosa greda na koju leži krov. Sneg je pritiska i savija.',
  donji: 'Donja greda bindera. Sneg je zateže, a jak vetar ispod krova je pritiska.',
  ispuna: 'Kratke cevi između gornje i donje grede.',
  stub: 'Drže krov i primaju vetar. Stub je dole učvršćen, a gore ga vetar gura kao štap poboden u zemlju.',
  kalkanski: 'Stubovi na čelu hale. Primaju vetar koji udara u kalkan.',
  resetka: 'Nosač iznad otvora bez stuba.',
  roznjaca: 'Cevi na krovu na koje ide panel ili lim. Sneg ih savija između dva bindera.',
  zatega: 'Šipke u krst. Ne daju hali da se nakrivi.',
  kosnik: 'Kosa cev između stuba i bindera.',
}
const POMOC = {
  gornji: 'Pomaže veća nosivost bindera ili gušći binderi.',
  donji: 'Pomaže veća nosivost bindera.',
  ispuna: 'Pomaže veća nosivost bindera, jer ide i jača ispuna.',
  stub: 'Pomaže jači stub, ili zatege u celom krovu i na kalkanima.',
  kalkanski: 'Pomaže jači kalkanski stub, ili još jedan u redu.',
  resetka: 'Pomaže veća nosivost rešetke ili kraći otvor.',
  roznjaca: 'Pomaže jača rožnjača ili gušći binderi.',
  zatega: 'Pomaže X u još nekom polju, ili cev 40x40 umesto šipke.',
  kosnik: 'Pomaže jači kosnik.',
}
const UZROK = { sneg: 'sneg', vetar: 'vetar', oba: 'sneg i vetar zajedno' }

export function ocena(u) {
  if (u <= 0.9) return { rec: 'Drži', tekst: 'text-green-800', traka: 'bg-green-600', okvir: 'border-green-200 bg-green-50' }
  if (u <= 1) return { rec: 'Drži, na granici', tekst: 'text-amber-800', traka: 'bg-amber-500', okvir: 'border-amber-200 bg-amber-50' }
  if (u <= 1.5) return { rec: 'Preslabo', tekst: 'text-red-700', traka: 'bg-red-500', okvir: 'border-red-200 bg-red-50' }
  return { rec: 'Mnogo preslabo', tekst: 'text-red-800', traka: 'bg-red-800', okvir: 'border-red-300 bg-red-50' }
}

function Uporedi({ naslov, treba, drzi, jedinica, dodatakTreba, dodatakDrzi }) {
  const dobro = drzi != null && drzi >= treba
  const kraj = Math.max(treba, drzi || 0) * 1.08
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      <p className="font-semibold text-gray-900">{naslov}</p>
      {[['Propis traži', treba, 'bg-gray-400', dodatakTreba], ['Hala drži', drzi, dobro ? 'bg-green-600' : 'bg-red-600', dodatakDrzi]].map(([ime, v, boja, dodatak]) => (
        <div key={ime} className="mt-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-gray-600">{ime}</span>
            <span className="text-right font-semibold tabular-nums text-gray-900">{v == null ? 'ni sopstvenu težinu' : `${v} ${jedinica}`}{dodatak && <span className="ml-1 font-normal text-gray-500">({dodatak})</span>}</span>
          </div>
          <div className="mt-1 h-2.5 rounded-full bg-gray-100"><div className={`h-2.5 rounded-full ${boja}`} style={{ width: `${Math.max(2, (100 * (v || 0)) / kraj)}%` }} /></div>
        </div>
      ))}
    </div>
  )
}

function Deo({ red }) {
  const slucaj = ['sneg', 'vetar', 'oba'].reduce((b, k) => ((red[k]?.u || 0) > (red[b]?.u || 0) ? k : b), 'sneg')
  const u = red[slucaj]?.u || 0
  const o = ocena(u)
  return (
    <li className="rounded-lg border border-gray-200 bg-white p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-semibold text-gray-900">{red.naziv} <span className="font-normal text-gray-500">{red.profil}</span></p>
        <p className={`font-semibold ${o.tekst}`}>{o.rec}</p>
      </div>
      <div className="relative mt-2 h-2.5 rounded-full bg-gray-100">
        <div className={`h-2.5 rounded-full ${o.traka}`} style={{ width: `${Math.min(100, Math.max(1, u * 50))}%` }} />
        <div className="absolute -top-1 left-1/2 h-[18px] w-0.5 bg-gray-900" aria-hidden />
      </div>
      <p className="mt-2 text-gray-700">
        {u <= 1
          ? <>Popunjeno {procenat(u)} snage{u <= 0.9 ? `, ostaje ${procenat(1 - u)} rezerve` : ''}. Najveći teret: {UZROK[slucaj]}.</>
          : <><b>{u < 1.95 ? `Opterećenje je ${Math.max(1, Math.round((u - 1) * 100))}% preko dozvoljenog.` : `Opterećenje je ${zarez(u)} puta veće od dozvoljenog.`}</b> Najveći teret: {UZROK[slucaj]}. {POMOC[red.grupa]}</>}
      </p>
      <p className="mt-0.5 text-xs text-gray-500">{OPIS[red.grupa]}</p>
    </li>
  )
}

/** Koji stub je dovoljan, i koliko to košta */
function ResenjaStubova({ varijante, rezultati }) {
  const redovi = varijante.map((v) => {
    const r = rezultati[v.kljuc]
    return { ...v, r, k: v.kandidati[r?.izbor ?? 0] }
  })
  const sadasnji = redovi.find((v) => v.sadasnji)
  const sadasnjiPada = sadasnji?.r?.u > 1
  // Kad sadašnji ne prolazi, slabiji od njega nisu rešenje
  const prikazani = redovi
    .filter((v) => v.sadasnji || v.zatege || !(sadasnjiPada && v.k.razlika <= 0))
    .sort((x, y) => x.k.razlika - y.k.razlika)
  const gotovo = redovi.every((v) => v.r !== undefined)
  const najjeftiniji = gotovo ? prikazani.find((v) => v.r && v.r.u <= 1) : null
  return (
    <div>
      <p className="font-semibold text-gray-900">Koji stub je dovoljan za ovu halu</p>
      <p className="text-xs text-gray-500">Razlika u ceni je za celu halu, prema sadašnjem izboru.</p>
      <ul className="mt-2 divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200 bg-white">
        {prikazani.map(({ kljuc, naziv, sadasnji: ovaj, r, k }) => {
          const o = r ? ocena(r.u) : null
          return (
            <li key={kljuc} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 ${najjeftiniji?.kljuc === kljuc ? 'bg-green-50' : ''}`}>
              <div className="min-w-0 flex-1 basis-40">
                <p className="font-medium text-gray-900">
                  {naziv}
                  {ovaj && <span className="ml-1.5 text-xs font-normal text-gray-500">izabrano</span>}
                  {najjeftiniji?.kljuc === kljuc && <span className="ml-1.5 text-xs font-semibold text-green-800">najjeftinije koje drži</span>}
                </p>
                {k.opis && r && <p className="text-xs text-gray-500">{k.opis}</p>}
                <p className={`text-xs ${o ? o.tekst : 'text-gray-500'}`}>
                  {r === null ? 'nije moglo da se izračuna' : r ? `${o.rec} (${procenat(r.u)}) · vrh se pomera ${zarez(r.pomak / 10)} cm` : 'računam…'}
                </p>
              </div>
              {!ovaj && r && <span className="shrink-0 tabular-nums text-gray-800">{k.razlika > 0 ? '+' : ''}{Math.round(k.razlika).toLocaleString('sr-RS')} €</span>}
              {!ovaj && (
                <button type="button" disabled={!r} onClick={k.primeni} className="min-h-[40px] shrink-0 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-800 hover:border-gray-500 disabled:opacity-40">Izaberi</button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Rezultati ispod 3D prikaza */
export function StatikaRezultati({ rez, GRUPE, p, udarKmh: kmh, varijante, rezultatiVarijanti }) {
  const { najgori, tabela, granicni, granicniVetar, stopa, temelj, ugibi, kontrole, model } = rez
  const { sk } = model
  const uMax = Math.max(najgori.sneg.u, najgori.vetar.u, najgori.oba.u)
  const kojiNajgori = ['sneg', 'vetar', 'oba'].reduce((b, k) => (najgori[k].u > najgori[b].u ? k : b), 'sneg')
  const o = ocena(uMax)
  const trebaKmh = Math.round(kmh(model.qp))
  const najU = (r) => Math.max(...['sneg', 'vetar', 'oba'].map((k) => r[k]?.u || 0))
  const delovi = [...tabela].sort((a, b) => najU(b) - najU(a))
  const slabi = delovi.filter((r) => najU(r) > 1)
  const samoZajedno = najgori.sneg.u <= 1 && najgori.vetar.u <= 1 && najgori.oba.u > 1
  const celija = (x) => (
    <td className={`px-2 py-2 text-right tabular-nums ${x && x.u > 1 ? 'font-semibold text-red-700' : 'text-gray-800'}`}>{x ? procenat(x.u) : '–'}</td>
  )
  const pomeranja = [
    ['Vrh stuba od vetra', ugibi.stub], ['Sredina bindera od snega', ugibi.binder], ['Sredina rožnjače od snega', ugibi.roznjaca],
  ]
  return (
    <div className="mt-4 space-y-5 text-sm text-gray-700">
      <div className={`rounded-lg border p-4 ${o.okvir}`}>
        <p className={`text-lg font-bold ${o.tekst}`}>
          {uMax <= 1 ? `Hala drži sve što propis traži za ${gdeJe(p)}.` : `Hala ovako ne drži sve što propis traži za ${gdeJe(p)}.`}
        </p>
        <p className="mt-1">
          {uMax <= 1
            ? `Najviše su opterećeni: ${GRUPE[najgori[kojiNajgori].grupa].toLowerCase()}, ${procenat(uMax)} snage.`
            : `Preslabo je: ${slabi.map((r) => r.naziv.toLowerCase()).join(', ')}. Ostalo je u redu.`}
          {samoZajedno && ' Sneg sam i vetar sam prolaze, ali kad dođu zajedno, ne prolazi.'}
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <Uporedi naslov="Sneg na krovu" jedinica="kg/m²" treba={kgNaKrovu(sk)} drzi={granicni == null ? null : kgNaKrovu(granicni)} dodatakTreba={`oko ${cmSnega(sk)} cm`} dodatakDrzi={granicni == null ? null : `oko ${cmSnega(granicni)} cm`} />
        <Uporedi naslov="Udari vetra" jedinica="km/h" treba={trebaKmh} drzi={granicniVetar == null ? null : Math.round(kmh(model.qp * granicniVetar))} />
      </div>
      <p className="text-xs leading-relaxed text-gray-500">
        Centimetri su za slegnut sneg; svež je upola lakši, a mokar duplo teži. U broju „Hala drži“ je već ostavljena rezerva koju propis traži, oko 1,5 puta.
        Hala dakle ne pada čim se on pređe, ali tada više nema propisanu sigurnost. Panel i lim u stvarnosti pomažu, a ovde se ne računaju.
      </p>

      {varijante && varijante.length > 1 && <ResenjaStubova varijante={varijante} rezultati={rezultatiVarijanti} />}

      <div>
        <p className="font-semibold text-gray-900">Deo po deo, od najslabijeg</p>
        <p className="text-xs text-gray-500">Crna crta je granica. Traka preko nje znači da je deo preslab.</p>
        <ul className="mt-2 grid gap-2 md:grid-cols-2">{delovi.map((r) => <Deo key={r.grupa} red={r} />)}</ul>
        {stopa.u > 1 && (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
            Donja ploča stuba od 10 mm je pretanka ({procenat(stopa.u)}). Pomažu rebra uz stub, deblja ploča ili širi razmak ankera.
          </p>
        )}
      </div>

      <div>
        <p className="font-semibold text-gray-900">Koliko se hala stvarno pomera</p>
        <ul className="mt-1 space-y-1">
          {pomeranja.map(([ime, x]) => (
            <li key={ime} className="tabular-nums">
              {ime}: <b className={x.mm > x.dozvoljeno ? 'text-amber-800' : 'text-gray-900'}>{zarez(x.mm / 10)} cm</b>, preporuka je do {zarez(x.dozvoljeno / 10)} cm
            </li>
          ))}
        </ul>
        <p className="mt-1 text-xs text-gray-500">Preko preporuke ne znači da puca, nego da se vrata zaglavljuju, a spojevi panela rade. Na slici je savijanje uveličano da bi se videlo.</p>
      </div>

      <details className="rounded-lg border border-gray-200">
        <summary className="flex min-h-[44px] cursor-pointer items-center px-3 py-2 font-medium text-gray-900">Brojevi za statičara</summary>
        <div className="space-y-4 border-t border-gray-100 p-3">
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
          <ul className="space-y-1 tabular-nums">
            <li>sk = {zarez(sk)} kN/m², vb,0 = {model.cfg.vb} m/s, teren {model.cfg.teren === 'naselje' ? 'III' : 'II'}, qp = {zarez(model.qp, 2)} kN/m²</li>
            <li>Računske sile po stubu: pritisak do {Math.round(temelj.pritisak)} kN, odizanje do {Math.round(temelj.odizanje)} kN</li>
            <li>Horizontalno do {Math.round(temelj.horizontalna)} kN, moment do {Math.round(temelj.moment)} kNm</li>
            <li className={stopa.u > 1 ? 'font-semibold text-red-700' : ''}>Donja ploča 10 mm (približno): {procenat(stopa.u)}</li>
          </ul>
        </div>
      </details>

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
          <p>Prostorni model svih štapova, čelik S235, Evrokod 1 i 3. Sneg i vetar po mestima su iz srpskih priloga. Stubovi su uklješteni u temelj preko ankera zalivenih u beton, binder je zglobno oslonjen na stub, a rožnjače su proste grede između bindera. Ako su rožnjače neprekidne preko bindera, ugib im je znatno manji.</p>
          <p>Panel i lim u stvarnosti ukrućuju halu, ali se ovde ne računa na njih. Zato je vetar na strožoj strani.</p>
          <p className="font-medium text-gray-900">Nije provereno: varovi i čvorovi ispune, šrafovi, čupanje ankera, armatura stope, zemljotres, nanosi snega uz viši objekat.</p>
          <p>Ovo je kontrolni proračun. Konačnu proveru i odobrenje daje statičar.</p>
        </div>
      </details>
    </div>
  )
}
