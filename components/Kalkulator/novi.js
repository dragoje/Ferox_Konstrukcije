'use client'

import { useEffect, useRef, useState } from 'react'

const zarez = (v) => String(v).replace('.', ',')

/** Presek kutijaste cevi u razmeri: 1 cm = 2 px, sa stvarnom debljinom zida (malo pojačanom da se vidi) */
export function Presek({ tip, debljina, className = '', razmera = 0.24 }) {
  const [a, b = a] = String(tip).split('x').map(Number)
  const t = Math.max(1.6, parseFloat(debljina) * razmera * 1.5 || 1.6)
  const [w, h] = [b * razmera, a * razmera]
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={className} aria-hidden>
      <rect x={t / 2} y={t / 2} width={w - t} height={h - t} rx={t * 0.9} fill="none" stroke="currentColor" strokeWidth={t} />
    </svg>
  )
}

const KROV = {
  1: 'M4 40V22L76 6V40M4 29L76 13M4 29L16 19.3L28 23.7L40 14L52 18.3L64 8.7L76 13',
  2: 'M4 40V20L40 6L76 20V40M4 20H76M22 20V13L4 20M22 13L40 20V6M40 20L58 13V20M58 13L76 20',
}
const KROV_TROUGAO = 'M4 40V26H76V40M4 26L76 6V26M22 26V21L40 26V16L58 26V11L76 26'

export function IzborKrova({ value, onChange, paralelna }) {
  return (
    <div role="radiogroup" aria-label="Krov" className="grid grid-cols-2 gap-2">
      {[[1, 'Jedna voda'], [2, 'Dve vode']].map(([v, ime]) => {
        const izabrano = v === value
        return (
          <button
            key={v} type="button" role="radio" aria-checked={izabrano} onClick={() => onChange(v)}
            className={`flex min-h-[60px] items-center justify-center gap-2 whitespace-nowrap rounded-md px-1 text-base font-semibold sm:gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${izabrano ? 'bg-white text-red-700' : 'text-white ring-1 ring-inset ring-white/50'}`}
          >
            <svg width="52" height="29" className="shrink-0" viewBox="0 0 80 44" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
              <path d={v === 1 && !paralelna ? KROV_TROUGAO : KROV[v]} />
            </svg>
            {ime}
          </button>
        )
      })}
    </div>
  )
}

const MERE = [
  { kljuc: 'length', ime: 'dužina', korak: 1, min: 1, max: 100 },
  { kljuc: 'width', ime: 'širina', korak: 1, min: 5, max: 18 },
  { kljuc: 'height', ime: 'visina', korak: 0.5, min: 2.5, max: 6 },
]

/**
 * Tri velike mere. Dodirom se polje isprazni (stara mera ostaje bledo), pa se odmah kuca nova; tačka, zarez, x ili razmak prelaze na sledeću meru,
 * tako da "20.10.4" ide bez dizanja prstiju sa tastature.
 */
export function Mere({ mere, proveri, onPromena }) {
  const [tekst, setTekst] = useState(null) // { i, v } dok se kuca
  const [greska, setGreska] = useState(null)
  const polja = useRef([])

  const predaj = (nove) => {
    const r = proveri(`${nove.length}x${nove.width}x${nove.height}`)
    if (r.error) return r.error
    onPromena(r)
    return null
  }
  const upisi = (i, v) => {
    const broj = parseFloat(String(v).replace(',', '.'))
    if (!Number.isFinite(broj)) return 'Upiši broj'
    return predaj({ ...mere, [MERE[i].kljuc]: broj })
  }
  const kucaj = (i, raw) => {
    const cela = raw.match(/^\s*(\d+)\s*[xX×*]\s*(\d+)\s*[xX×*]\s*(\d+(?:[.,]\d)?)\s*$/) // nalepljeno "20x10x4"
    if (cela) {
      setTekst(null)
      setGreska(predaj({ length: +cela[1], width: +cela[2], height: parseFloat(cela[3].replace(',', '.')) }))
      return
    }
    const sledeci = i < 2 && /\d[.,xX×*\s]$/.test(raw)
    const cist = raw.replace(i < 2 ? /[^\d]/g : /[^\d.,]/g, '')
    if (sledeci) {
      setGreska(upisi(i, cist))
      polja.current[i + 1]?.focus()
      return
    }
    setTekst({ i, v: cist })
    setGreska(null)
    upisi(i, cist)
  }

  return (
    <div>
      <div className="grid grid-cols-3 gap-3">
        {MERE.map(({ kljuc, ime, korak, min, max }, i) => {
          const v = mere[kljuc]
          const pomeri = (za) => { setTekst(null); setGreska(predaj({ ...mere, [kljuc]: Math.min(max, Math.max(min, v + za)) })) }
          return (
            <div key={kljuc} className="min-w-0 text-center">
              <input
                ref={(el) => { polja.current[i] = el }}
                id={`mera-${kljuc}`}
                type="text" inputMode="decimal" autoComplete="off" enterKeyHint="done"
                aria-label={`${ime[0].toUpperCase()}${ime.slice(1)} hale u metrima`}
                value={tekst?.i === i ? tekst.v : zarez(v)}
                placeholder={zarez(v)}
                onFocus={() => setTekst({ i, v: '' })}
                onChange={(e) => kucaj(i, e.target.value)}
                onBlur={() => { if (tekst?.i !== i) return; if (tekst.v) setGreska(upisi(i, tekst.v)); setTekst(null) }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur() }}
                className="kota block w-full rounded-md bg-transparent p-0 text-center text-[58px] leading-[62px] text-white caret-white placeholder:text-white/35 focus:bg-black/20 focus:outline-none"
              />
              <div className="kotna-linija" aria-hidden />
              <div className="flex items-center justify-between">
                <button type="button" aria-label={`${ime} manja`} disabled={v <= min} onClick={() => pomeri(-korak)} className="h-11 w-9 rounded-md text-[28px] font-medium leading-none disabled:opacity-30">−</button>
                <label htmlFor={`mera-${kljuc}`} className="text-[15px]">{ime}</label>
                <button type="button" aria-label={`${ime} veća`} disabled={v >= max} onClick={() => pomeri(korak)} className="h-11 w-9 rounded-md text-[28px] font-medium leading-none disabled:opacity-30">+</button>
              </div>
            </div>
          )
        })}
      </div>
      <p role="status" className={greska ? 'rounded-md bg-white px-3 py-2 text-sm font-medium text-red-700' : 'sr-only'}>{greska || ''}</p>
    </div>
  )
}

/** Red u spisku: naziv i trenutni izbor, a dodir otvara izbor ispod njega. Otvoren je najviše jedan; `stalno` je uvek otvoren i bez strelice. */
export function Red({ id, naziv, vrednost, ton, slika, otvoren, setOtvoren, stalno, children }) {
  const ref = useRef(null)
  const jeste = otvoren === id
  useEffect(() => {
    if (!jeste) return
    const mirno = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ref.current?.scrollIntoView({ behavior: mirno ? 'auto' : 'smooth', block: 'start' })
  }, [jeste])
  if (stalno) {
    return (
      <section className="border-b border-gray-200 px-4 pb-4 pt-3">
        <h3 className="mb-2.5 flex items-baseline justify-between gap-3">
          <span className="text-[17px] font-bold">{naziv}</span>
          <span className="text-[15px] text-gray-600">{vrednost}</span>
        </h3>
        {children}
      </section>
    )
  }
  return (
    <section ref={ref} className={`red-naslov border-b border-gray-200 ${jeste ? 'bg-gray-50' : 'bg-white'}`}>
      <h3>
        <button
          type="button" aria-expanded={jeste} onClick={() => setOtvoren(jeste ? null : id)}
          className="flex min-h-[58px] w-full items-center gap-3 px-4 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-700"
        >
          <span className="shrink-0 text-[17px] text-black">{naziv}</span>
          <span className={`min-w-0 flex-1 text-right text-[17px] font-semibold leading-tight ${ton || 'text-black'}`}>{vrednost}</span>
          {slika && <span className="flex w-9 shrink-0 items-center justify-center text-black">{slika}</span>}
          <svg width="14" height="14" viewBox="0 0 14 14" className={`shrink-0 text-red-700 transition-transform ${jeste ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 4.5L7 9.5L12 4.5" /></svg>
        </button>
      </h3>
      {jeste && <div className="otvori px-4 pb-5 pt-1">{children}</div>}
    </section>
  )
}

/** Red koji otvara poseban ekran */
export function RedVeza({ naziv, vrednost, ton, onClick }) {
  return (
    <h3 className="border-b border-gray-200 bg-white">
      <button type="button" onClick={onClick} className="flex min-h-[58px] w-full items-center gap-3 px-4 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-700">
        <span className="shrink-0 text-[17px] text-black">{naziv}</span>
        <span className={`min-w-0 flex-1 text-right text-[17px] font-semibold leading-tight ${ton || 'text-black'}`}>{vrednost}</span>
        <svg width="14" height="14" viewBox="0 0 14 14" className="shrink-0 text-red-700" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4.500 2L9.500 7L4.500 12" /></svg>
      </button>
    </h3>
  )
}

/** Izbor profila: svaki je nacrtan u istoj razmeri, pa se odmah vidi koliko je veći */
export function IzborProfila({ ariaLabel, opcije, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={`grid gap-1.5 ${opcije.length > 6 ? 'grid-cols-4' : 'grid-cols-3'}`}>
      {opcije.map((o) => {
        const izabrano = o.value === value
        return (
          <button
            key={String(o.value)} type="button" role="radio" aria-checked={izabrano} onClick={() => onChange(o.value)}
            className={`relative flex min-h-[84px] flex-col items-center justify-end gap-1 rounded-md px-0.5 pb-1.5 pt-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2 ${izabrano ? 'bg-black text-white' : 'bg-white text-black ring-1 ring-inset ring-gray-300'}`}
          >
            {o.predlog && <span title="Predlog" className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ${izabrano ? 'bg-white' : 'bg-red-600'}`} />}
            <span className="flex flex-1 items-center"><Presek tip={o.tip} debljina={o.debljina} razmera={0.23} /></span>
            <span className="text-[15px] font-semibold leading-none">{o.naziv || o.tip.replace(/^(\d+)x\1$/, '$1 × $1').replace('x', ' × ')}</span>
            <span className={`text-[13px] leading-none ${izabrano ? 'text-gray-300' : 'text-gray-600'}`}>{o.sub || zarez(o.debljina).replace('mm', ' mm')}</span>
          </button>
        )
      })}
    </div>
  )
}

export const Napomena = ({ children }) => <p className="mt-2 text-sm leading-snug text-gray-600">{children}</p>
export const Grupa = ({ children }) => <h2 className="bg-gray-100 px-4 pb-2 pt-6 text-lg font-bold text-black">{children}</h2>

function Dugme({ stanje, ime, opis, onClick, crveno }) {
  const ok = stanje === 'gotovo'
  return (
    <button
      type="button" onClick={onClick} disabled={stanje === 'pravim'} aria-label={ok ? `${ime}: kopirano` : opis}
      className={`flex h-11 w-[98px] shrink-0 items-center justify-center gap-1.5 rounded-md text-[15px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${ok ? 'bg-green-600 text-white' : crveno ? 'bg-red-600 text-white' : 'bg-white text-black'}`}
    >
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={ok ? 2.6 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={ok ? 'M4 10.5L8.5 15L16 6' : 'M7 7V3.5h9.5V13H13M3.5 7H13v9.500H3.500z'} />
      </svg>
      {stanje === 'pravim' ? '...' : ime}
    </button>
  )
}

/** Uvek na dnu, u jednom redu: cena i kopiranje slike i teksta za kupca */
export function DonjaTraka({ cena, opis, slika, tekst, onSlika, onTekst }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 bg-black text-white lg:left-auto lg:w-[460px]" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      {slika === 'greska' && <p className="bg-white px-4 py-2 text-sm font-medium text-red-700" role="alert">Telefon nije dozvolio kopiranje slike. Pokušaj još jednom.</p>}
      <div className="flex items-center gap-2 px-4 py-2">
        <div className="min-w-0 flex-1">
          <p className="kota whitespace-nowrap text-[22px] leading-none tabular-nums">{cena}</p>
          <p className="mt-0.5 truncate text-[13px] leading-tight text-gray-300">{opis}</p>
        </div>
        <Dugme ime="Slika" opis="Kopiraj sliku" stanje={slika} onClick={onSlika} />
        <Dugme ime="Tekst" opis="Kopiraj tekst" stanje={tekst ? 'gotovo' : null} onClick={onTekst} crveno />
      </div>
    </div>
  )
}
