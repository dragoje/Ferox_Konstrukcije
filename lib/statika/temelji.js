/*
 * Preporučena veličina betonske stope (samca) ispod uklještenog stuba. kN i m.
 *
 * Stopa je ukopana u zemlju do vrha, a stub na nju prenosi pritisak N, silu H i moment M. Provere:
 *  - prevrtanje: 0,9 težine protiv 1,5 vetra (EN 1990, EQU); zemlja sa strane se ne računa kao pomoć
 *  - pri stvarnom vetru rezultanta ostaje u granicama 1/3 stope, pa najviše pola osnove gubi dodir sa zemljom (EN 1997-1, 6.5.4)
 *  - pritisak na zemlju na delu osnove koji nosi (Mejerhof) do dozvoljenog
 *  - klizanje: trenje, i zemlja ispred stope
 * Armaturu stope, čupanje ankera i sleganje rešava statičar.
 */
import { uvecanjeMomenta } from './provera.js'

export const TLO = {
  slabo: { naziv: 'Slaba', opis: 'nasip, mokra ilovača', dozvoljeno: 100 },
  srednje: { naziv: 'Srednja', opis: 'obična zdrava zemlja', dozvoljeno: 150 },
  dobro: { naziv: 'Dobra', opis: 'šljunak, tvrda glina', dozvoljeno: 250 },
}
export const DUBINE_STOPE = [60, 80, 100, 120]
const GAMA_BETONA = 24
const TRENJE = 0.4
const PASIVNI = (0.5 * 2.5 * 18) / 1.4 // Kp = 2,5, γ = 18 kN/m³

/** Sve sile koje stub predaje stopi: [N, Hx, Hz, Mx, Mz, koeficijent težine, granično stanje] */
function sileNaStopi(model, resenje, stub) {
  const cvor = stub.cvorovi[0]
  const { slucajevi } = model
  const ind = (v) => slucajevi.map((s, i) => (s.vrsta === v ? i : -1)).filter((i) => i >= 0)
  const [G] = ind('G')
  const S = ind('S')
  const W = ind('W')
  const nes = { x: [ind('IGx')[0], ind('ISx')[0]], z: [ind('IGz')[0], ind('ISz')[0]] }
  const sSneg = 1.5 * (model.cfg.psiS ?? 0.5)
  const lista = []
  const dodaj = (delovi, g, granicno) => {
    const R = [0, 0, 0, 0, 0, 0]
    for (const [s, f] of delovi) {
      const r = s == null ? null : resenje.reakcije[s].get(cvor)
      if (r) for (let d = 0; d < 6; d++) R[d] += f * r[d]
    }
    const [ux, uz] = uvecanjeMomenta(model, stub, R[1])
    lista.push({ N: R[1], Hx: R[0], Hz: R[2], Mx: ux * R[3], Mz: uz * R[5], g, granicno })
  }
  for (const w of W) {
    const { smer } = slucajevi[w]
    const zn = smer[1] === '+' ? 1 : -1
    const [iG, iS] = nes[smer[0]]
    dodaj([[G, 0.9], [w, 1.5], [iG, 0.9 * zn]], 0.9, true)
    dodaj([[G, 1], [w, 1], [iG, zn]], 1, false)
    for (const s of S) {
      dodaj([[G, 1.35], [s, sSneg], [w, 1.5], [iG, 1.35 * zn], [iS, sSneg * zn]], 1.35, true)
      dodaj([[G, 1.35], [s, 1.5], [w, 0.9], [iG, 1.35 * zn], [iS, 1.5 * zn]], 1.35, true)
      dodaj([[G, 1], [s, 1], [w, 0.6], [iG, zn], [iS, zn]], 1, false)
    }
  }
  return lista
}

/** a: mera popreko hale (z), b: mera duž hale (x), h: visina stope. Vraća najveću iskorišćenost i šta je određuje. */
export function proveriStopu({ a, b, h, sile, dozvoljeno }) {
  let u = 0
  let uzrok = null
  const oceni = (v, r) => { if (v > u) { u = v; uzrok = r } }
  for (const k of sile) {
    const N = k.N + k.g * GAMA_BETONA * a * b * h
    if (N <= 0) return { u: Infinity, uzrok: 'odizanje' }
    // Moment oko sredine dna: sila H deluje na vrhu stope
    const ez = Math.abs(k.Mx + k.Hz * h) / N
    const ex = Math.abs(k.Mz - k.Hx * h) / N
    const [rz, rx] = [ez / a, ex / b]
    if (k.granicno) oceni((rz + rx) / 0.5, 'prevrtanje')
    else oceni((rz + rx) / (1 / 3), 'prevrtanje')
    if (rz >= 0.5 || rx >= 0.5) continue
    oceni(N / (a * b * (1 - 2 * rz) * (1 - 2 * rx)) / (dozvoljeno * (k.granicno ? 1.4 : 1)), 'zemlja')
    if (k.granicno) oceni(Math.hypot(k.Hx, k.Hz) / (TRENJE * N + PASIVNI * h * h * Math.min(a, b)), 'klizanje')
  }
  return { u, uzrok }
}

/** Najmanja stopa koja prolazi sve provere, na 10 cm; duža mera ide popreko hale, najviše 1,5 puta duža */
export function nadjiStopu({ sile, h, dozvoljeno, najmanje = 0.6 }) {
  const MAX = 40 // 4 m
  const od = Math.round(najmanje * 10)
  let naj = null
  for (let j = od; j <= MAX; j++) {
    for (let i = j; i <= Math.min(MAX, Math.floor(1.5 * j)); i++) {
      if (naj && i * j >= naj.a * naj.b * 100 - 1e-9) break
      const [a, b] = [i / 10, j / 10]
      const r = proveriStopu({ a, b, h, sile, dozvoljeno })
      if (r.u <= 1) { naj = { a, b, h, ...r }; break }
    }
  }
  if (!naj || naj.a === naj.b) return naj
  // Kvadratna je jednostavnija za oplatu ako troši do 8 % više betona
  for (let i = od; i <= MAX; i++) {
    if (i * i > naj.a * naj.b * 108) break
    const r = proveriStopu({ a: i / 10, b: i / 10, h, sile, dozvoljeno })
    if (r.u <= 1) return { a: i / 10, b: i / 10, h, ...r }
  }
  return naj
}

/**
 * Preporuka po grupama stubova. dubina u cm.
 * Vraća [{ naziv, broj, stopa: { a, b, h, u, uzrok } | null }] i ukupno betona u m³.
 */
export function preporuciTemelje({ model, resenje }, { tlo = 'srednje', dubina = 80 } = {}) {
  const { dozvoljeno } = TLO[tlo]
  const paralelna = model.mere.paralelna
  const grupe = new Map()
  for (const st of model.stubovi) {
    const naziv = st.grupa === 'kalkanski' ? 'Kalkanski stubovi' : st.grupa === 'stubStrehe' ? 'Stubovi strehe'
      : !paralelna ? 'Stubovi' : st.strana === 'napred' ? 'Viši stubovi' : 'Niži stubovi'
    if (!grupe.has(naziv)) grupe.set(naziv, { naziv, broj: 0, sile: [], ploca: 0 })
    const g = grupe.get(naziv)
    g.broj += 1
    g.ploca = Math.max(g.ploca, st.presek.H + 0.1)
    g.sile.push(...sileNaStopi(model, resenje, st))
  }
  const redovi = [...grupe.values()].map(({ naziv, broj, sile, ploca }) => ({
    naziv, broj, stopa: nadjiStopu({ sile, h: dubina / 100, dozvoljeno, najmanje: Math.max(0.6, Math.ceil((ploca + 0.3) * 10 - 1e-9) / 10) }),
  }))
  const beton = redovi.some((r) => !r.stopa) ? null : redovi.reduce((z, r) => z + r.broj * r.stopa.a * r.stopa.b * r.stopa.h, 0)
  return { redovi, beton }
}
