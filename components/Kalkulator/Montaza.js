'use client'

import { createContext, useContext, useRef } from 'react'
import { useFrame } from '@react-three/fiber'

/*
 * Animacija montaže. Redosled je kao na stranici /montaza: ankeri, stubovi, (rešetke), binderi, rožnjače, ukrućenja,
 * (letve), završno zatezanje, pa (krov i zidovi ako je izabran prikaz obloge).
 * U animaciju ulazi samo ono što je izabrano za ponudu: faza bez delova se preskače.
 * Svaki deo scene je u <Deo faza red pomak>: red 0–1 je mesto u fazi, a pomak odakle deo dolazi (m).
 */
const TRAJE_DEO = 0.9 // s, dolazak jednog dela
const PAUZA = 0.5 // s, između faza
const ogranici = (v, min, max) => Math.min(max, Math.max(min, v))

/** Faze sa početkom i trajanjem u sekundama; `delovi` je broj komada u fazi (0 = faze nema) */
export function getPlanMontaze({ ankera, stubova, resetki, bindera, binderica = 0, stubovaStrehe = false, redovaRoznjaca, komadaURedu, opisKomada, zatega, letvi, krov, zidovi }) {
  const komadaRoznjaca = redovaRoznjaca * komadaURedu
  const faze = [
    { id: 'anker', naziv: 'Anker ploče', delovi: ankera, naDeo: 0.3, max: 5,
      opis: `Anker ploče (${ankera} kom) se po tačnim merama utapaju u svež beton. Svaka ima 4 navojne šipke, 30 cm u betonu.` },
    { id: 'stub', naziv: 'Stubovi', delovi: stubova, naDeo: 0.4, max: 7,
      opis: `${ankera ? 'Stubovi idu na navojne šipke anker ploča i nivelišu pod libelu. Matice' : 'Stubovi se postavljaju na beton po merama i nivelišu pod libelu. Veze'} se u početku samo blago dotegnu.` },
    { id: 'resetka', naziv: 'Rešetke', delovi: resetki, naDeo: 1.2, max: 5, opis: 'Rešetkasti nosači idu na stubove pre bindera, jer binderi naležu na njih.' },
    { id: 'binder', naziv: 'Binderi', delovi: bindera, naDeo: 0.9, max: 9,
      opis: 'Binderi se spuštaju kranom ili viljuškarom i vezuju šrafovima za stubove. Svaki se privremeno osigura od prevrtanja dok ne dođu rožnjače.' },
    { id: 'streha', naziv: 'Binderići strehe', delovi: binderica, naDeo: 0.6, max: 6,
      opis: `Manji binderi za strehu (${binderica} kom) šrafe se sa strane na stubove hale${stubovaStrehe ? ', a na drugom kraju ležu na svoje stubove' : ''}.` },
    { id: 'roznjaca', naziv: 'Rožnjače', delovi: komadaRoznjaca, naDeo: 0.2, max: 9,
      opis: `Redova: ${redovaRoznjaca}, u svakom ${opisKomada}. Ukupno ${komadaRoznjaca} kom. Vare se za L-profile na binderima.` },
    { id: 'zatega', naziv: 'Zatege', delovi: zatega, naDeo: 0.4, max: 5, opis: 'Zatege u krst idu samo u izabrana polja. Drže halu da se ne pomera i ne uvija.' },
    { id: 'letva', naziv: 'Letve', delovi: letvi, naDeo: 0.15, max: 6, opis: 'Letve za panel ili lim na zidovima.' },
    { id: 'kraj', naziv: 'Završna provera', delovi: 1, naDeo: 2.5, max: 2.5, opis: 'Proveravaju se libela i dijagonale, pa se svi šrafovi konačno dotežu.' },
    { id: 'krov', naziv: 'Krov', delovi: krov ? 1 : 0, naDeo: 5, max: 5, opis: 'Krovne table se ređaju od jednog kraja hale do drugog, pa slemenjak i opšivke.' },
    { id: 'zid', naziv: 'Zidovi', delovi: zidovi ? 1 : 0, naDeo: 6, max: 6, opis: 'Zidovi se zatvaraju tabla po tabla, a na kraju idu ugaone opšivke.' },
  ].filter((f) => f.delovi > 0)
  let t = 0.6
  const plan = faze.map(({ delovi, naDeo, max, ...f }) => {
    const trajanje = TRAJE_DEO + ogranici(delovi * naDeo, 1, max)
    const faza = { ...f, od: t, do: t + trajanje }
    t += trajanje + PAUZA
    return faza
  })
  return { faze: plan, ukupno: t, poId: Object.fromEntries(plan.map((f) => [f.id, f])) }
}

export const getFazaIndex = (plan, t) => Math.max(0, plan.faze.findLastIndex((f) => t >= f.od - 0.05))

export const MontazaKontekst = createContext(null) // { plan, tRef } ili null kad animacija nije uključena

export function Deo({ faza, red = 0, pomak = [0, 2, 0], children }) {
  const montaza = useContext(MontazaKontekst)
  const grupa = useRef(null)
  useFrame(() => {
    if (!grupa.current) return
    const f = montaza?.plan.poId[faza]
    let p = 1
    if (f) p = ogranici((montaza.tRef.current - f.od - red * (f.do - f.od - TRAJE_DEO)) / TRAJE_DEO, 0, 1)
    const k = Math.pow(1 - p, 3)
    grupa.current.visible = p > 0
    grupa.current.position.set(pomak[0] * k, pomak[1] * k, pomak[2] * k)
  })
  return <group ref={grupa}>{children}</group>
}

/** Sat animacije, u sceni */
export function MontazaSat({ plan, tRef, pustenoRef, onTik, onKraj }) {
  useFrame((_, delta) => {
    if (tRef.current > plan.ukupno) tRef.current = plan.ukupno
    if (pustenoRef.current) {
      tRef.current = Math.min(plan.ukupno, tRef.current + Math.min(delta, 0.1))
      if (tRef.current >= plan.ukupno) onKraj()
    }
    onTik(tRef.current)
  })
  return null
}

/** Komande ispod prikaza: pusti/pauza, klizač i dugmad po fazama */
export function MontazaKomande({ plan, korak, pusteno, setPusteno, tRef, klizacRef }) {
  const naKraju = () => tRef.current >= plan.ukupno - 0.01
  const faza = plan.faze[Math.min(korak, plan.faze.length - 1)]
  return (
    <div className="mt-2 rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            if (!pusteno && naKraju()) tRef.current = 0
            setPusteno(!pusteno)
          }}
          className="min-h-[40px] w-20 shrink-0 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-800"
        >
          {pusteno ? 'Pauza' : 'Pusti'}
        </button>
        <input
          ref={klizacRef}
          type="range"
          min="0"
          max="1"
          step="0.002"
          defaultValue="0"
          aria-label="Tok montaže"
          onChange={(e) => { tRef.current = Number(e.target.value) * plan.ukupno; setPusteno(false) }}
          onPointerUp={(e) => e.currentTarget.blur()}
          className="h-2 min-w-0 flex-1 accent-slate-900"
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Koraci montaže">
        {plan.faze.map((f, i) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={i === korak}
            onClick={() => { tRef.current = f.od; setPusteno(true) }}
            className={`min-h-[36px] rounded-lg border px-2.5 text-xs font-medium transition-colors sm:text-sm ${
              i === korak ? 'border-slate-900 bg-slate-900 text-white' : i < korak ? 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {i + 1}. {f.naziv}
          </button>
        ))}
      </div>
      <p className="mt-2.5 min-h-[40px] text-sm leading-relaxed text-slate-700" aria-live="polite">{faza.opis}</p>
    </div>
  )
}
