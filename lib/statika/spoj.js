/*
 * Vijčana veza vrha stuba i bindera: ploča na stubu i ploča na binderu, po 2 vijka M16 8.8 sa svake strane bindera.
 * Metod komponenti po EN 1993-1-8 (T-element 6.2.4, krutosti 6.3.2). Ploča je 150 mm duž bindera, a šira mera ide duž hale.
 */
const E = 210e6 // kN/m²
const FY = 235e3
export const VIJAK = { naziv: 'M16 8.8', As: 157e-6, FtRd: (0.9 * 800e3 * 157e-6) / 1.25 }
export const PLOCA_DUZ_BINDERA = 0.15
const SIRINA_PLOCE = { 100: 0.18, 120: 0.22, 150: 0.25 }
// Rupe su "oko 20 mm od ćoškova": računa se najgore što to može da znači za osu rupe
const ODSTOJANJE_RUPE = [0.02, 0.025, 0.03]
const VAR = 0.8 * 0.003 * Math.SQRT2

/** Zategnut red od dva vijka: ploča zavarena za zid cevi na rastojanju m od vijka, e do ivice i kraj do čela ploče. Vraća silu i krutost ploče. */
function red({ m, e, kraj, t }) {
  const leff = Math.min(2 * Math.PI * m, Math.PI * m + 2 * kraj, 4 * m + 1.25 * e, 2 * m + 0.625 * e + kraj)
  const Mpl = 0.25 * leff * t * t * FY
  const n = Math.min(e, 1.25 * m)
  const vijci = 2 * VIJAK.FtRd
  return { F: Math.min((4 * Mpl) / m, (2 * Mpl + n * vijci) / (m + n), vijci), k: (0.9 * leff * t ** 3) / m ** 3 }
}

/**
 * stub: širina stuba (m), pojas: širina donjeg pojasa (m), t: debljina obe ploče (m).
 * Vraća MRd (kNm) i Sj (kNm/rad) za slabiji smer, zatezanje spoljnih vijaka, i krak pritiska od ose stuba; null ako nema mera ploče.
 */
export function vezaStuba({ stub, pojas, t }) {
  const sirina = SIRINA_PLOCE[Math.round(stub * 1000)]
  if (!sirina) return null
  return ODSTOJANJE_RUPE.map((e) => {
    const x = sirina / 2 - e
    const binder = red({ m: x - pojas / 2 - VAR, e, kraj: e, t })
    const naStubu = red({ m: Math.max(0.01, x - stub / 2 - VAR), e, kraj: e, t })
    const z = Math.min(stub, PLOCA_DUZ_BINDERA) - e // pritisak ide preko unutrašnjeg zida stuba
    const vijci = (1.6 * VIJAK.As) / (2 * t + 0.0175)
    const Sj = (E * z * z) / (1 / binder.k + 1 / naStubu.k + 1 / vijci)
    return { MRd: Math.min(binder.F, naStubu.F) * z, Sj: Sj / 2, krak: stub / 2 } // η = 2, tabela 5.2
  }).reduce((b, x) => ({ MRd: Math.min(b.MRd, x.MRd), Sj: Math.min(b.Sj, x.Sj), krak: x.krak }))
}
