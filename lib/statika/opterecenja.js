/*
 * Opterećenja po Evrokodu sa srpskim nacionalnim prilozima. Sve u kN i m.
 *
 * SNEG (SRPS EN 1991-1-3/NA): s = μ · Ce · Ct · sk, μ = 0,8 za nagib do 30°, Ce = Ct = 1.
 *   sk se čita sa karte ili iz tabele A.1 (vidi mesta.js), nadmorska visina je već uračunata. Karta ide od 1 do preko 8 kN/m²:
 *   ravnica i većina gradova 1, istočna Srbija 1,5 i više, planine 3 do 8.
 * VETAR (SRPS EN 1991-1-4/NA): karta daje vb,0 = 19–29 m/s; većina mesta 19, Beograd i Novi Sad 21, Vršac 27.
 */
// Pet nivoa za ručni izbor. Visina je okvirna: do nje taj nivo pokriva bar 85% naselja prema proceni iz mesta.js, van istočne Srbije.
export const SNEG_NIVOI = [
  { sk: 1, naziv: 'Najmanje', doVisine: 250, visina: 'do oko 250 m' },
  { sk: 1.5, naziv: 'Malo jače', doVisine: 500, visina: 'oko 250 do 500 m' },
  { sk: 2.5, naziv: 'Srednje', doVisine: 800, visina: 'oko 500 do 800 m' },
  { sk: 4, naziv: 'Jako', doVisine: 1100, visina: 'oko 800 do 1100 m' },
  { sk: 8, naziv: 'Najveće', doVisine: Infinity, visina: 'preko 1100 m' },
]
export const VETAR_NIVOI = [
  { vb: 19, opis: 'Najmanji, veći deo Srbije' },
  { vb: 21, opis: 'Beograd, Novi Sad, Pančevo, Zlatibor' },
  { vb: 23, opis: 'Smederevo, Požarevac, Raška, Brus' },
  { vb: 25, opis: 'Veliko Gradište, Kosovska Mitrovica' },
  { vb: 27, opis: 'Vršac, jaka košava' },
  { vb: 29, opis: 'Najveći, Kopaonik i vrhovi planina' },
]
export const KG_PO_KN = 101.97
export const kgNaKrovu = (sk) => Math.round(0.8 * sk * KG_PO_KN) // sk je na tlu, a na krovu ostaje 80%
export const cmSnega = (sk) => Math.round(kgNaKrovu(sk) / 2 / 5) * 5 // slegnut sneg oko 200 kg/m³

/** Udeo snega uz najjači vetar, ψ0 (EN 1990, tabela A1.1): 0,5, a iznad 1000 m 0,7. Kod ručnog izbora visina nije poznata, pa od 4 kN/m² važi stroži. */
export const psiSnega = ({ rucno, sk, visinaM }) => ((rucno ? sk >= 4 : visinaM > 1000) ? 0.7 : 0.5)
/** Koliko puta jači sneg i vetar od propisanih hala mora da izdrži (EN 1990, γQ) */
export const TRAZENI_FAKTOR = 1.5

// Okolina hale: kategorije terena II i III (EN 1991-1-4, tabela 4.1)
export const TERENI = {
  otvoreno: { naziv: 'Otvoreno polje', z0: 0.05, zmin: 2 },
  naselje: { naziv: 'Naselje ili šuma', z0: 0.3, zmin: 5 },
}

// Udarni pritisak vetra qp(z) (EN 1991-1-4, 4.3–4.5)
export function udarniPritisak(vb, visina, teren = 'otvoreno') {
  const { z0, zmin } = TERENI[teren]
  const ln = Math.log(Math.max(zmin, visina) / z0)
  const vm = 0.19 * (z0 / 0.05) ** 0.07 * ln * vb
  return ((1 + 7 / ln) * 0.5 * 1.25 * vm * vm) / 1000
}
/** Brzina udara vetra u km/h koja pravi dati pritisak (kN/m²) */
export const udarKmh = (q) => 3.6 * Math.sqrt((2 * q * 1000) / 1.25)

const interpol = (t, a, b) => a + t * (b - a)

/**
 * Koeficijenti spoljnog pritiska krova zatvorene hale (cpe,10), interpolovano između 5° i 15°.
 * Smer: 'z+' vetar duva ka +z (na jednoj vodi od niže strane), 'z-' suprotno, 'x+' i 'x-' duž hale.
 * Vraća [sisanje, pritisak] u tački (x od ose 1, z od sredine).
 */
export function cpeKrova({ smer, x, z, length, a, h, padKrova, ugaoStep }) {
  const t = (ugaoStep - 5) / 10
  const width = 2 * a
  if (smer[0] === 'x') {
    const e = Math.min(width, 2 * h)
    const d = smer === 'x+' ? x : length - x
    const odStrehe = Math.min(z + a, a - z)
    let c
    if (padKrova === 2) {
      c = d < e / 10 ? (odStrehe < e / 4 ? interpol(t, -1.6, -1.3) : -1.3) : d < e / 2 ? interpol(t, -0.7, -0.6) : interpol(t, -0.6, -0.5)
    } else {
      const visa = z > 0
      c = d < e / 10
        ? (odStrehe < e / 4 ? (visa ? interpol(t, -2.1, -2.4) : interpol(t, -2.1, -1.6)) : interpol(t, -1.8, -1.9))
        : d < e / 2 ? interpol(t, -0.6, -0.8) : interpol(t, -0.5, -0.7)
    }
    return [c, c]
  }
  const e = Math.min(length, 2 * h)
  const d = smer === 'z+' ? z + a : a - z // od navetrene strehe
  const ugao = Math.min(x, length - x) < e / 4
  if (padKrova === 1) {
    if (smer === 'z+') {
      const s = d < e / 10 ? (ugao ? interpol(t, -1.7, -0.9) : interpol(t, -1.2, -0.8)) : interpol(t, -0.6, -0.3)
      return [s, interpol(t, 0, 0.2)]
    }
    const s = d < e / 10 ? (ugao ? interpol(t, -2.3, -2.5) : -1.3) : interpol(t, -0.8, -0.9)
    return [s, s]
  }
  if (d < a) {
    const s = d < e / 10 ? (ugao ? interpol(t, -1.7, -0.9) : interpol(t, -1.2, -0.8)) : interpol(t, -0.6, -0.3)
    return [s, interpol(t, 0, 0.2)]
  }
  return d - a < e / 10 ? [interpol(t, -0.6, -1.0), interpol(t, 0.2, 0)] : [interpol(t, -0.6, -0.4), 0]
}

// Zidovi: navetreni D, zavetreni E, i bočni A/B/C prema udaljenosti od navetrene ivice (tabela 7.1)
export function cpeZida(vrsta, { h, d, b, odIvice = 0 }) {
  const r = Math.min(1, Math.max(0.25, h / d))
  const t = (r - 0.25) / 0.75
  if (vrsta === 'D') return interpol(t, 0.7, 0.8)
  if (vrsta === 'E') return interpol(t, -0.3, -0.5)
  const e = Math.min(b, 2 * h)
  return odIvice < e / 5 ? -1.2 : odIvice < e ? -0.8 : -0.5
}

/**
 * Otvorena hala (nadstrešnica), ukupni koeficijenti sile cf po tabelama 7.6 i 7.7.
 * fi = 0: ispod je prazno; fi = 1: ispod je potpuno zagrađeno (npr. puno robe do krova).
 */
export function cfNadstresnice(padKrova, ugaoStep, fi) {
  if (padKrova === 2) { // 5° i 10°
    const t = (ugaoStep - 5) / 5
    return { max: interpol(t, 0.3, 0.4), min: interpol(fi, interpol(t, -0.6, -0.7), -1.3) }
  }
  const t = (ugaoStep - 5) / 5
  return { max: interpol(t, 0.4, 0.5), min: interpol(fi, interpol(t, -0.7, -0.9), -1.4) }
}
