'use client'

import { useState } from 'react'
import { StatikaOpterecenja } from './StatikaPanel'
import { kgNaKrovu, cmSnega } from '@/lib/statika/opterecenja'
import { kolikoDrzi } from '@/lib/nosivostTekst'
import { gdeJe } from './IzborTereta'
import { GRANICA_UDELA, dovoljno, faktorTekst, najUdeo, udeoTekst } from './sigurnost'

// Statika preko celog ekrana: izbor tereta, ocena, i četiri kartice ispod slike. Slika i njene komande su u Shed3DVisualization.

export const REZIMI = [['sneg', 'Sneg'], ['vetar', 'Vetar'], ['oba', 'Oba zajedno']]
const KARTICE = [['rezultat', 'Rezultat'], ['pojacanja', 'Pojačanja'], ['teret', 'Teret'], ['detalji', 'Detalji']]
const UZROK = { sneg: 'pod samim snegom', vetar: 'pod samim vetrom', oba: 'kad sneg i vetar dođu zajedno' }
const OPIS = {
  gornji: 'Kosa greda na koju leži krov. Sneg je pritiska i savija.',
  donji: 'Donja greda bindera. Sneg je zateže, a jak vetar ispod krova je pritiska.',
  ispuna: 'Kratke cevi između gornje i donje grede, i mesta gde su zavarene za njih.',
  stub: 'Drže krov i primaju vetar. Stub je dole učvršćen, a gore ga vetar gura kao štap poboden u zemlju.',
  kalkanski: 'Stubovi na čelu hale. Primaju vetar koji udara u kalkan.',
  resetka: 'Nosač iznad otvora bez stuba.',
  roznjaca: 'Cevi na krovu na koje ide panel ili lim. Sneg ih savija između dva bindera.',
  zatega: 'Šipke u krst. Ne daju hali da se nakrivi.',
  kosnik: 'Kosa cev između stuba i bindera.',
  spoj: 'Ploča na stubu i ploča na binderu, sa 4 šrafa M16. Drži ugao između stuba i bindera, pa binder pomaže stubu.',
}
const POMOC = {
  gornji: 'Pomaže jači binder ili gušći binderi.',
  donji: 'Pomaže jači binder.',
  ispuna: 'Pomaže najjači binder, jer u njega ide i jača ispuna.',
  stub: 'Pomaže jači stub, ili zatege u celom krovu i na kalkanima.',
  kalkanski: 'Pomaže jači kalkanski stub, ili još jedan u redu.',
  resetka: 'Pomaže jača rešetka ili kraći otvor.',
  roznjaca: 'Pomaže jača rožnjača ili gušći binderi.',
  zatega: 'Pomaže X u još nekom polju, ili cev 40x40 umesto šipke.',
  kosnik: 'Pomaže jači kosnik.',
  spoj: 'Pomaže jači stub, jer onda spoj manje nosi.',
}

// Klase posledica iz EN 1990, prilog B: opterećenje puta 0,9 / 1,0 / 1,1, zaokruženo naviše
const NAMENE = [
  ['Gde se ljudi ne zadržavaju', 'šupa za traktor, seno, ostava', '1,4'],
  ['Gde se radi ili boravi', 'radionica, magacin, prodavnica, kancelarija', '1,5'],
  ['Gde se skuplja mnogo ljudi', 'sala za proslave, sportska hala', '1,7'],
]

// Šta znači faktor ispod 1,5: koliko drži od 50-godišnjeg tereta, i koliki sneg i vetar drži sa celom rezervom
const opisIspod = (rez, udeo, gde) => {
  const d = kolikoDrzi(rez, udeo)
  return `${udeo > 1 ? `Bez rezerve drži ${Math.floor(100 / udeo)}% od 50-godišnjeg snega i vetra` : `Drži 50-godišnji sneg i vetar, ali sa rezervom ${faktorTekst(udeo)} umesto 1,5`}. Sa celom rezervom drži sneg do ${d.sneg} kg/m² (jači dolazi ${d.cestoSneg}) i vetar do ${d.vetar} km/h (jači dolazi ${d.cestoVetar}). Najgore je ${gde}.`
}

const BLIZU = 0.6 // deo snage preko kog se nude pojačanja (faktor ispod 1,67)
const zarez = (v, d = 1) => v.toFixed(d).replace('.', ',')
const procenat = (u) => (u > 3 ? '>300%' : `${Math.round(u * 100)}%`)
const profilTekst = (s) => s.replace(/x/g, ' × ').replace(/×(?=\d+\.)/, ' × ').replace('.', ',')
const najRezim = (r) => ['oba', 'sneg', 'vetar'].reduce((b, k) => ((r[k]?.udeo || 0) > (r[b]?.udeo || 0) + 0.003 ? k : b))

function Znak({ ok, velicina = 22, className = '' }) {
  return (
    <svg width={velicina} height={velicina} viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden>
      <circle cx="12" cy="12" r="12" fill="currentColor" />
      <path d={ok ? 'M7 12.5L10.800 16.200L17.200 8.300' : 'M12 6V13.200M12 17.700V17.800'} fill="none" stroke="var(--znak, #fff)" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Tamno je ono što troše propisani sneg i vetar, svetlo je rezerva, a crta je dokle propis dozvoljava */
const Traka = ({ udeo, className = '' }) => {
  const ok = dovoljno(udeo)
  return (
    <span className={`relative block h-2.5 ${ok ? 'bg-green-200' : 'bg-red-100'} ${className}`}>
      <span className={`block h-2.5 ${ok ? 'bg-green-700' : 'bg-red-700'}`} style={{ width: `${Math.min(100, udeo * 100)}%` }} />
      <span className="absolute -inset-y-1 w-0.5 bg-black" style={{ left: `${GRANICA_UDELA * 100}%` }} />
    </span>
  )
}
const Faktor = ({ udeo, className = '' }) => (
  <span className={`shrink-0 text-right font-bold tabular-nums ${dovoljno(udeo) ? '' : 'text-red-700'} ${className}`}>{faktorTekst(udeo)}×</span>
)

function Polje({ naziv, broj, jedinica, ispod, ton = 'text-black' }) {
  return (
    <div className="min-w-0 px-2.5 first:pl-0 last:pr-0">
      <p className="text-sm leading-tight text-gray-600">{naziv}</p>
      <p className={`mt-1 whitespace-nowrap font-bold tabular-nums ${ton}`}><span className="text-[28px] leading-none">{broj}</span> <span className="text-[15px] font-medium">{jedinica}</span></p>
      <p className="mt-1 whitespace-nowrap text-[13px] leading-tight text-gray-600">{ispod}</p>
    </div>
  )
}
const Naslov = ({ children, opis }) => (
  <div className="mb-3">
    <h3 className="text-[17px] font-bold">{children}</h3>
    {opis && <p className="mt-0.5 text-sm leading-snug text-gray-600">{opis}</p>}
  </div>
)

function Rezultat({ rez, kmh, onPojacanja }) {
  const [otvoren, setOtvoren] = useState(null)
  const { tabela, granicni, granicniVetar, ugibi, stopa, model, prevrtanje } = rez
  const slobodni = !prevrtanje.krovneZatege // bindere ne drže zatege u krovu
  const pomoc = (g) => (slobodni && prevrtanje.alfa < 3 && ['gornji', 'donji', 'ispuna'].includes(g) ? 'Prvo probaj zatege (X) u jednom polju krova, pa tek onda jači binder.' : POMOC[g])
  const delovi = [...tabela].sort((a, b) => najUdeo(b) - najUdeo(a))
  const najslabiji = najUdeo(delovi[0])
  const trazi = { sneg: kgNaKrovu(model.sk), vetar: Math.round(kmh(model.qp)) }
  const drzi = { sneg: granicni == null ? 0 : kgNaKrovu(granicni), vetar: granicniVetar == null ? 0 : Math.round(kmh(model.qp * granicniVetar)) }
  const savijanje = [['Binder', 'se spušta', ugibi.binder], ['Rožnjača', 'se spušta', ugibi.roznjaca], ['Vrh stuba', 'ide u stranu', ugibi.stub]]
  return (
    <>
      <section>
        <div className="flex justify-between text-sm text-gray-600"><span>Od najslabijeg dela</span><span>Sigurnosni faktor</span></div>
        <ul className="mt-1.5 border-b border-gray-200">
          {delovi.map((r) => {
            const u = najUdeo(r)
            const ok = dovoljno(u)
            const jeste = otvoren === r.grupa
            return (
              <li key={r.grupa} className="border-t border-gray-200">
                <button type="button" aria-expanded={jeste} onClick={() => setOtvoren(jeste ? null : r.grupa)} className="flex min-h-[58px] w-full items-center gap-3 py-1.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-red-700">
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold leading-tight">{r.naziv}</span>
                    <span className="block text-sm leading-tight text-gray-600">{profilTekst(r.profil)}</span>
                  </span>
                  <Traka udeo={u} className="w-[78px] shrink-0" />
                  <Faktor udeo={u} className="w-12 text-[17px]" />
                  <Znak ok={ok} className={ok ? 'text-green-700' : 'text-red-700'} />
                </button>
                {jeste && (
                  <div className="otvori pb-4">
                    <div className="space-y-1.5 bg-gray-50 px-3 py-3">
                      {[['sneg', 'Samo sneg'], ['vetar', 'Samo vetar'], ['oba', 'Sneg i vetar']].map(([k, ime]) => r[k] && (
                        <div key={k} className="flex items-center gap-3 text-[15px]">
                          <span className="w-24 shrink-0">{ime}</span><Traka udeo={r[k].udeo} className="flex-1" /><Faktor udeo={r[k].udeo} className="w-12" />
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-[15px] leading-snug text-gray-700">
                      {u <= 1 && `Propisani teret troši ${udeoTekst(u)} snage${ok ? ', ostalo je rezerva' : ', a sme najviše 67%'}. `}
                      {OPIS[r.grupa]}{u > BLIZU && ` ${ok ? 'Prolazi, ali bez viška preko propisane rezerve. ' : ''}${pomoc(r.grupa)}`}
                    </p>
                    {u > BLIZU && ['stub', 'gornji', 'donji', 'ispuna', 'roznjaca'].includes(r.grupa) && (
                      <button type="button" onClick={onPojacanja} className="mt-1 min-h-[44px] text-[15px] font-semibold text-red-700 underline underline-offset-4">Šta bi pomoglo i koliko košta</button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-gray-600">
          <span className="flex items-center gap-1.5"><span className={`h-2.5 w-4 ${dovoljno(najslabiji) ? 'bg-green-700' : 'bg-red-700'}`} />propisani teret</span>
          <span className="flex items-center gap-1.5"><span className={`h-2.5 w-4 ${dovoljno(najslabiji) ? 'bg-green-200' : 'bg-red-100'}`} />rezerva</span>
          <span className="flex items-center gap-1.5"><span className="h-4 w-0.5 bg-black" />dokle propis dozvoljava</span>
        </div>
        <div className="mt-5 border-l-4 border-green-700 pl-3 text-[15px] leading-relaxed" style={dovoljno(najslabiji) ? undefined : { borderColor: '#a31515' }}>
          <h3 className="text-[17px] font-bold">Šta je sigurnosni faktor</h3>
          <p className="mt-1">
            Propisani sneg i vetar su već najjači koji se na tom mestu očekuju, u proseku jednom u 50 godina. Propis traži da hala izdrži bar 1,5 puta veći teret od toga.{' '}
            <b>{najslabiji > 1 ? `Ova hala drži ${Math.floor(100 / najslabiji)}% propisanog tereta.` : dovoljno(najslabiji) ? `Ova hala drži ${faktorTekst(najslabiji)} puta veći.` : `Ova hala drži samo ${faktorTekst(najslabiji)} puta veći.`}</b>
          </p>
        </div>
        <div className="mt-6">
          <Naslov opis="Zavisi od toga koliko bi štete bilo da hala popusti.">Koliki faktor za koju namenu</Naslov>
          <dl className="border-b border-gray-200">
            {NAMENE.map(([namena, primeri, f]) => (
              <div key={namena} className="flex items-center justify-between gap-4 border-t border-gray-200 py-2.5">
                <dt className="min-w-0">
                  <span className="block text-base font-semibold leading-tight">{namena}</span>
                  <span className="mt-0.5 block text-sm leading-snug text-gray-600">{primeri}</span>
                </dt>
                <dd className="shrink-0 text-right text-[17px] font-bold tabular-nums">bar {f}×</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm leading-snug text-gray-600">Kalkulator svuda traži 1,5. To je najbolje i za šupu, jer se namena često promeni. Manje od 1,5 samo ako to potvrdi statičar.</p>
        </div>
        {slobodni && (
          <div className={`mt-5 p-3 text-[15px] leading-snug ${prevrtanje.alfa > 1.8 ? 'bg-gray-100' : 'bg-amber-50 text-amber-950'}`}>
            <p>
              Krov nema zatege. Da se binderi ne prevrnu, drže ih samo rožnjače, i to ako su dobro zavarene za svaki binder.{prevrtanje.alfa > 1.8 ? '' : ' Za ovu halu je to malo, treba X u krovu.'}
            </p>
            <button type="button" onClick={onPojacanja} className="mt-1 min-h-[40px] font-semibold underline underline-offset-4">Koliko koštaju zatege u krovu</button>
          </div>
        )}
        {stopa.u > 1 && <p className="mt-3 bg-amber-50 p-3 text-[15px] leading-snug text-amber-950">Donja ploča stuba od 10 mm je pretanka ({procenat(stopa.u)}). Pomažu rebra uz stub, deblja ploča ili širi razmak ankera.</p>}
      </section>

      <section>
        <Naslov>Koliki teret sme na halu</Naslov>
        <div className="grid grid-cols-2 divide-x divide-gray-200">
          <Polje naziv="Samo sneg" broj={drzi.sneg} jedinica="kg/m²" ispod={`propis traži ${trazi.sneg}`} ton={drzi.sneg < trazi.sneg ? 'text-red-700' : 'text-black'} />
          <Polje naziv="Samo vetar" broj={drzi.vetar} jedinica="km/h" ispod={`propis traži ${trazi.vetar}`} ton={drzi.vetar < trazi.vetar ? 'text-red-700' : 'text-black'} />
        </div>
        <p className="mt-3 text-sm leading-snug text-gray-600">{drzi.sneg} kg/m² je oko {cmSnega(granicni || 0)} cm slegnutog snega. Rezerva je povrh ovih brojeva. Kad sneg i vetar dođu zajedno, sme manje od svakog posebno, i to je već u tabeli gore.</p>
      </section>

      <section>
        <Naslov>Koliko se savija</Naslov>
        <div className="grid grid-cols-3 divide-x divide-gray-200">
          {savijanje.map(([ime, sta, x]) => (
            <Polje key={ime} naziv={<>{ime}<br />{sta}</>} broj={zarez(x.mm / 10)} jedinica="cm" ispod={`preporuka ${zarez(x.dozvoljeno / 10)}`} ton={x.mm > x.dozvoljeno ? 'text-amber-800' : 'text-black'} />
          ))}
        </div>
        <p className="mt-3 text-sm leading-snug text-gray-600">Savijanje nije isto što i snaga. Preko preporuke ne znači da puca, nego da se vrata zaglavljuju, a spojevi panela rade.</p>
      </section>
    </>
  )
}

const GRUPE_POJACANJA = [
  { vrsta: 'stub', naslov: 'Stubovi', opis: 'Prvi broj je sigurnosni faktor, propis traži 1,5. Desno je koliko vrh ide u stranu.' },
  { vrsta: 'binder', naslov: 'Binderi', opis: 'Prvi broj je sigurnosni faktor najslabije cevi, a desno je koliko se sredina spušta.', sve: true },
  { vrsta: 'roznjaca', naslov: 'Rožnjače', opis: 'Prvi broj je sigurnosni faktor, a desno je koliko se spuštaju.', sve: true },
]

function Pojacanja({ varijante, rezultati }) {
  return GRUPE_POJACANJA.map(({ vrsta, naslov, opis, sve }) => {
    const redovi = (varijante || []).filter((v) => v.vrsta === vrsta).map((v) => {
      const r = rezultati[v.kljuc]
      return { ...v, r, k: v.kandidati[r?.izbor ?? 0] }
    })
    if (redovi.length < 2) return null
    const sadasnjiPada = redovi.find((v) => v.sadasnji)?.r?.u > 1
    // Kad sadašnji ne prolazi, slabiji od njega nisu rešenje
    const prikazani = redovi.filter((v) => sve || v.sadasnji || v.zatege || !(sadasnjiPada && v.k.razlika <= 0)).sort((x, y) => x.k.razlika - y.k.razlika)
    const najjeftiniji = redovi.every((v) => v.r !== undefined) ? prikazani.find((v) => v.r && v.r.u <= 1) : null
    return (
      <section key={vrsta}>
        <Naslov opis={opis}>{naslov}</Naslov>
        <ul className="border-b border-gray-200">
          {prikazani.map(({ kljuc, naziv, sadasnji, r, k }) => (
            <li key={kljuc} className={`border-t border-gray-200 py-3 ${sadasnji ? '-mx-4 bg-gray-50 px-4' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-semibold leading-tight">{naziv}</p>
                  {k.opis && <p className="mt-0.5 text-sm leading-snug text-gray-600">{k.opis}</p>}
                </div>
                {sadasnji
                  ? <span className="shrink-0 pt-0.5 text-sm font-semibold text-gray-600">izabrano</span>
                  : (
                    <button type="button" disabled={!r} onClick={k.primeni} className="min-h-[48px] w-[92px] shrink-0 rounded-md bg-white px-2 ring-1 ring-inset ring-gray-400 disabled:opacity-40">
                      <span className="block text-[15px] font-bold leading-tight tabular-nums">{k.razlika > 0 ? '+' : k.razlika < 0 ? '−' : ''}{Math.abs(Math.round(k.razlika)).toLocaleString('de-DE')} €</span>
                      <span className="block text-[13px] leading-tight text-gray-600">izaberi</span>
                    </button>
                  )}
              </div>
              {r ? (
                <div className="mt-2 flex items-center gap-3">
                  <Traka udeo={r.udeo} className="flex-1" />
                  <Faktor udeo={r.udeo} className="w-11 text-[15px]" />
                  <span className="w-14 shrink-0 text-right text-[15px] tabular-nums text-gray-600">{zarez(r.pomak / 10)} cm</span>
                </div>
              ) : <p className="mt-2 text-sm text-gray-600">{r === null ? 'Nije moglo da se izračuna.' : 'Računam...'}</p>}
              {najjeftiniji?.kljuc === kljuc && !sadasnji && <p className="mt-1.5 text-sm font-semibold text-green-800">Najjeftinije koje drži</p>}
            </li>
          ))}
        </ul>
      </section>
    )
  })
}

function Detalji({ rez }) {
  const { tabela, temelj, stopa, kontrole, model } = rez
  const celija = (x) => <td className={`py-2 pl-2 text-right tabular-nums ${x && x.u > 1 ? 'font-semibold text-red-700' : ''}`}>{x ? procenat(x.u) : '–'}</td>
  const sile = [
    ['Sneg na tlu, sk', `${zarez(model.sk)} kN/m²`], ['Osnovna brzina vetra', `${model.cfg.vb} m/s`], ['Teren', model.cfg.teren === 'naselje' ? 'III' : 'II'], ['Sneg uz najjači vetar, ψ0', zarez(model.cfg.psiS ?? 0.5)], ['Pritisak vetra, qp', `${zarez(model.qp, 2)} kN/m²`],
    ['Pritisak na stopu', `do ${Math.round(temelj.pritisak)} kN`], ['Odizanje stope', `do ${Math.round(temelj.odizanje)} kN`], ['Vodoravna sila', `do ${Math.round(temelj.horizontalna)} kN`], ['Moment u stopi', `do ${Math.round(temelj.moment)} kNm`],
    ['Donja ploča 10 mm, približno', procenat(stopa.u)],
  ]
  return (
    <>
      <section>
        <Naslov opis="Iskorišćenost po Evrokodu 3 sa već uračunatim koeficijentima (težina 1,35, sneg i vetar 1,5). 100% je granica propisa, a ne lom.">Za statičara</Naslov>
        <table className="w-full text-[15px]">
          <thead><tr className="text-sm text-gray-600"><th className="py-1.5 text-left font-medium">Deo</th><th className="pl-2 text-right font-medium">Sneg</th><th className="pl-2 text-right font-medium">Vetar</th><th className="pl-2 text-right font-medium">Oba</th></tr></thead>
          <tbody>{tabela.map((r) => <tr key={r.grupa} className="border-t border-gray-200"><td className="py-2">{r.naziv}<span className="block text-sm text-gray-600">{profilTekst(r.profil)}</span></td>{celija(r.sneg)}{celija(r.vetar)}{celija(r.oba)}</tr>)}</tbody>
        </table>
        <dl className="mt-4 border-t border-gray-200">
          {sile.map(([ime, v]) => <div key={ime} className="flex justify-between gap-3 border-b border-gray-200 py-2 text-[15px]"><dt className="text-gray-600">{ime}</dt><dd className="font-semibold tabular-nums">{v}</dd></div>)}
        </dl>
      </section>
      <section>
        <Naslov>{kontrole.ok ? 'Samoprovera: račun se slaže' : 'Samoprovera: NE slaže se, ne koristiti rezultat'}</Naslov>
        <ul className="space-y-2.5">
          {kontrole.stavke.map((s) => (
            <li key={s.naziv} className="flex gap-2.5 text-[15px] leading-snug">
              <Znak ok={s.ok} velicina={20} className={`mt-px ${s.ok ? 'text-green-700' : 'text-red-700'}`} />
              <span>{s.naziv}<span className="block text-sm text-gray-600">{s.opis}, odstupanje {s.greska < 1e-5 ? 'ispod 0,001' : zarez(s.greska * 100, 2)}%</span></span>
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-3 text-[15px] leading-relaxed text-gray-700">
        <Naslov>Kako je računato</Naslov>
        <p>Sigurnosni faktor je broj kojim bi težina snega i pritisak vetra mogli da se pomnože dok najslabiji deo ne dođe do svoje računske snage, uz težinu konstrukcije uvećanu za 35%. Faktor 1,5 je isto što i 100% u tabeli za statičara. Kod vetra je 1,5 puta veći pritisak isto što i oko 1,2 puta veća brzina. Rezerva ne pokriva loš var, tanju cev ni nanos snega. Centimetri su za slegnut sneg; svež je upola lakši, a mokar duplo teži.</p>
        <p>Prostorni model svih štapova, čelik S235, Evrokod 1 i 3, sneg i vetar po mestima iz srpskih priloga. Stubovi su uklješteni u temelj preko ankera zalivenih u beton, {model.cfg.plocaSpojaMm ? 'binder je vezan za stub pločama sa 4 šrafa M16 8.8, koje popuštaju malo (na prvom i poslednjem binderu su samo 2 šrafa, pa je tu zglob)' : 'binder je zglobno oslonjen na stub'}, a rožnjače su proste grede između bindera. Ako su neprekidne preko bindera, ugib im je znatno manji. Uračunato je i naginjanje bindera duž hale pod snegom.</p>
        <p>Ako je rožnjača nastavljena između dva bindera, var mora da bude oko cele cevi, jer je baš tu najviše opterećena.</p>
        <p>Letve, panel i lim u stvarnosti ukrućuju halu, ali se ovde ne računa na njih. Zato je vetar na strožoj strani.</p>
        <p>Krov je računat kao {model.cfg.krov === 'lim' ? 'lim, 7 kg/m² sa šrafovima' : 'sendvič panel, 12 kg/m² sa šrafovima'}. Lim je lakši od panela, pa uz njega hala drži oko 3 do 5% više. Čvrstina panela ili lima se ne dodaje rožnjačama.</p>
        {model.mere.visinaKraja > 0 && !model.zatvorena && <p>Hala je otvorena, pa vetar prolazi i kroz razmak na kraju bindera. Ako se taj razmak zatvori limom, stubovi primaju više vetra nego što je ovde računato.</p>}
        <p><b className="text-black">Upoređeno sa:</b> programom PyNite (sile i savijanje), primerima iz priručnika SCI P374 i Ferpinta i kalkulatorom EurocodeApplied (nosivost cevi), i objavljenom tabelom snega za Srbiju. Brojevi se slažu.</p>
        <p><b className="text-black">Nije provereno:</b> kvalitet varova, šrafovi, čupanje ankera, armatura stope, zemljotres, nanosi snega uz viši objekat, jači udari vetra na samim ivicama krova.</p>
        <p>Ovo je kontrolni proračun. Konačnu proveru i odobrenje daje statičar.</p>
      </section>
    </>
  )
}

export default function StatikaEkran({
  rez, lib, greska, p, setP, zategeInfo, imaLetve, visina, rezim, onRezim, smerVetra, onSmer, smerovi, napomenaSlike, kartica, setKartica, varijante, rezultati,
  onSlika, slikaStanje, onSnimak, pravimSnimak, snimak,
}) {
  const delovi = rez ? [...rez.tabela].sort((a, b) => najUdeo(b) - najUdeo(a)) : []
  const slabi = delovi.filter((r) => !dovoljno(najUdeo(r)))
  const prvi = delovi[0]
  const ok = rez && !slabi.length
  // Bez zatega u krovu široka hala popušta tako što se binderi prevrnu
  const prevrceSe = rez && !rez.prevrtanje.krovneZatege && rez.prevrtanje.alfa < 1.3 && slabi.some((r) => r.grupa === 'gornji')
  const dugme = 'flex h-12 flex-1 items-center justify-center rounded-md text-base font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60'
  return (
    <div className="pb-24">
      <div role="group" aria-label="Teret na slici" className="flex gap-1.5 px-4 py-3">
        {REZIMI.map(([kljuc, ime]) => (
          <button key={kljuc} type="button" aria-pressed={rezim === kljuc} onClick={() => onRezim(kljuc)} className={`min-h-[46px] flex-1 whitespace-nowrap rounded-md px-2 text-[15px] font-semibold ${rezim === kljuc ? 'bg-black text-white' : 'ring-1 ring-inset ring-gray-300'}`}>{ime}</button>
        ))}
      </div>
      {napomenaSlike && <p className="px-4 pb-3 text-sm leading-snug text-gray-600">{napomenaSlike}</p>}

      <div className={`flex min-h-[84px] items-center gap-3.5 px-4 py-3 text-white ${!rez ? 'bg-gray-600' : ok ? 'bg-green-800' : 'bg-red-800'}`} role="status">
        {rez && <span style={{ '--znak': ok ? '#17693b' : '#a31515' }}><Znak ok={ok} velicina={40} className="text-white" /></span>}
        <div className="min-w-0">
          <p className="text-[22px] font-bold leading-tight">{greska ? 'Proračun nije uspeo' : !rez ? 'Računam...' : ok ? 'Hala drži, i to sa rezervom' : `Ispod propisa: ${slabi.map((r) => r.naziv.toLowerCase()).join(', ')}`}</p>
          <p className="mt-0.5 text-[15px] leading-snug text-white/90">
            {greska || (rez && (ok
              ? `Izdržala bi ${faktorTekst(najUdeo(prvi))} puta veći teret od snega i vetra nego što je ${p.rucno ? 'izabrano' : `propisano za ${gdeJe(p)}`}.`
              : prevrceSe ? 'Pod snegom bi se binderi prevrnuli duž hale. Treba X bar u jednom polju krova.'
                : opisIspod(rez, najUdeo(prvi), `${UZROK[najRezim(prvi)]}, za ${gdeJe(p)}`)))}
          </p>
        </div>
      </div>

      {rez && !zategeInfo.izabrane && (
        <p className="border-b border-gray-200 bg-gray-50 px-4 py-2.5 text-sm leading-snug text-gray-700">
          Računato sa zategama (X) u jednom polju po dužini. Nisu u ceni, a koštaju {zategeInfo.cena}.
        </p>
      )}

      <div role="tablist" aria-label="Statika" className="sticky top-[52px] z-10 flex border-b border-gray-300 bg-white lg:top-0">
        {KARTICE.map(([kljuc, ime]) => (
          <button key={kljuc} type="button" role="tab" aria-selected={kartica === kljuc} onClick={() => setKartica(kljuc)} className={`min-h-[50px] flex-1 border-b-[3px] px-1 text-[15px] ${kartica === kljuc ? 'border-red-700 font-bold' : 'border-transparent text-gray-600'}`}>{ime}</button>
        ))}
      </div>

      <div role="tabpanel" className="space-y-8 px-4 py-4">
        {kartica === 'teret' ? (
          <>
            <StatikaOpterecenja p={p} setP={setP} otvorena={rez ? !rez.model.zatvorena : true} imaLetve={imaLetve} visina={visina} zategeInfo={zategeInfo} />
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-gray-600">Vetar na slici duva</span>
              <select value={smerVetra} onChange={(e) => onSmer(e.target.value)} className="min-h-[46px] w-full rounded-md border border-gray-300 bg-white px-3 text-base">
                <option value="najgori">iz najgoreg pravca</option>
                {Object.entries(smerovi).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <span className="mt-1.5 block text-sm text-gray-600">Menja samo sliku. Rezultat uvek gleda sve pravce.</span>
            </label>
          </>
        ) : !rez ? null
          : kartica === 'pojacanja' ? <Pojacanja varijante={varijante} rezultati={rezultati} />
            : kartica === 'detalji' ? <Detalji rez={rez} />
              : <Rezultat rez={rez} kmh={lib.udarKmh} onPojacanja={() => setKartica('pojacanja')} />}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 bg-black lg:left-auto lg:w-[460px]" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        {slikaStanje === 'greska' && <p className="bg-white px-4 py-2 text-sm font-medium text-red-700" role="alert">Telefon nije dozvolio kopiranje slike. Pokušaj još jednom.</p>}
        <div className="flex gap-2 px-4 py-2">
          <button type="button" onClick={onSlika} disabled={slikaStanje === 'pravim' || !rez} className={`${dugme} ${slikaStanje === 'gotovo' ? 'bg-green-600 text-white' : 'bg-white text-black'}`}>{slikaStanje === 'gotovo' ? 'Kopirano' : slikaStanje === 'pravim' ? 'Kopiram...' : 'Kopiraj sliku'}</button>
          <button type="button" onClick={onSnimak} disabled={pravimSnimak || !rez} className={`${dugme} bg-red-600 text-white`}>{pravimSnimak ? 'Pravim...' : 'Snimak za kupca'}</button>
        </div>
      </div>

      {snimak && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" role="dialog" aria-label="Snimak za kupca">
          <div className="max-h-[94svh] w-full max-w-[520px] overflow-y-auto bg-white px-4 pb-6 pt-2">
            {snimak}
            {rez && rez.najgori[rezim].u > 1 && <p className="mt-2 text-[15px] font-medium leading-snug text-red-700">Na snimku piše da je hala ispod propisa. Pre slanja kupcu izaberi jači profil.</p>}
          </div>
        </div>
      )}
    </div>
  )
}
