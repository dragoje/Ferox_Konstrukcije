'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { OptionButtons } from './ui'
import { SNEG_NIVOI, VETAR_NIVOI, KG_PO_KN, udarniPritisak, udarKmh } from '@/lib/statika/opterecenja'
import { MESTA, KARTA_SNEGA, KARTA_VETRA, kartaKod, teretZaMesto, raspakujNaselja, nadjiNaselja, blizuCega } from '@/lib/statika/mesta'

export const kgNaKrovu = (sk) => Math.round(0.8 * sk * KG_PO_KN)
export const cmSnega = (sk) => Math.round(kgNaKrovu(sk) / 2 / 5) * 5 // slegnut sneg oko 200 kg/m³
export const udarVetra = (vb, visina, teren) => Math.round(udarKmh(udarniPritisak(vb, visina, teren)))
export const gdeJe = (p) => (p.rucno ? 'izabrano opterećenje' : `mesto ${p.mesto}`)

const broj = (v) => String(v).replace('.', ',')
export const knm2 = (v) => (Number.isInteger(v * 10) ? v.toFixed(1).replace('.', ',') : broj(v))
const Naslov = ({ children, htmlFor }) => <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-gray-600">{children}</label>
const Karta = ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-gray-900 underline">{children}</a>
const POLJE = 'min-h-[46px] w-full rounded-lg border border-gray-300 bg-white px-3 text-base text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900'

let ucitano = null // spisak se učitava jednom, tek kad zatreba
const ucitajNaselja = () => (ucitano ??= import('@/lib/statika/naselja.json').then((m) => raspakujNaselja(m.default)).catch((e) => { ucitano = null; throw e }))

function PoljeMesta({ p, set, id }) {
  const [upit, setUpit] = useState(null) // null = ne kuca se, stoji izabrano mesto
  const [naselja, setNaselja] = useState(null)
  const [greska, setGreska] = useState(false)
  const polje = useRef(null)
  const kuca = upit !== null

  useEffect(() => {
    if (!kuca || naselja) return undefined
    let ziv = true
    ucitajNaselja().then((n) => ziv && setNaselja(n), () => ziv && setGreska(true))
    return () => { ziv = false }
  }, [kuca, naselja])

  const nadjena = useMemo(() => (naselja && kuca ? nadjiNaselja(naselja, upit).map((n) => ({ ...n, blizu: n.vece ? null : blizuCega(naselja, n) })) : []), [naselja, kuca, upit])

  const izaberi = (n) => {
    const tabela = MESTA.find((m) => m.naziv === n.naziv && n.vece)
    const m = { mesto: n.naziv, okrug: n.okrug, visinaM: n.visina, lat: tabela?.lat ?? n.lat, lon: tabela?.lon ?? n.lon }
    set({ ...m, ...teretZaMesto({ naziv: m.mesto, visina: m.visinaM, lat: m.lat, lon: m.lon }) })
    setUpit(null)
    polje.current?.blur()
  }

  return (
    <div>
      <Naslov htmlFor={id}>Mesto gde se gradi</Naslov>
      <input
        ref={polje} id={id} type="text" role="combobox" aria-expanded={nadjena.length > 0} aria-controls={`${id}-lista`} aria-autocomplete="list"
        autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" placeholder="Upiši grad ili selo"
        value={upit ?? p.mesto ?? ''}
        onFocus={() => {
          setUpit('')
          // Kad se otvori tastatura, polje ide na vrh da se vidi spisak ispod njega
          setTimeout(() => polje.current === document.activeElement && polje.current.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300)
        }}
        onBlur={() => setUpit(null)}
        onChange={(e) => setUpit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && nadjena[0]) { e.preventDefault(); izaberi(nadjena[0]) }
          if (e.key === 'Escape') polje.current?.blur()
        }}
        className={`${POLJE} scroll-mt-32 font-medium`}
      />
      {kuca && (
        <ul id={`${id}-lista`} role="listbox" aria-label="Nađena mesta" className="mt-1.5 divide-y divide-gray-200 overflow-hidden rounded-lg border border-gray-300 bg-white empty:hidden">
          {nadjena.map((n, i) => (
            <li key={`${n.naziv}-${n.lat}-${n.lon}-${i}`} role="option" aria-selected={false}>
              <button type="button" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => izaberi(n)} className="flex min-h-[52px] w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-gray-50">
                <span className="min-w-0">
                  <span className="block text-[15px] font-medium text-gray-900">{n.naziv}</span>
                  <span className="block text-xs text-gray-500">{n.okrug === 'Beograd' ? 'Beograd' : `${n.okrug} okrug`}{n.blizu ? `, blizu: ${n.blizu}` : ''}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-gray-600">{n.visina} m</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {kuca && nadjena.length === 0 && (
        <p role="status" className="mt-1.5 text-xs text-gray-500">
          {greska ? 'Spisak mesta nije učitan. Proveri internet ili izaberi jačinu.'
            : upit.trim().length < 2 ? 'Upiši bar dva slova, može i bez kvačica.'
              : !naselja ? 'Tražim mesto.'
                : 'Nema tog mesta. Upiši veće mesto u blizini ili izaberi jačinu.'}
        </p>
      )}
    </div>
  )
}

// Broj koji se slobodno kuca; javlja se samo ispravna vrednost
function BrojnoPolje({ id, value, onChange, min, max, decimalno, ...ostalo }) {
  const [tekst, setTekst] = useState(null)
  return (
    <input
      id={id} type="text" inputMode={decimalno ? 'decimal' : 'numeric'} autoComplete="off"
      value={tekst ?? broj(value)}
      onFocus={(e) => { setTekst(broj(value)); const el = e.target; requestAnimationFrame(() => el.select()) }}
      onBlur={() => setTekst(null)}
      onChange={(e) => {
        const t = e.target.value.replace(decimalno ? /[^\d.,]/g : /\D/g, '')
        setTekst(t)
        const v = Number(t.replace(',', '.'))
        if (t && v >= min && v <= max) onChange(v)
      }}
      className={`${POLJE} max-w-[7rem] tabular-nums`}
      {...ostalo}
    />
  )
}

function Nivoi({ p, set }) {
  return (
    <div role="radiogroup" aria-label="Jačina snega" className="divide-y divide-gray-200 overflow-hidden rounded-lg border border-gray-300 bg-white">
      {SNEG_NIVOI.map((n) => {
        const jeste = n.sk === p.sk
        return (
          <button
            key={n.sk} type="button" role="radio" aria-checked={jeste} onClick={() => set({ sk: n.sk })}
            className={`flex min-h-[54px] w-full items-center justify-between gap-3 px-3 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gray-900 ${jeste ? 'bg-gray-900 text-white' : 'text-gray-900 hover:bg-gray-50'}`}
          >
            <span>
              <span className="block text-[15px] font-medium">{n.naziv}</span>
              <span className={`block text-xs ${jeste ? 'text-gray-300' : 'text-gray-500'}`}>{n.visina}</span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <span className="block text-[15px] font-medium">{knm2(n.sk)} kN/m²</span>
              <span className={`block text-xs ${jeste ? 'text-gray-300' : 'text-gray-500'}`}>{kgNaKrovu(n.sk)} kg/m² na krovu</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Izbor snega i vetra: po mestu ili po jačini. visina i teren su za brzinu udara vetra. */
export function IzborTereta({ p, set, id, visina }) {
  const mesto = { naziv: p.mesto, visina: p.visinaM, lat: p.lat, lon: p.lon }
  return (
    <div id="statika-teret" className="scroll-mt-28 space-y-3">
      <OptionButtons
        ariaLabel="Kako se bira teret" stretch value={p.rucno ? 'jacina' : 'mesto'}
        onChange={(v) => set(v === 'jacina'
          ? { rucno: true, sk: (SNEG_NIVOI.find((n) => n.sk >= p.sk) ?? SNEG_NIVOI.at(-1)).sk }
          : { rucno: false, ...teretZaMesto(mesto) })}
        options={[{ value: 'mesto', label: 'Po mestu' }, { value: 'jacina', label: 'Po jačini' }]}
      />

      {!p.rucno && (
        <>
          <PoljeMesta p={p} set={set} id={id} />
          <div>
            <Naslov htmlFor={`${id}-visina`}>Nadmorska visina (m)</Naslov>
            <div className="flex items-center gap-3">
              <BrojnoPolje key={`${p.mesto}-${p.lat}`} id={`${id}-visina`} value={p.visinaM} min={20} max={2100} onChange={(visinaM) => set({ visinaM, ...teretZaMesto({ ...mesto, visina: visinaM }) })} />
              <p className="text-xs text-gray-500">Promeni ako je gradilište na brdu iznad mesta.</p>
            </div>
          </div>
        </>
      )}

      {p.rucno && (
        <>
          <div>
            <Naslov>Sneg, prema nadmorskoj visini gradilišta</Naslov>
            <Nivoi p={p} set={set} />
            <p className="mt-1.5 text-xs text-gray-500">Na istoku Srbije (Bor, Zaječar, Negotin, Kladovo, Veliko Gradište, Ćuprija) uzmi jedan nivo jače nego što kaže visina.</p>
          </div>
          <div>
            <Naslov>Vetar (m/s)</Naslov>
            <OptionButtons ariaLabel="Brzina vetra" value={p.vb} onChange={(vb) => set({ vb })} options={VETAR_NIVOI.map((v) => ({ value: v.vb, label: String(v.vb) }))} />
            <p className="mt-1.5 text-xs text-gray-500">{VETAR_NIVOI.find((v) => v.vb === p.vb)?.opis}.</p>
          </div>
          <div>
            <Naslov htmlFor={`${id}-sk`}>Imaš tačan broj za sneg od statičara (kN/m²)</Naslov>
            <BrojnoPolje id={`${id}-sk`} decimalno value={p.sk} min={1} max={12} onChange={(sk) => set({ sk })} />
          </div>
        </>
      )}

      <div className="rounded-lg bg-gray-100 px-3 py-2.5 text-sm tabular-nums text-gray-900" aria-live="polite">
        <p><b className="font-semibold">Sneg {knm2(p.sk)} kN/m²</b>, to je {kgNaKrovu(p.sk)} kg/m² na krovu</p>
        <p><b className="font-semibold">Vetar {p.vb} m/s</b>, udari do {udarVetra(p.vb, visina, p.teren)} km/h</p>
        <p className="mt-1 text-xs text-gray-600">
          {p.rucno ? <>Zvanične karte: <Karta href={KARTA_SNEGA}>sneg</Karta> i <Karta href={KARTA_VETRA}>vetar</Karta>.</>
            : p.zvanicno ? 'Brojevi su iz tabele u srpskom propisu.'
              : <>Procena prema najbližim mestima iz propisa i visini, zaokružena naviše. Proveri na karti: <Karta href={kartaKod(KARTA_SNEGA, p)}>sneg</Karta> i <Karta href={kartaKod(KARTA_VETRA, p)}>vetar</Karta>.</>}
        </p>
      </div>
    </div>
  )
}
