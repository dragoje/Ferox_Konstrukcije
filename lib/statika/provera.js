import { E, kriticniMnozilac } from './mke.js'
import { TRAZENI_FAKTOR } from './opterecenja.js'

/*
 * Provera nosivosti po EN 1993-1-1 (S235, γM0 = γM1 = 1,0) i kombinacije po EN 1990 (6.10).
 * Iskorišćenost 1,0 = 100 %: tačno na granici propisa.
 */
export const FY = 235e3 // kN/m²
const EPS = 1 // √(235/fy)

// Redukcija nosivosti usled izvijanja, kriva c (hladno oblikovani šuplji profili), α = 0,49
export function redukcijaIzvijanja(lambda) {
  if (lambda <= 0.2) return 1
  const f = 0.5 * (1 + 0.49 * (lambda - 0.2) + lambda * lambda)
  return Math.min(1, 1 / (f + Math.sqrt(f * f - lambda * lambda)))
}

/**
 * Štap sa normalnom silom N (+ zatezanje) i momentima M1 (u ravni visine) i M2 (bočno).
 * Presek: 6.2.9.1(5) i (6) za šuplje profile, savijanje oko dve ose sa eksponentom 1,66 (na strani sigurnosti: propis ga sa
 * normalnom silom povećava). Koren zadržava srazmeru sa opterećenjem. Stabilnost: 6.3.3, metod 2 (dodatak B), Cm vidi cm().
 */
export function iskoriscenost(p, N, M1, M2, L1, L2, Ncr2 = null, Cm1 = 0.9, Cm2 = 0.9) {
  const plast = p.klasa <= 2
  const NRd = p.A * FY
  const M1Rd = (plast ? p.Wpl1 : p.Wel1) * FY
  const M2Rd = (plast ? p.Wpl2 : p.Wel2) * FY
  const n = Math.abs(N) / NRd
  const m1 = Math.abs(M1) / M1Rd
  const m2 = Math.abs(M2) / M2Rd
  const a1 = plast ? Math.min(0.5, (p.A - 2 * p.B * p.t) / p.A) : 0
  const a2 = plast ? Math.min(0.5, (p.A - 2 * p.H * p.t) / p.A) : 0
  const zbir = (x, y) => (plast ? (x ** 1.66 + y ** 1.66) ** (1 / 1.66) : x + y)
  let u = Math.max(n + zbir((1 - 0.5 * a1) * m1, (1 - 0.5 * a2) * m2), zbir(m1, m2))
  if (N < 0) {
    const lam1 = L1 * Math.sqrt((p.A * FY) / (Math.PI ** 2 * E * p.I1))
    const lam2 = Ncr2 ? Math.sqrt((p.A * FY) / Ncr2) : L2 * Math.sqrt((p.A * FY) / (Math.PI ** 2 * E * p.I2))
    const c1 = redukcijaIzvijanja(lam1)
    const c2 = redukcijaIzvijanja(lam2)
    const n1 = n / c1
    const n2 = n / c2
    const k1 = Cm1 * (1 + Math.min(Math.max(lam1 - 0.2, 0), 0.8) * n1)
    const k2 = Cm2 * (1 + Math.min(Math.max(lam2 - 0.2, 0), 0.8) * n2)
    u = Math.max(u, n1 + k1 * m1 + 0.6 * k2 * m2, n2 + 0.6 * k1 * m1 + k2 * m2)
  }
  return u
}

/**
 * Koeficijent oblika momenta po tabeli B.3: 0,6 + 0,4ψ ≥ 0,4, za štap opterećen samo na krajevima koji se ne pomera bočno.
 * Mi i Mj su krajnje sile štapa, pa isti znak znači da se štap savija u obliku slova S.
 */
export function cm(Mi, Mj) {
  const [a, b] = [Math.abs(Mi), Math.abs(Mj)]
  if (Math.max(a, b) < 1e-9) return 0.9
  const psi = (Mi * Mj > 0 ? -1 : 1) * (Math.min(a, b) / Math.max(a, b))
  return Math.max(0.4, 0.6 + 0.4 * psi)
}

/**
 * Zavaren spoj ispune i pojasa, K i N čvor sa razmakom (EN 1993-1-8, tabela 7.12, popuštanje zida pojasa): najveća sila u ispuni.
 * nPojasa: iskorišćenost pojasa pritiskom na tom mestu (0 za zategnut), sinus: ugao između ispune i pojasa.
 */
export function nosivostCvora(pojas, ispuna, sinus, nPojasa = 0) {
  const beta = (ispuna.B + ispuna.H) / (2 * pojas.B)
  const kn = nPojasa > 0 ? Math.min(1, 1.3 - (0.4 * nPojasa) / beta) : 1
  return (8.9 * kn * FY * pojas.t ** 2 * Math.sqrt(pojas.B / (2 * pojas.t)) * beta) / sinus
}

/** Kombinacije za granično stanje nosivosti; koef je Map(indeks slučaja → koeficijent), snegKoef se posebno skalira za granični sneg. psiS: ψ0 za sneg */
export function napraviKombinacije(slucajevi, psiS = 0.5) {
  const ind = (v) => slucajevi.map((s, i) => (s.vrsta === v ? i : -1)).filter((i) => i >= 0)
  const [G] = ind('G')
  const S = ind('S')
  const W = ind('W')
  const imp = { Gx: ind('IGx')[0], Gz: ind('IGz')[0], Sx: ind('ISx')[0], Sz: ind('ISz')[0] }
  const kombinacije = []
  const dodaj = (naziv, vrsta, g, s, w, smerovi) => {
    for (const [osa, znak] of smerovi) {
      const k = [[G, g]]
      const sn = []
      if (s) { sn.push([s[0], s[1]]); if (osa) sn.push([imp[`S${osa}`], znak * s[1]]) }
      if (w) k.push([w[0], w[1]])
      if (osa) k.push([imp[`G${osa}`], znak * g])
      kombinacije.push({ naziv, vrsta, k, sn, w: w ? w[0] : null, s: s ? s[0] : null })
    }
  }
  const SVI = [['x', 1], ['x', -1], ['z', 1], ['z', -1]]
  dodaj('Sopstvena težina', 'G', 1.35, null, null, SVI)
  for (const s of S) dodaj(slucajevi[s].naziv, 'S', 1.35, [s, 1.5], null, SVI)
  for (const w of W) {
    const { smer, naziv } = slucajevi[w]
    const uz = [[smer[0], smer[1] === '+' ? 1 : -1]]
    dodaj(naziv, 'W', 1.35, null, [w, 1.5], uz)
    dodaj(`${naziv}, odizanje`, 'W', 1.0, null, [w, 1.5], [[null, 0]])
    for (const s of S) {
      dodaj(`${slucajevi[s].naziv} + vetar`, 'SW', 1.35, [s, 1.5], [w, 0.9], uz)
      dodaj(`Vetar + ${slucajevi[s].naziv.toLowerCase()}`, 'SW', 1.35, [s, 1.5 * psiS], [w, 1.5], uz)
    }
  }
  return kombinacije
}

export const GRUPE = {
  gornji: 'Gornji pojas bindera',
  donji: 'Donji pojas bindera',
  ispuna: 'Ispuna bindera',
  streha: 'Binderić strehe',
  stub: 'Stubovi',
  spoj: 'Spoj stuba i bindera',
  kalkanski: 'Kalkanski stubovi',
  stubStrehe: 'Stubovi strehe',
  resetka: 'Rešetkasti nosači',
  roznjaca: 'Rožnjače',
  zatega: 'Zatege',
  kosnik: 'Kosnici',
}

/**
 * Kritični množilac bočnog izvijanja jednog ili dva uporedna pojasa: [K − α·Kg]·φ = 0, nepoznate w i θ po čvoru.
 * pojas: { N (pritisak +, po elementu), EI, opruga (ka podlozi, po čvoru), drzi (bočno pridržan čvor) }; veza: opruga između pojaseva po čvoru.
 * Inverzna iteracija; pomeraj spektra nije potreban jer se traži najmanja pozitivna vrednost kad je Kg pretežno pritisak.
 */
export function bocnoIzvijanje(x, pojasevi, veza = null) {
  const n = x.length
  const P = pojasevi.length
  const d = 2 * n * P
  const K = Array.from({ length: d }, () => new Float64Array(d))
  const Kg = Array.from({ length: d }, () => new Float64Array(d))
  pojasevi.forEach(({ N, EI, opruga, drzi }, p) => {
    const o = 2 * n * p
    for (let k = 0; k < n - 1; k++) {
      const L = x[k + 1] - x[k]
      const ke = [[12, 6 * L, -12, 6 * L], [6 * L, 4 * L * L, -6 * L, 2 * L * L], [-12, -6 * L, 12, -6 * L], [6 * L, 2 * L * L, -6 * L, 4 * L * L]]
      const kg = [[36, 3 * L, -36, 3 * L], [3 * L, 4 * L * L, -3 * L, -L * L], [-36, -3 * L, 36, -3 * L], [3 * L, -L * L, -3 * L, 4 * L * L]]
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
        K[o + 2 * k + a][o + 2 * k + b] += (ke[a][b] * EI) / L ** 3
        Kg[o + 2 * k + a][o + 2 * k + b] += (kg[a][b] * N[k]) / (30 * L)
      }
    }
    for (let k = 0; k < n; k++) K[o + 2 * k][o + 2 * k] += (opruga?.[k] || 0) + (drzi[k] ? 1e7 : 0)
  })
  if (veza) for (let k = 0; k < n; k++) {
    const [a, b] = [2 * k, 2 * n + 2 * k]
    K[a][a] += veza[k]; K[b][b] += veza[k]; K[a][b] -= veza[k]; K[b][a] -= veza[k]
  }
  // Najveće μ = 1/α iz K⁻¹·Kg; pomeraj +c·I drži iteraciju na pozitivnoj strani i kad je drugi pojas zategnut
  const mnozi = (M, v) => M.map((red) => { let z = 0; for (let i = 0; i < d; i++) z += red[i] * v[i]; return z })
  const resi = razlozi(K)
  const korak = (v) => resi(mnozi(Kg, v))
  const mera = (v, w) => { const Kv = mnozi(K, v); let g = 0; let h = 0; for (let i = 0; i < d; i++) { g += Kv[i] * w[i]; h += Kv[i] * v[i] } return g / h }
  const iteriraj = (c) => {
    let v = Array.from({ length: d }, (_, i) => (i % 2 ? 0 : Math.sin(1 + i * 0.7)))
    let mi = 0
    for (let it = 0; it < 200; it++) {
      const w = korak(v).map((q, i) => q + c * v[i])
      const novo = mera(v, w) - c
      const norma = Math.max(...w.map(Math.abs))
      if (!(norma > 0)) return 0
      v = w.map((q) => q / norma)
      if (it > 5 && Math.abs(novo - mi) < 1e-6 * Math.abs(novo)) return novo
      mi = novo
    }
    return mi
  }
  let mi = iteriraj(0)
  if (mi < 0) mi = iteriraj(-mi)
  return mi > 0 ? 1 / mi : Infinity
}

/** Rešetkasti nosač: gornji pojas drže binderi, donji samo stubovi, a pojaseve međusobno povezuje ispuna (sa pola krutosti) */
function ncrResetki(model, resenje) {
  const { slucajevi } = model
  return model.resetke.map((t) => {
    const h = t.yGore - t.yDole
    const k = (0.5 * 3 * E * t.ispuna.I2) / h ** 3
    const x = t.gx
    const kraj = (v) => Math.abs(v - x[0]) < 1e-6 || Math.abs(v - x[x.length - 1]) < 1e-6
    const uz = (niz, v) => niz.some((b) => Math.abs(b - v) < 0.035)
    const veza = x.map((v) => (uz(t.cvorni, v) ? k : 0))
    let ncr = Infinity
    // Merodavni su sneg i dva slučaja vetra koji najviše pritiskaju pojaseve
    const pritisak = (s) => Math.max(...[...t.gornjiE, ...t.donjiE].map((e) => { const f = resenje.sile[s][e]; return -(f[6] - f[0]) / 2 }))
    const indeksi = slucajevi.map((_, s) => s)
    const vetar = indeksi.filter((s) => slucajevi[s].vrsta === 'W').sort((a, b) => pritisak(b) - pritisak(a)).slice(0, 2)
    for (const s of [...indeksi.filter((q) => slucajevi[q].vrsta === 'S'), ...vetar]) {
      const sila = (e) => { const f = resenje.sile[s][e]; return -(f[6] - f[0]) / 2 }
      const Ng = t.gornjiE.map(sila)
      const Nd = x.slice(1).map((v, m) => {
        const sredina = (v + x[m]) / 2
        return sila(t.donjiE[Math.min(t.donjiE.length - 1, Math.max(0, t.cvorni.findIndex((c) => c > sredina) - 1))])
      })
      const Nmax = Math.max(...Ng, ...Nd)
      if (Nmax < 1) continue
      const EI = E * t.pojas.I2
      const alfa = bocnoIzvijanje(x, [
        { N: Ng, EI, drzi: x.map((v) => kraj(v) || uz(t.binderi, v)) },
        { N: Nd, EI, drzi: x.map(kraj) },
      ], veza)
      ncr = Math.min(ncr, alfa * Nmax)
    }
    return ncr
  })
}

/**
 * Bočno izvijanje donjeg pojasa kad je pritisnut (odizanje vetrom). Pojas bočno drže stubovi i vertikale, koje su gore
 * uklještene u gornji pojas ukrućen rožnjačama: opruga k = 3EI/h³ po vertikali, uzeta sa pola zbog popustljivosti veza.
 * Kritična sila je najmanja sopstvena vrednost grede na oprugama za stvarnu raspodelu sile N(z) iz datog slučaja.
 */
function ncrDonjegPojasa(model, resenje) {
  const { stapovi, cvorovi, slucajevi, presekPojasa: p } = model
  const okvir = Math.min(1, model.X.length - 1)
  const pojas = stapovi.map((s, e) => ({ s, e })).filter(({ s }) => s.okvir === okvir && s.grupa === 'donji')
  const z = [cvorovi[pojas[0].s.i].z, ...pojas.map(({ s }) => cvorovi[s.j].z)]
  const n = z.length
  const opruga = z.map((zi) => {
    const v = stapovi.find((s) => s.okvir === okvir && (s.grupa === 'ispuna' || s.grupa === 'gornji')
      && Math.abs(cvorovi[s.i].z - zi) < 1e-6 && Math.abs(cvorovi[s.j].z - zi) < 1e-6)
    return v ? (0.5 * 3 * E * v.presek.I2) / Math.abs(cvorovi[v.j].y - cvorovi[v.i].y) ** 3 : 0
  })
  if (model.mere.paralelna) {
    // Cik-cak ispuna: svaki kosi štap je konzola iz gornjeg pojasa
    z.forEach((zi, k) => {
      for (const s of stapovi) {
        if (s.okvir !== okvir || s.grupa !== 'ispuna' || Math.abs(cvorovi[s.i].z - zi) > 1e-6) continue
        const L = Math.hypot(cvorovi[s.j].y - cvorovi[s.i].y, cvorovi[s.j].z - cvorovi[s.i].z)
        opruga[k] += (0.5 * 3 * E * s.presek.I2) / L ** 3
      }
    })
  }
  const drzi = z.map((zi) => model.strane.some((st) => Math.abs(st.z - zi) < 1e-6))
  let najNcr = Infinity
  slucajevi.forEach((sl, s) => {
    // Preko uvučenog stuba binder je konzola, pa donji pojas pritiska i sneg
    if (sl.vrsta !== 'W' && !(sl.vrsta === 'S' && model.cfg.streha?.tip === 'uvuceni')) return
    const N = pojas.map(({ e }) => { const f = resenje.sile[s][e]; return Math.max(0, -(f[6] - f[0]) / 2) })
    const Nmax = Math.max(...N)
    if (Nmax < 1) return
    const alfa = bocnoIzvijanje(z, [{ N, EI: E * p.I2, opruga, drzi }])
    if (!(alfa > 0)) return
    najNcr = Math.min(najNcr, alfa * Nmax)
  })
  return Number.isFinite(najNcr) ? najNcr : (Math.PI ** 2 * E * p.I2) / model.sirinaZidova ** 2
}

/** Isto za donji pojas binderića strehe, koji je pod snegom pritisnut: drže ga ploča na stubu, spoj na vrhu i vertikale. Vraća silu po strani. */
function ncrBinderica(model, resenje) {
  const { stapovi, cvorovi, slucajevi } = model
  const okvir = Math.min(1, model.X.length - 1)
  const rez = {}
  for (const { id } of model.binderici) {
    const pojas = stapovi.map((s, e) => ({ s, e })).filter(({ s }) => s.okvir === okvir && s.strana === id && s.pojasStrehe === 'donji')
    const osovine = [pojas[0].s.i, ...pojas.map(({ s }) => s.j)]
    const x = osovine.map((c) => Math.abs(cvorovi[c].z - cvorovi[osovine[0]].z))
    const opruga = osovine.map((c) => {
      const v = stapovi.find((s) => s.okvir === okvir && s.ispunaStrehe && s.i === c && Math.abs(cvorovi[s.i].z - cvorovi[s.j].z) < 1e-6)
      return v ? (0.5 * 3 * E * v.presek.I2) / Math.abs(cvorovi[v.j].y - cvorovi[v.i].y) ** 3 : 0
    })
    const { presek } = pojas[0].s
    rez[id] = (Math.PI ** 2 * E * presek.I2) / x[x.length - 1] ** 2
    let naj = Infinity
    slucajevi.forEach((sl, s) => {
      if (sl.vrsta !== 'W' && sl.vrsta !== 'S') return
      const N = pojas.map(({ e }) => { const f = resenje.sile[s][e]; return Math.max(0, -(f[6] - f[0]) / 2) })
      const Nmax = Math.max(...N)
      if (Nmax < 1) return
      const alfa = bocnoIzvijanje(x, [{ N, EI: E * presek.I2, opruga, drzi: x.map((_, k) => k === 0 || k === x.length - 1) }])
      if (alfa > 0) naj = Math.min(naj, alfa * Nmax)
    })
    if (Number.isFinite(naj)) rez[id] = naj
  }
  return rez
}

// Cholesky trakaste simetrične matrice; vraća funkciju koja rešava K·x = b
function razlozi(K) {
  const n = K.length
  const prvi = K.map((red) => { let i = 0; while (i < n && red[i] === 0) i++; return i })
  const L = K.map((red) => Float64Array.from(red))
  for (let i = 0; i < n; i++) for (let j = prvi[i]; j <= i; j++) {
    let z = L[i][j]
    for (let k = Math.max(prvi[i], prvi[j]); k < j; k++) z -= L[i][k] * L[j][k]
    L[i][j] = i === j ? Math.sqrt(z) : z / L[j][j]
  }
  return (b) => {
    const x = Float64Array.from(b)
    for (let i = 0; i < n; i++) {
      for (let k = prvi[i]; k < i; k++) x[i] -= L[i][k] * x[k]
      x[i] /= L[i][i]
    }
    for (let i = n - 1; i >= 0; i--) {
      x[i] /= L[i][i]
      for (let k = prvi[i]; k < i; k++) x[k] -= L[i][k] * x[i]
    }
    return Array.from(x)
  }
}

/**
 * Prevrtanje bindera duž hale. Rožnjača drži gornji pojas samo ako i nju nešto drži: zatege u krovu, ili zavaren spoj sa binderom.
 * Lim i panel se ne računaju.
 * Vraća μ = 1/α za 1,35 G + 1,5 S i ukupnu uspravnu silu po slučaju; za ostale kombinacije μ raste sa težinom na krovu.
 * Uticaj drugog reda je onda dodatak c·μ/(1 − μ) oblika prevrtanja, gde je c udeo opterećenja u tom obliku.
 */
function prevrtanjeBindera(model, resenje) {
  const { slucajevi, stapovi, stubovi } = model
  const tezina = slucajevi.map((sl) => sl.cvorne.reduce((z, [, f]) => z - f[1], 0) + sl.linijske.reduce((z, [e, q]) => z - q[1] * resenje.duzine[e], 0))
  const [iG, iS] = ['G', 'S'].map((v) => slucajevi.findIndex((q) => q.vrsta === v))
  const N = stapovi.map((st, e) => {
    if (st.grupa === 'zatega' || st.grupa === 'veza' || st.grupa === 'spoj') return 0
    const sila = (s) => (resenje.sile[s][e][6] - resenje.sile[s][e][0]) / 2
    return 1.35 * sila(iG) + 1.5 * sila(iS)
  })
  // Pomeranje popreko hale je pridržano, jer njega pokriva dužina izvijanja stubova
  const opruge = stubovi.map((st) => [st.cvorovi[st.cvorovi.length - 1], 2, 1e5])
  const { alfa, oblik, sile } = kriticniMnozilac(model, N, { opruge })
  // Koliko svaki slučaj opterećenja gura baš u taj oblik
  const udeo = slucajevi.map((_, s) => (oblik ? resenje.opterecenja[s].reduce((z, f, i) => z + f * oblik[i], 0) : 0))
  return { alfa, mi: 1 / alfa, tezina, osnovna: 1.35 * tezina[iG] + 1.5 * tezina[iS], udeo, sile }
}
const BINDER = new Set(['gornji', 'donji', 'ispuna'])

/**
 * Pripremi proveru: funkcija proveri(faktorSnega) vraća iskorišćenost po štapu za svaku vrstu kombinacija.
 */
export function pripremiProveru(model, resenje) {
  const { stapovi, slucajevi, mesta, presekRoznjace, mere, razmak } = model
  const kombinacije = napraviKombinacije(slucajevi, model.cfg.psiS)
  const ncrDonji = ncrDonjegPojasa(model, resenje)
  const ncrRes = ncrResetki(model, resenje)
  const ncrStrehe = ncrBinderica(model, resenje)
  const prevrtanje = prevrtanjeBindera(model, resenje)
  const S = slucajevi.length
  // Kompaktno: [N, M1i, M2i, M1j, M2j] po štapu i slučaju
  const sile = stapovi.map((_, e) => {
    const f = new Float64Array(5 * S)
    for (let s = 0; s < S; s++) {
      const q = resenje.sile[s][e]
      f[5 * s] = (q[6] - q[0]) / 2
      f[5 * s + 1] = q[5]
      f[5 * s + 2] = q[4]
      f[5 * s + 3] = q[11]
      f[5 * s + 4] = q[10]
    }
    return f
  })
  // Za svaku ispunu: pojas i susedni štapovi pojasa na oba kraja
  const cvorIspune = new Map()
  const naCvoru = new Map()
  stapovi.forEach((st, e) => {
    if ((st.grupa !== 'gornji' && st.grupa !== 'donji' && !st.pojasStrehe) || Math.abs(resenje.ose[e][0][2]) < 0.5) return
    for (const c of [st.i, st.j]) naCvoru.set(c, [...(naCvoru.get(c) || []), e])
  })
  stapovi.forEach((st, e) => {
    if (st.grupa !== 'ispuna' && !st.ispunaStrehe) return
    cvorIspune.set(e, [st.i, st.j].filter((c) => naCvoru.has(c)).map((c) => {
      const pojas = naCvoru.get(c)
      const [a, b] = [resenje.ose[e][0], resenje.ose[pojas[0]][0]]
      const kos = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2])
      return { presek: stapovi[pojas[0]].presek, sinus: Math.sqrt(1 - kos * kos), pojas: pojas.map((q) => ({ e: q, kraj: stapovi[q].i === c ? 1 : 3 })) }
    }))
  })
  const uzajamno = new Map()
  for (const [a, b] of model.krstovi) { uzajamno.set(a, b); uzajamno.set(b, a) }
  const kos = { c: Math.cos(mere.ugao), s: Math.sin(mere.ugao) }

  // Dodatak drugog reda u datoj kombinaciji: koliko puta se dodaju sile oblika prevrtanja
  let zadnji = {}
  const dodatakPrevrtanja = (komb, fs, fw) => {
    if (zadnji.komb === komb && zadnji.fs === fs && zadnji.fw === fw) return zadnji.d
    let V = 0
    let c = 0
    const saberi = (s, k) => { V += k * prevrtanje.tezina[s]; c += k * prevrtanje.udeo[s] }
    for (const [s, k] of komb.k) saberi(s, s === komb.w ? k * fw : k)
    for (const [s, k] of komb.sn) saberi(s, k * fs)
    const mi = Math.min(0.98, (prevrtanje.mi * Math.max(0, V)) / prevrtanje.osnovna)
    zadnji = { komb, fs, fw, d: (c * mi) / (1 - mi) }
    return zadnji.d
  }

  // Najveći pritisak na ivici pojasa uz čvor, kao deo granice popuštanja
  const pritisakPojasa = (p, komb, fs, fw) => Math.max(...p.pojas.map(({ e, kraj }) => {
    const f = sile[e]
    let N = 0
    let M = 0
    for (const [s, k] of komb.k) { const q = s === komb.w ? k * fw : k; N += q * f[5 * s]; M += q * f[5 * s + kraj] }
    for (const [s, k] of komb.sn) { N += k * fs * f[5 * s]; M += k * fs * f[5 * s + kraj] }
    return -N / (p.presek.A * FY) + Math.abs(M) / (p.presek.Wel1 * FY)
  }), 0)

  const proveriJedan = (e, komb, fs, fw = 1) => {
    const st = stapovi[e]
    if (st.grupa === 'veza') return 0
    const f = sile[e]
    let N = 0, a1 = 0, a2 = 0, b1 = 0, b2 = 0
    const saberi = (s, k) => {
      const o = 5 * s
      N += k * f[o]; a1 += k * f[o + 1]; a2 += k * f[o + 2]; b1 += k * f[o + 3]; b2 += k * f[o + 4]
    }
    const kv = (s, k) => (s === komb.w ? k * fw : k)
    for (const [s, k] of komb.k) saberi(s, kv(s, k))
    for (const [s, k] of komb.sn) saberi(s, k * fs)
    if (prevrtanje.sile && BINDER.has(st.grupa)) {
      const d = dodatakPrevrtanja(komb, fs, fw)
      const q = prevrtanje.sile[e]
      N += (d * (q[6] - q[0])) / 2; a1 += d * q[5]; a2 += d * q[4]; b1 += d * q[11]; b2 += d * q[10]
    }
    // Odizanje rasterećuje pritisnutu stranu ploče, pa se dodaje momentu; pritisak pomaže, ali se ne računa
    if (st.grupa === 'spoj') return (Math.max(Math.abs(a1), Math.abs(b1)) + Math.max(0, N) * st.veza.krak) / st.veza.MRd
    if (st.grupa === 'zatega') {
      // sila u zategnutoj dijagonali = zbir apsolutnih vrednosti dve polovine
      const g = sile[uzajamno.get(e)]
      let M = 0
      for (const [s, k] of komb.k) M += kv(s, k) * g[5 * s]
      for (const [s, k] of komb.sn) M += k * fs * g[5 * s]
      return N > 0 ? (N + Math.max(0, -M)) / st.presek.NRd : 0
    }
    if (st.grupa === 'roznjaca') {
      const m = st.mesto
      let v = 0 // vertikalno
      let u = 0 // upravno na krov
      const dodaj = (s, k) => {
        const sl = slucajevi[s]
        if (!(sl.vrsta === 'G' || sl.vrsta === 'S' || sl.vrsta === 'W')) return
        const q = sl.poRoznjaci[m][st.okvir] * k
        if (sl.upravno) u += q
        else v += q
      }
      for (const [s, k] of komb.k) dodaj(s, kv(s, k))
      for (const [s, k] of komb.sn) dodaj(s, k * fs)
      const L2 = (razmak * razmak) / 8
      return iskoriscenost(presekRoznjace, Math.min(0, N), (v * kos.c + u) * L2, v * kos.s * L2, razmak, razmak, null, 0.95, 0.95)
    }
    const Ncr2 = st.grupa === 'donji' ? ncrDonji : st.pojasStrehe === 'donji' ? ncrStrehe[st.strana] : st.pojasResetke != null ? ncrRes[st.pojasResetke] : null
    const L2 = st.L2 ?? 0
    // Štapovi bindera su između čvorova; stubovi, rešetkasti nosači i prepusti ostaju na 0,9
    const izmedjuCvorova = (L) => (st.grupa === 'gornji' || st.grupa === 'donji' || st.grupa === 'ispuna' || st.grupa === 'streha') && Math.abs(L - resenje.duzine[e]) < 1e-6
    const Cm1 = izmedjuCvorova(st.L1) ? cm(a1, b1) : 0.9
    const Cm2 = !Ncr2 && izmedjuCvorova(L2) ? cm(a2, b2) : 0.9
    let cvor = 0
    if (st.grupa === 'ispuna' || st.ispunaStrehe) for (const p of cvorIspune.get(e)) {
      const uz = (n) => Math.abs(N) / nosivostCvora(p.presek, st.presek, p.sinus, n)
      if (uz(0) > 0.2) cvor = Math.max(cvor, uz(pritisakPojasa(p, komb, fs, fw)))
    }
    return Math.max(cvor,
      iskoriscenost(st.presek, N, a1, a2, st.L1, L2, Ncr2, Cm1, Cm2),
      iskoriscenost(st.presek, N, b1, b2, st.L1, L2, Ncr2, Cm1, Cm2)
    )
  }

  /** filter: niz vrsta kombinacija ('G', 'S', 'W', 'SW') ili funkcija; vraća { u: Float32Array po štapu, komb: Int32Array } */
  const proveri = (filter, fs = 1, fw = 1) => {
    const ulazi = typeof filter === 'function' ? filter : (k) => filter.includes(k.vrsta)
    const u = new Float32Array(stapovi.length)
    const komb = new Int32Array(stapovi.length).fill(-1)
    kombinacije.forEach((k, ki) => {
      if (!ulazi(k)) return
      for (let e = 0; e < stapovi.length; e++) {
        const v = proveriJedan(e, k, fs, fw)
        if (v > u[e]) { u[e] = v; komb[e] = ki }
      }
    })
    return { u, komb }
  }

  /**
   * Sigurnosni faktor: koliko puta sneg i vetar smeju da budu jači od propisanih dok štap ne dođe do svoje nosivosti (uz 1,35 težine).
   * Vraća po štapu 1/faktor, to jest deo snage koji troše propisani sneg i vetar. 1/1,5 je tačno 100 % po propisu.
   * Najmanje 0,1 (faktor 10 i više); 10 znači da štap ne nosi ni samu težinu.
   */
  const udeoSnage = (filter) => {
    const ulazi = typeof filter === 'function' ? filter : (k) => filter.includes(k.vrsta)
    const udeo = new Float32Array(stapovi.length).fill(0.1)
    for (const k of kombinacije) {
      if (!ulazi(k) || (k.s == null && k.w == null)) continue
      for (let e = 0; e < stapovi.length; e++) {
        const drzi = (f) => proveriJedan(e, k, f, f) <= 1
        let gore = 1 / (udeo[e] * TRAZENI_FAKTOR)
        if (drzi(gore)) continue
        if (!drzi(0)) { udeo[e] = 10; continue }
        let dole = 0
        for (let i = 0; i < 13; i++) {
          const f = (dole + gore) / 2
          if (drzi(f)) dole = f
          else gore = f
        }
        udeo[e] = Math.min(10, 1 / (dole * TRAZENI_FAKTOR))
      }
    }
    return udeo
  }
  return { kombinacije, proveri, udeoSnage, proveriJedan, sile, ncrDonji, ncrRes, prevrtanje }
}

/** Najveće sk pri kome nijedan štap ne prelazi 100 % (samo kombinacije sa snegom); null ako ni bez snega ne zadovoljava */
export function granicniSneg(model, provera, vrste = ['G', 'S']) {
  const max = (f) => {
    const { u } = provera.proveri(vrste, f)
    let m = 0
    for (const v of u) if (v > m) m = v
    return m
  }
  if (max(0) > 1) return null
  let [lo, hi] = [0, 1]
  while (max(hi) < 1 && hi * model.sk < 20) { lo = hi; hi *= 2 }
  for (let i = 0; i < 14; i++) {
    const s = (lo + hi) / 2
    if (max(s) <= 1) lo = s
    else hi = s
  }
  return lo * model.sk
}

/** Udeo zadatog pritiska vetra pri kome nijedan štap ne prelazi 100 % (kombinacije sa vetrom bez snega); null ako ni bez vetra ne zadovoljava */
export function granicniVetar(provera) {
  const max = (f) => provera.proveri(['G', 'W'], 1, f).u.reduce((a, b) => Math.max(a, b), 0)
  if (max(0) > 1) return null
  let [lo, hi] = [0, 1]
  while (max(hi) < 1 && hi < 16) { lo = hi; hi *= 2 }
  for (let i = 0; i < 12; i++) {
    const s = (lo + hi) / 2
    if (max(s) <= 1) lo = s
    else hi = s
  }
  return lo
}

/**
 * Dužina izvijanja uklještenog stuba popreko hale. Vrh pridržava opruga c = 1/δ − 3EI/h³, gde je δ pomeranje kad su svi stubovi
 * gurnuti jednakom silom: hala bez ukrućenja daje c = 0 i 2h, a puni krovni spreg sa zategama u kalkanima ide ka 0,7h.
 * Kritična sila je prvo rešenje jednačine tan x = x·(1 − x²/β), β = c·h³/EI.
 */
export function duzinaIzvijanja(h, EI, delta) {
  const beta = 0.5 * Math.max(0, 1 / delta - (3 * EI) / h ** 3) * (h ** 3 / EI) // pola, zbog popustljivosti veza
  if (beta < 1e-3) return 2 * h
  let [lo, hi] = [Math.PI / 2, 4.4934]
  for (let i = 0; i < 40; i++) {
    const x = (lo + hi) / 2
    if (Math.sin(x) - x * (1 - (x * x) / beta) * Math.cos(x) > 0) lo = x
    else hi = x
  }
  return (Math.PI * h) / lo
}

/** Skrati dužinu izvijanja glavnih stubova ako ih ostatak hale pridržava */
export function primeniPridrzanje(model, resenje) {
  const s = model.slucajevi.findIndex((q) => q.vrsta === 'K')
  for (const st of model.stubovi) {
    if (st.grupa !== 'stub') continue
    const vrh = st.cvorovi[st.cvorovi.length - 1]
    const L = duzinaIzvijanja(st.hStuba, E * st.presek.I1, Math.abs(resenje.pomeranja[s][6 * vrh + 2]))
    for (const e of st.elementi) model.stapovi[e].L1 = Math.min(model.stapovi[e].L1, L)
  }
}

/**
 * Uvećanje momenta u stopi zbog nagnutog stuba (drugi red): 1/(1 − N/Ncr) za savijanje popreko i duž hale.
 * N je pritisak u stubu; vraća [za moment oko ose x, za moment oko ose z].
 */
export function uvecanjeMomenta(model, stub, N) {
  if (!(N > 0)) return [1, 1]
  const st = model.stapovi[stub.elementi[0]]
  const za = (I, L) => 1 / (1 - Math.min(0.9, (N * L * L) / (Math.PI ** 2 * E * I)))
  const [jaca, slabija] = [za(st.presek.I1, st.L1), za(st.presek.I2, st.L2)]
  // Glavnom stubu je visina preseka popreko hale, kalkanskom duž hale
  return stub.grupa === 'kalkanski' ? [slabija, jaca] : [jaca, slabija]
}

/**
 * Temelj: najveći moment i sila odizanja u stopi stuba, i približna provera donje ploče (10 mm, 2 ankera M16 na zategnutoj strani)
 * kao ekvivalentni T-stub po EN 1993-1-8 (oblik 1). Čupanje ankera iz betona nije provereno.
 */
export function proveriStope(model, resenje, provera, fs = 1) {
  const rez = model.stubovi.map((st) => {
    const c = st.cvorovi[0]
    const ploca = st.presek.B + 0.1
    const anker = (st.presek.B + ploca) / 4 // od ose stuba
    const m = Math.max(0.01, anker - st.presek.B / 2 - 0.8 * 0.004 * Math.SQRT2)
    const Mpl = 0.25 * Math.min(ploca / 2, 4 * m + 1.25 * 0.025) * 2 * 0.01 ** 2 * FY
    const FtRd = Math.min((2 * Mpl) / m, 2 * 90.4)
    const z = anker + st.presek.B / 2
    let naj = { u: 0, M: 0, N: 0 }
    let maxPritisak = 0
    let maxOdizanje = 0
    let maxH = 0
    for (const k of provera.kombinacije) {
      const R = [0, 0, 0, 0, 0, 0]
      const saberi = (s, f) => { const r = resenje.reakcije[s].get(c); if (r) for (let d = 0; d < 6; d++) R[d] += f * r[d] }
      for (const [s, f] of k.k) saberi(s, f)
      for (const [s, f] of k.sn) saberi(s, f * fs)
      const N = R[1] // + pritisak
      const [ux, uz] = uvecanjeMomenta(model, st, N)
      const M = Math.max(ux * Math.abs(R[3]), uz * Math.abs(R[5]))
      const T = Math.max(0, M / z - (N * st.presek.B) / 2 / z)
      const u = T / FtRd
      if (u > naj.u) naj = { u, M, N, komb: k }
      maxPritisak = Math.max(maxPritisak, N)
      maxOdizanje = Math.max(maxOdizanje, -N)
      maxH = Math.max(maxH, Math.hypot(R[0], R[2]))
    }
    return { ...naj, maxPritisak, maxOdizanje, maxH, stub: st }
  })
  return rez
}
