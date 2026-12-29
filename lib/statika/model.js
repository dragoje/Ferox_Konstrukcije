import {
  prepustKrova, uvlacenjeStubova, getSirinaIzmedjuZidova, getBrojRoznjacaPrepusta, getResetkaGeometrija, getResetkeDelovi, PAD_KROVA_STEPENI, TIPOVI_ZATEGA,
} from '../kalkulacija.js'
import { vezaStuba } from './spoj.js'
import { parseProfileM, getDonjiPojas, getBinderMere, getBinderStubPositions, getIspunaBindera, getIspunaParalelne, getMestaRoznjaca, getBinderici, getVertikalaUzStub, PLOCA_BINDERICA } from '../halaGeometrija.js'
import { presekKutije } from './preseci.js'
import { FY } from './provera.js'
import { udarniPritisak, cpeKrova, cpeZida, cfNadstresnice } from './opterecenja.js'

/*
 * Pravi proračunski model hale iz istih podataka iz kojih se crta 3D prikaz.
 *
 * Pretpostavke:
 *  - stubovi uklješteni u temelj (ploča 10 mm sa ankerima), binder zglobno oslonjen na vrh stuba (šrafljena ploča)
 *  - varovi u binderu kruti; gornji pojas na strehi leži na donjem (veza preko cele visine profila)
 *  - rožnjače su proste grede između dva bindera, sa popustljivom podužnom vezom; zavaren spoj uz to drži binder uspravno
 *  - zatege (šipka ili cev) primaju samo zatezanje: u modelu obe dijagonale sa pola površine, a sila zatege je zbir
 *  - binderić strehe je sa dve ploče zašrafljen na stub (ili na visoko čelo bindera); obe veze prenose silu, a ne moment
 *  - obloga ne ukrućuje konstrukciju
 */
const FUB = 360e3 // kN/m², S235
const NAVOJ_M16 = 157e-6 // m², presek na navoju

/** Zatega: površina, nosivost na zatezanje i mere. Šipka popušta na navoju (EN 1993-1-8: 0,9·fub·As/1,25), cev u punom preseku. */
export function presekZatege(tip = 'fi16') {
  const z = TIPOVI_ZATEGA[tip]
  if (z.tip) {
    const p = presekKutije(z.tip, z.debljina)
    return { A: p.A, NRd: p.A * FY, H: p.H, B: p.B, naziv: `${z.tip}×${parseFloat(z.debljina).toFixed(1)}` }
  }
  return { A: (Math.PI * (z.precnik / 1000) ** 2) / 4, NRd: (0.9 * FUB * NAVOJ_M16) / 1.25, H: 0.03, B: 0.03, naziv: z.naziv }
}
export const TEZINA_KROVA = { panel: 0.12, lim: 0.07 } // kN/m² sa pričvršćenjem i opšivkama
const TEZINA_ZIDA = 0.15 // obloga + letve
const GAMA = 78.5 // kN/m³
const UVECANJE = 1.05 // varovi, ploče, spojna sredstva

// Rožnjača zavarena za binder: krutost spoja u uspravnoj ravni (kNm/rad). Model spoja od ploča daje 64 za pojas 80x60x2.8 i više za
// deblje; uzeta je polovina. Na šrafovima se uzima zglob.
export const SPOJ_ZAVAREN = 30

const VEZA = { A: 0.012, I1: 2e-5, I2: 2e-5, J: 2e-5 }

export function napraviModel(cfg) {
  const {
    length, width, height, padKrova, brojBindera, brojRoznjaca, binderProfili, stub, stubR, stubK, roznjacaTip,
    resetkeStrane = 0, resetkeOse = null, resetkaProfili = null, resetkaVisinaCm = 50, kalkanskihPocetak = 0, kalkanskihKraj = 0,
    streha = null, zatege = null, zategaTip = 'fi16', letve = null, krov = 'panel', sk = 1, vb = 21, teren = 'otvoreno', zagradjenost = 0,
    plocaSpojaMm = null, // debljina ploča na vrhu stuba kad se računa stvarna vijčana veza (vidi spoj.js); null = zglob
    krutaVeza = false, // vrh stuba kruto vezan za donji pojas umesto zglobno
    binderKrajCm = 0, // dve vode: razmak između pojaseva na kraju bindera u cm (stubić); 0 = gornji pojas leži na donjem
    binderVisinaCm = null, // paralelna rešetka na jednu vodu: visina u cm; null = trougaoni binder
    stubV = null, // stub na višoj strani uz paralelnu rešetku
    binderSaStrane = false, // rešetka između stubova: gornji pojas leži na stubu, donji je zakačen za njega sa strane (krut ugao)
    rozNaSrafove = false, // rožnjače zašrafljene umesto zavarene za binder
    kosnici = false, // proba: kosnik 60x60x2.8 od stuba do donjeg pojasa pod 45°
  } = cfg
  const mere = getBinderMere(width, padKrova, binderProfili, binderVisinaCm ? binderVisinaCm / 100 : null, uvlacenjeStubova(streha, 'pozadi'), binderKrajCm / 100)
  const { a, ugao, osa } = mere
  const s = parseProfileM(stub.tip, [100, 100])[0]
  const sR = parseProfileM((stubR || stub).tip, [100, 100])[0]
  const [wIsp] = parseProfileM(binderProfili[1].tip, [40, 40])
  const [purlinH, purlinW] = parseProfileM(roznjacaTip, [60, 40])
  const pojas = presekKutije(binderProfili[0].tip, binderProfili[0].debljina)
  const donjiPojas = presekKutije(getDonjiPojas(binderProfili).tip, getDonjiPojas(binderProfili).debljina)
  const ispuna = presekKutije(binderProfili[1].tip, binderProfili[1].debljina)
  const roznjaca = presekKutije(roznjacaTip, '2.8mm')
  const sV = mere.paralelna && stubV ? parseProfileM(stubV.tip, [100, 100])[0] : s
  const imaResetke = resetkeStrane > 0 && Array.isArray(resetkeOse) && resetkeOse.length > 1
  const strane = [
    { id: 'pozadi', znak: -1, resetke: imaResetke && resetkeStrane >= 2 },
    { id: 'napred', znak: 1, resetke: imaResetke },
  ].map((st) => {
    const visi = mere.paralelna && st.id === 'napred' && stubV && !st.resetke
    const profil = st.resetke ? sR : visi ? sV : s
    const z = st.znak * (a - uvlacenjeStubova(streha, st.id) - profil / 2)
    // Vrh stuba je ispod najniže tačke kosog pojasa nad njim
    const doVrha = binderSaStrane && mere.paralelna ? mere.donjaIvica(z - profil / 2) : mere.donjeDno(z - profil / 2)
    return { ...st, stub: st.resetke ? stubR || stub : visi ? stubV : stub, z, profil, visina: height + doVrha }
  })
  const sirinaZidova = getSirinaIzmedjuZidova(width, streha)
  const zZida = (t) => strane[0].z + (t / sirinaZidova) * (strane[1].z - strane[0].z)
  const n = brojBindera
  const duzOsa = length - s
  const X = Array.from({ length: n }, (_, i) => -duzOsa / 2 + (i * duzOsa) / (n - 1))
  const razmak = duzOsa / (n - 1)
  const pripada = X.map((_, i) => (i === 0 || i === n - 1 ? razmak / 2 + s / 2 : razmak)) // dužina krova koju nosi binder

  const cvorovi = []
  const stapovi = []
  const kljucevi = new Map()
  const cvor = (x, y, z, oslonac = null) => {
    const k = `${Math.round(x * 1e3)}|${Math.round(y * 1e3)}|${Math.round(z * 1e3)}`
    if (!kljucevi.has(k)) { kljucevi.set(k, cvorovi.length); cvorovi.push({ x, y, z }) }
    const i = kljucevi.get(k)
    if (oslonac) cvorovi[i].oslonac = oslonac
    return i
  }
  const stap = (i, j, presek, visina, meta) => {
    const st = { i, j, A: presek.A, I1: presek.I1, I2: presek.I2, J: presek.J, visina, presek, ...meta }
    stapovi.push(st)
    return stapovi.length - 1
  }
  const DUZ_Y = [0, 1, 0]
  // Donji pojas je na stubu zašrafljen čeonom pločom: ne prenosi moment pojasa, samo silu
  const zglobUzStub = (z1, z2) => ({ zglob: { i: [strane.some((q) => Math.abs(q.z - z1) < 1e-6), false], j: [strane.some((q) => Math.abs(q.z - z2) < 1e-6), false] } })
  const DUZ_Z = [0, 0, 1]
  const UKLJESTEN = [true, true, true, true, true, true]

  // --- položaji u ravni bindera ---
  const zUgao = { pozadi: uvlacenjeStubova(streha, 'pozadi') ? -(a - 0.05) : strane[0].z, napred: uvlacenjeStubova(streha, 'napred') ? a - 0.05 : strane[1].z }
  const uvuceni = strane.filter((st) => uvlacenjeStubova(streha, st.id) > 0).map((st) => st.z)
  const stanice = getBinderStubPositions(width, brojRoznjaca, padKrova).filter((z) => uvuceni.every((o) => Math.abs(o - z) > 0.2))
  const paralelna = mere.paralelna ? getIspunaParalelne(mere, width, brojRoznjaca, [zUgao.pozadi, zUgao.napred], uvuceni) : null
  const { vertikale, dijagonale } = paralelna
    ? { vertikale: [{ z: zUgao.pozadi, glavna: true, zCvor: zUgao.pozadi }, { z: zUgao.napred, glavna: true }], dijagonale: [] }
    : getIspunaBindera(mere, padKrova, [...stanice, ...uvuceni], wIsp)
  const saStrane = Boolean(paralelna && binderSaStrane)
  if (!paralelna) for (const v of vertikale) if (v.glavna) v.zCvor = v.z < 0 ? zUgao.pozadi : zUgao.napred
  const zv = (v) => v.zCvor ?? v.z
  const prepustN = prepustKrova(streha, 'napred')
  const prepustP = prepustKrova(streha, 'pozadi')
  const saBinderima = streha?.tip === 'binder'
  const binderici = saBinderima ? getBinderici({ mere, streha, purlinW, saStrane }) : []
  const mesta = getMestaRoznjaca({
    mere, width, broj: brojRoznjaca, padKrova, purlinW, prepustNapred: prepustN, prepustPozadi: prepustP, brojNaPrepustu: getBrojRoznjacaPrepusta,
  }).sort((p, q) => p.z - q.z)

  const gornjiZ = [...new Set([zUgao.pozadi, zUgao.napred, ...vertikale.map(zv), ...(paralelna?.gornji || [])])]
  if (padKrova === 2 && !gornjiZ.some((z) => Math.abs(z) < 0.02)) gornjiZ.push(0)
  for (const m of mesta) {
    if (saBinderima && m.naPrepustu) { m.zCvor = m.z; continue } // čvor je na binderiću
    const blizu = gornjiZ.reduce((b, z) => (Math.abs(z - m.z) < Math.abs(b - m.z) ? z : b), Infinity)
    if (Math.abs(blizu - m.z) < 0.08) m.zCvor = blizu
    else { m.zCvor = m.z; gornjiZ.push(m.z) }
  }
  gornjiZ.sort((p, q) => p - q)
  const krak = Math.min(1, Math.max(0.6, height * 0.25))
  const zKosnika = kosnici ? strane.filter((st) => !st.resetke).map((st) => st.z - st.znak * krak) : []
  const krajPojasa = saBinderima ? 0 : Math.max(prepustN, prepustP)
  const osnovnoZ = [...new Set([zUgao.pozadi, zUgao.napred, strane[0].z, strane[1].z, ...vertikale.map(zv), ...(paralelna?.donji || []), ...zKosnika])]

  // Širina krova koja pripada svakoj rožnjači (po horizontali)
  const ivicaP = -(a + prepustP) - 0.05
  const ivicaN = a + prepustN + 0.05
  mesta.forEach((m, k) => {
    m.od = k === 0 ? ivicaP : (mesta[k - 1].z + m.z) / 2
    m.do = k === mesta.length - 1 ? ivicaN : (m.z + mesta[k + 1].z) / 2
    m.sirina = m.do - m.od
  })

  // --- okviri ---
  const okviri = X.map((x, i) => {
    const kal = i === 0 ? kalkanskihPocetak : i === n - 1 ? kalkanskihKraj : 0
    const zKal = Array.from({ length: kal }, (_, k) => zZida(((k + 1) * sirinaZidova) / (kal + 1)))
    const donji = new Map()
    donji.isti = new Map()
    const uzmi = donji.get.bind(donji)
    donji.get = (z) => uzmi(donji.isti.has(z) ? donji.isti.get(z) : z)
    const gornji = new Map()
    const yDonji = (z) => height + mere.osaDonja(z)
    const zD = [...new Set([...osnovnoZ, ...zKal])].sort((p, q) => p - q)
    // Dva položaja bliža od 5 mm su isti čvor
    let prethodni = null
    for (const z of zD) {
      if (prethodni !== null && z - prethodni < 0.005) { donji.isti.set(z, prethodni); continue }
      donji.set(z, cvor(x, yDonji(z), z))
      prethodni = z
    }
    for (const z of gornjiZ) gornji.set(z, cvor(x, height + osa(z), z))
    const zNizD = [...donji.keys()]
    const razmakD = (width) / Math.max(1, zNizD.length - 1)
    zNizD.slice(1).forEach((z, k) => stap(donji.get(zNizD[k]), donji.get(z), donjiPojas, DUZ_Y, {
      grupa: 'donji', okvir: i, ...(saStrane && zglobUzStub(zNizD[k], z)), L1: z - zNizD[k], L2: null, razmakVertikala: razmakD, sredina: (z + zNizD[k]) / 2,
    }))
    const zNizG = [...gornji.keys()]
    zNizG.slice(1).forEach((z, k) => {
      const z0 = zNizG[k]
      const konzola = z <= zUgao.pozadi + 1e-6 || z0 >= zUgao.napred - 1e-6
      const L = (z - z0) / Math.cos(ugao)
      // U ravni: razmak vertikala; van ravni: razmak rožnjača
      stap(gornji.get(z0), gornji.get(z), pojas, DUZ_Y, { grupa: 'gornji', okvir: i, L1: konzola ? 2 * krajPojasa : L, L2: konzola ? 2 * krajPojasa : L })
    })
    // Naleganje gornjeg na donji pojas na strehi
    for (const id of ['pozadi', 'napred']) {
      if (paralelna || mere.visinaKraja > 0 || (id === 'napred' && padKrova === 1)) continue // tu je krajnji stub bindera
      stap(donji.get(zUgao[id]), gornji.get(zUgao[id]), VEZA, DUZ_Z, { grupa: 'veza', okvir: i })
    }
    for (const v of vertikale) {
      // Rešetka zakačena sa strane: krajnju vertikalu zamenjuje stub; ostaje samo gde binder leži na rešetkastom nosaču
      if (saStrane && strane.some((st) => Math.abs(st.z - zv(v)) < 1e-6 && (!st.resetke || resetkeOse.includes(i)))) continue
      const L = osa(zv(v)) - mere.osaDonja(zv(v))
      stap(donji.get(zv(v)), gornji.get(zv(v)), v.glavna ? pojas : ispuna, DUZ_Z, { grupa: v.glavna ? 'gornji' : 'ispuna', okvir: i, L1: L, L2: L })
    }
    for (const d of dijagonale) {
      const [p, q] = [zv(vertikale[d.dole]), zv(vertikale[d.gore])]
      const L = Math.hypot(q - p, osa(q) - mere.osaDonja(p))
      stap(donji.get(p), gornji.get(q), ispuna, DUZ_Y, { grupa: 'ispuna', okvir: i, L1: L, L2: L })
    }
    for (const { zd, zg } of paralelna?.dijagonale || []) {
      const L = Math.hypot(zg - zd, osa(zg) - mere.osaDonja(zd))
      stap(donji.get(zd), gornji.get(zg), ispuna, DUZ_Y, { grupa: 'ispuna', okvir: i, L1: L, L2: L })
    }
    // Binderić strehe: čvorovi gornjeg pojasa ulaze u `gornji`, jer rožnjače i krov deluju na njih
    const uzStub = {}
    for (const { id, b, tKraj: kraj } of binderici) {
      const [pP, pI, pV] = [...streha.profili, getVertikalaUzStub(streha)].map((p) => presekKutije(p.tip, p.debljina))
      const gore = (t) => cvor(x, height + b.osa(t), b.z(t))
      const dole = (t) => cvor(x, height + b.osaDonja(t), b.z(t))
      const post = b.vertikale[0].t
      const tG = [post, ...b.roznjace]
      const tD = [...b.vertikale.map((v) => v.t), kraj]
      for (const t of b.roznjace) gornji.set(b.z(t), gore(t))
      const uRavni = (t1, t2, y) => Math.hypot(t2 - t1, y(t2) - y(t1))
      const niz = (T, tacka, y, pojasStrehe) => T.slice(1).forEach((t, k) => {
        const L = uRavni(T[k], t, y)
        stap(tacka(T[k]), tacka(t), pP, DUZ_Y, { grupa: 'streha', okvir: i, strana: id, pojasStrehe, L1: L, L2: L })
      })
      niz(tG, gore, b.osa, 'gornji')
      niz(tD, dole, b.osaDonja, 'donji')
      stap(dole(kraj), gore(kraj), VEZA, DUZ_Z, { grupa: 'veza', okvir: i })
      const st = strane.find((q) => q.id === id)
      const yGore = b.goreNaCelu ? null : (saStrane ? height + osa(st.z) : st.visina) - PLOCA_BINDERICA.odVrha // gornja ploča na stubu
      for (const v of b.vertikale) {
        const L = b.osa(v.t) - b.osaDonja(v.t)
        const niz = v.glavna && yGore != null ? [dole(v.t), cvor(x, yGore, b.z(v.t)), gore(v.t)] : [dole(v.t), gore(v.t)]
        niz.slice(1).forEach((c, k) => stap(niz[k], c, v.glavna ? pV : pI, DUZ_Z, { grupa: 'streha', okvir: i, strana: id, ispunaStrehe: !v.glavna, L1: L, L2: L }))
      }
      for (const d of b.dijagonale) {
        const [t1, t2] = [b.vertikale[d.dole].t, b.vertikale[d.gore].t]
        const L = Math.hypot(t1 - t2, b.osa(t2) - b.osaDonja(t1))
        stap(dole(t1), gore(t2), pI, DUZ_Y, { grupa: 'streha', okvir: i, strana: id, ispunaStrehe: true, L1: L, L2: L })
      }
      uzStub[id] = {
        kraj: dole(kraj), zKraj: b.z(kraj), hKraj: height + b.dno(kraj),
        ploce: [{ c: yGore == null ? gore(post) : cvor(x, yGore, b.z(post)), y: yGore, cela: 'gornji' }, { c: dole(post), y: b.naCelu ? null : height + b.osaDonja(post), cela: 'donji' }].slice(0, b.brojPloca),
      }
    }
    return { x, donji, gornji, zKal, uzStub, oslonci: [] }
  })

  // --- zatege: koja polja na dužim stranama i kalkanima imaju krst ---
  const zidZ = Object.fromEntries((zatege?.zidovi || []).map((z) => [z.id, z]))
  const imaKrst = (id) => (zidZ[id]?.brojIzabranih || 0) > 0

  // --- stubovi ---
  const stubovi = []
  const napraviStub = ({ x, z, st, i, visinaPreko = [], dodatneVisine = [], vezaCvor, zglob, grupa, duzX, duzZ, strana, visina = DUZ_Z, hStuba = height, veza = null }) => {
    const presek = presekKutije(st.tip, st.debljina)
    const visine = [...new Set([0, 0.25, 0.5, 0.75, 1].map((k) => (saStrane && k === 1 ? hStuba : +(k * hStuba).toFixed(4))).concat(visinaPreko.map((v) => (saStrane ? v : +v.toFixed(4))), dodatneVisine))]
      .sort((p, q) => p - q)
      .filter((v, k, sve) => k === 0 || v - sve[k - 1] > 1e-6)
    const niz = visine.map((y) => cvor(x, y, z, y === 0 ? UKLJESTEN : null))
    const elementi = niz.slice(1).map((c, k) => stap(niz[k], c, presek, visina, { grupa, okvir: i, L1: duzZ, L2: duzX }))
    if (vezaCvor != null) stap(niz[niz.length - 1], vezaCvor, veza ? { ...VEZA, H: presek.H, B: presek.B } : VEZA, DUZ_Z, veza ? { grupa: 'spoj', okvir: i, spoj: 2 * veza.Sj, veza } : { grupa: 'veza', okvir: i, zglob: { i: zglob } })
    const zapis = { x, z, i, hStuba, cvorovi: niz, visine, elementi, presek, st, strana, grupa }
    stubovi.push(zapis)
    return zapis
  }
  const resetke = []
  for (const st of strane) {
    const ose = st.resetke ? resetkeOse : X.map((_, i) => i)
    const ukrucenDuz = imaKrst(st.id)
    const hs = st.visina
    let yGore = null
    let yDole = null
    if (st.resetke) {
      const [ch] = parseProfileM(resetkaProfili[0].tip, [80, 60])
      yGore = hs - ch / 2
      const { osovinskaVisina } = getResetkaGeometrija(razmak * (resetkeOse[1] - resetkeOse[0]), resetkaVisinaCm, ch)
      yDole = yGore - osovinskaVisina
    }
    for (const i of ose) {
      const c = okviri[i].donji.get(st.z)
      // Prvi i poslednji binder su u ravni sa čelom, pa imaju samo dva vijka sa unutrašnje strane: to ostaje zglob
      const veza = plocaSpojaMm && !paralelna && !st.resetke && i > 0 && i < n - 1
        ? vezaStuba({ stub: parseProfileM(st.stub.tip, [100, 100])[0], pojas: mere.W, t: plocaSpojaMm / 1000 }) : null
      napraviStub({
        veza,
        x: X[i], z: st.z, st: st.stub, i, vezaCvor: c, zglob: [!krutaVeza, false], grupa: 'stub', strana: st.id,
        dodatneVisine: (okviri[i].uzStub[st.id]?.ploce || []).filter((p) => p.y != null).map((p) => p.y),
        visinaPreko: saStrane ? [height + mere.osaDonja(st.z), ...(st.resetke ? [yDole, yGore] : [])] : st.resetke ? [yDole, yGore] : kosnici ? [hs - krak] : [], hStuba: hs,
        // Bočno pomerljiv okvir: konzola 2h, a sa krutom vezom ili kosnicima 1,5h
        ...(saStrane ? { hStuba: height + mere.osa(st.z), vezaCvor: null } : {}),
        duzZ: saStrane ? 1.5 * (height + mere.osaDonja(st.z)) : (krutaVeza || veza || (kosnici && !st.resetke) ? 1.5 : 2) * hs, duzX: ukrucenDuz ? hs : 2 * hs,
      })
      const vrhStuba = stubovi[stubovi.length - 1]
      for (const { c: naBindericu, y, cela } of okviri[i].uzStub[st.id]?.ploce || []) {
        const k = vrhStuba.visine.reduce((b, v, q) => (Math.abs(v - y) < Math.abs(vrhStuba.visine[b] - y) ? q : b), 0)
        stap(naBindericu, y == null ? okviri[i][cela].get(zUgao[st.id]) : vrhStuba.cvorovi[k], VEZA, DUZ_Y, { grupa: 'veza', okvir: i, zglob: { i: [true, false] }, plocaStrehe: cela })
      }
      if (kosnici && !st.resetke) {
        const L = krak * Math.SQRT2
        stap(cvor(X[i], +(hs - krak).toFixed(4), st.z), okviri[i].donji.get(st.z - st.znak * krak), presekKutije('60x60', '2.8mm'), DUZ_Y, {
          grupa: 'kosnik', okvir: i, L1: L, L2: L, zglob: { i: [true, false], j: [true, false] },
        })
      }
    }
    if (!st.resetke) continue
    // Rešetkasti nosači između stubova; binderi leže na gornjem pojasu
    const pP = presekKutije(resetkaProfili[0].tip, resetkaProfili[0].debljina)
    const pI = presekKutije(resetkaProfili[1].tip, resetkaProfili[1].debljina)
    for (const { a: i1, b: i2 } of getResetkeDelovi(resetkeOse)) {
      const [x1, x2] = [X[i1], X[i2]]
      const { brojPanela } = getResetkaGeometrija(x2 - x1, resetkaVisinaCm, pP.H)
      const pw = (x2 - x1) / brojPanela
      const cvorni = Array.from({ length: brojPanela + 1 }, (_, m) => x1 + m * pw)
      const binderi = []
      for (let i = i1 + 1; i < i2; i++) binderi.push(i)
      const gx = [...cvorni]
      for (const i of binderi) if (!gx.some((g) => Math.abs(g - X[i]) < 0.03)) gx.push(X[i])
      gx.sort((p, q) => p - q)
      const g = gx.map((x) => cvor(x, yGore, st.z))
      const d = cvorni.map((x) => cvor(x, yDole, st.z))
      const kr = resetke.length
      const gornjiE = g.slice(1).map((c, m) => stap(g[m], c, pP, DUZ_Y, { grupa: 'resetka', pojasResetke: kr, okvir: i1, L1: pw, L2: razmak }))
      const donjiE = d.slice(1).map((c, m) => stap(d[m], c, pP, DUZ_Y, { grupa: 'resetka', pojasResetke: kr, okvir: i1, L1: pw, L2: x2 - x1 }))
      for (let m = 0; m < brojPanela; m++) {
        const [xa, xb] = [cvorni[m], cvorni[m + 1]]
        const L = Math.hypot(pw, yGore - yDole)
        if (m % 2 === 0) stap(cvor(xa, yDole, st.z), cvor(xb, yGore, st.z), pI, DUZ_Y, { grupa: 'resetka', okvir: i1, L1: L, L2: L })
        else stap(cvor(xa, yGore, st.z), cvor(xb, yDole, st.z), pI, DUZ_Y, { grupa: 'resetka', okvir: i1, L1: L, L2: L })
      }
      for (const i of binderi) {
        const x = gx.reduce((b, v) => (Math.abs(v - X[i]) < Math.abs(b - X[i]) ? v : b), Infinity)
        stap(cvor(x, yGore, st.z), (saStrane ? okviri[i].gornji : okviri[i].donji).get(st.z), VEZA, DUZ_Z, { grupa: 'veza', okvir: i, zglob: { i: [true, false] } })
      }
      resetke.push({ strana: st.id, i1, i2, yGore, yDole, gx, cvorni, gornjiE, donjiE, pojas: pP, ispuna: pI, binderi: binderi.map((i) => X[i]) })
    }
  }
  if (stubK) {
    for (const i of [0, n - 1]) {
      for (const z of okviri[i].zKal) {
        const hK = height + mere.donjeDno(z - parseProfileM(stubK.tip, [100, 100])[1] / 2)
        napraviStub({
          x: X[i], z, st: stubK, i, vezaCvor: okviri[i].donji.get(z), zglob: [true, true], grupa: 'kalkanski', strana: i === 0 ? 'pocetak' : 'kraj', visina: [1, 0, 0], // veća mera upravno na zid
          duzZ: 2 * hK, duzX: 2 * hK, hStuba: hK,
        })
      }
    }
  }

  // Stubovi na kraju strehe: binderić na njima leži zglobno
  if (saBinderima && streha.stub) okviri.forEach((o, i) => {
    for (const { kraj, zKraj, hKraj } of Object.values(o.uzStub)) napraviStub({
      x: X[i], z: zKraj, st: streha.stub, i, vezaCvor: kraj, zglob: [true, false], grupa: 'stubStrehe', strana: 'streha', hStuba: hKraj, duzZ: 2 * hKraj, duzX: 2 * hKraj,
    })
  })

  // --- rožnjače (zglobno između bindera) ---
  const roznjace = []
  mesta.forEach((m, k) => {
    for (let i = 0; i < n - 1; i++) {
      // Veza preko L-profila je podužno popustljiva (reda 1–2 MN/m), pa rožnjača prenosi podužnu silu, ali ne radi kao pojas rešetke
      const e = stap(okviri[i].gornji.get(m.zCvor), okviri[i + 1].gornji.get(m.zCvor), { ...roznjaca, A: roznjaca.A * 0.05 }, [0, Math.cos(ugao), -m.smer * Math.sin(ugao)], {
        grupa: 'roznjaca', okvir: i, mesto: k, L1: razmak, L2: razmak,
        ...(rozNaSrafove ? { zglob: { i: [true, true], j: [true, true] } } : { spoj: SPOJ_ZAVAREN, zglob: { i: [false, true], j: [false, true] } }),
      })
      roznjace.push(e)
    }
  })

  // --- zatege ---
  const zatega = presekZatege(zategaTip)
  const presekZ = { ...zatega, A: zatega.A / 2, I1: 1e-10, I2: 1e-10, J: 1e-10 } // pola površine
  const krstovi = []
  const krst = (p, q, r, t, okvir, visina) => {
    const zg = { i: [true, true], j: [true, true] }
    const e1 = stap(p, r, presekZ, visina, { grupa: 'zatega', okvir, zglob: zg })
    const e2 = stap(q, t, presekZ, visina, { grupa: 'zatega', okvir, zglob: zg })
    krstovi.push([e1, e2])
  }
  if (zatege) {
    const nadjiStub = (x, z) => stubovi.reduce((b, st) => (Math.hypot(st.x - x, st.z - z) < Math.hypot(b.x - x, b.z - z) ? st : b))
    const vrhStuba = (st, y) => (y === Infinity ? st.cvorovi[st.cvorovi.length - 1] : st.cvorovi[st.visine.reduce((b, v, k) => (Math.abs(v - y) < Math.abs(st.visine[b] - y) ? k : b), 0)])
    for (const zid of zatege.zidovi) {
      for (const p of zid.polja.filter((q) => q.izabrano)) {
        const naZidu = (t) => {
          if (zid.kalkan) return nadjiStub(zid.id === 'kraj' ? X[n - 1] : X[0], zZida(t))
          return nadjiStub(X[Math.round((t / length) * (n - 1))], zid.id === 'napred' ? strane[1].z : strane[0].z)
        }
        const [s1, s2] = [naZidu(p.od), naZidu(p.do)]
        if (s1 === s2) continue
        const y = zid.saResetkama && p.yGore < (zid.id === 'napred' ? strane[1] : strane[0]).visina - 0.1 ? p.yGore : Infinity // do vrha stuba
        krst(s1.cvorovi[0], s2.cvorovi[0], vrhStuba(s2, y), vrhStuba(s1, y), Math.min(s1.i, s2.i), DUZ_Y)
      }
    }
    const najblizi = (z) => gornjiZ.reduce((b, v) => (Math.abs(v - z) < Math.abs(b - z) ? v : b), Infinity)
    const kraj = Math.abs(zUgao.napred)
    const ravni = padKrova === 1 ? [(t) => zUgao.pozadi + t * (zUgao.napred - zUgao.pozadi)] : [(t) => -kraj * (1 - t), (t) => kraj * (1 - t)]
    zatege.krov.polja.forEach((p, i) => {
      if (!p.izabrano || i >= n - 1) return
      for (const ravan of ravni) for (let j = 0; j < zatege.krov.delovaNagiba; j++) {
        const [z1, z2] = [najblizi(ravan(j / zatege.krov.delovaNagiba)), najblizi(ravan((j + 1) / zatege.krov.delovaNagiba))]
        krst(okviri[i].gornji.get(z1), okviri[i + 1].gornji.get(z1), okviri[i + 1].gornji.get(z2), okviri[i].gornji.get(z2), i, DUZ_Y)
      }
    })
  }

  const model = {
    cfg, mere, X, razmak, pripada, strane, mesta, okviri, stubovi, resetke, roznjace, krstovi, cvorovi, stapovi, zZida, sirinaZidova,
    ivicaP, ivicaN, prepustN, prepustP, binderici, presekPojasa: donjiPojas, presekRoznjace: roznjaca, zUgao, purlinH, purlinW,
  }
  model.slucajevi = napraviSlucajeve(model, { sk, vb, teren, krov, zagradjenost, letve })
  return model
}

// ------------------------------------------------------------------ slučajevi opterećenja
function napraviSlucajeve(m, { sk, vb, teren, krov, zagradjenost, letve }) {
  const { cfg, mere, X, pripada, strane, mesta, okviri, stubovi, stapovi, cvorovi } = m
  const { length, height, padKrova } = cfg
  const { a, ugao } = mere
  const cos = Math.cos(ugao)
  const sin = Math.sin(ugao)
  const ugaoStep = PAD_KROVA_STEPENI[padKrova]
  const n = X.length
  const slucajevi = []
  const novi = (naziv, vrsta, opis = {}) => {
    const sl = { naziv, vrsta, cvorne: [], linijske: [], poRoznjaci: mesta.map(() => new Float64Array(n - 1).fill(0)), ...opis }
    slucajevi.push(sl)
    return sl
  }
  const cvornaSila = (sl, c, fx, fy, fz) => { if (fx || fy || fz) sl.cvorne.push([c, [fx, fy, fz, 0, 0, 0]]) }
  const xOdPocetka = (i) => X[i] + length / 2

  // --- G: sopstvena težina, krov i zidovi ---
  const G = novi('Sopstvena težina', 'G')
  stapovi.forEach((st, e) => {
    if (st.grupa === 'veza' || st.grupa === 'spoj') return
    const g = (st.grupa === 'roznjaca' ? m.presekRoznjace.A : st.A) * GAMA * UVECANJE * (st.grupa === 'zatega' ? 2 : 1)
    if (st.grupa === 'roznjaca') {
      const F = (g * m.razmak) / 2
      cvornaSila(G, st.i, 0, -F, 0)
      cvornaSila(G, st.j, 0, -F, 0)
    } else G.linijske.push([e, [0, -g, 0]])
  })
  const gKrov = TEZINA_KROVA[krov]
  mesta.forEach((mesto, k) => {
    for (let i = 0; i < n; i++) cvornaSila(G, okviri[i].gornji.get(mesto.zCvor), 0, -gKrov * (mesto.sirina / cos) * pripada[i], 0)
    G.poRoznjaci[k].fill((gKrov * mesto.sirina) / cos + m.presekRoznjace.A * GAMA)
  })

  // Koja su polja zidova zatvorena (iz letvi); bez letvi je hala otvorena sa svih strana
  const zidovi = Object.fromEntries((letve?.zidovi || []).map((z) => [z.id, z]))
  const svaPolja = Object.values(zidovi).flatMap((z) => z.polja)
  const zatvorenih = svaPolja.filter((p) => p.izabrano).length
  const zatvorena = zatvorenih > 0
  // Širina zatvorenog zida koju nosi stub: [levo, desno] pola susednih polja
  const zidNaStubu = (st) => {
    const listaZidova = []
    const dodaj = (id, t, duzina) => {
      const zid = zidovi[id]
      if (!zid) return
      let sirina = 0
      for (const p of zid.polja) {
        if (!p.izabrano) continue
        if (Math.abs(p.od - t) < 0.02 * duzina + 0.05 || Math.abs(p.do - t) < 0.02 * duzina + 0.05) sirina += p.sirina / 2
      }
      if (sirina > 0) listaZidova.push({ id, sirina, t })
    }
    if (st.grupa === 'stub') {
      dodaj(st.strana, (st.i * length) / (n - 1), length / (n - 1))
      if (st.i === 0) dodaj('pocetak', st.strana === 'pozadi' ? 0 : m.sirinaZidova, 1)
      if (st.i === n - 1) dodaj('kraj', st.strana === 'pozadi' ? 0 : m.sirinaZidova, 1)
    } else {
      const t = ((st.z - strane[0].z) / (strane[1].z - strane[0].z)) * m.sirinaZidova
      dodaj(st.strana, t, 1)
    }
    return listaZidova
  }
  const zidoviStuba = stubovi.map(zidNaStubu)
  stubovi.forEach((st, k) => {
    const w = zidoviStuba[k].reduce((z, q) => z + q.sirina, 0) * TEZINA_ZIDA
    if (w > 0) for (const e of st.elementi) G.linijske.push([e, [0, -w, 0]])
  })

  // --- S: sneg ---
  const sneg = (naziv, miP, miN) => {
    const sl = novi(naziv, 'S', { mi: [miP, miN] })
    mesta.forEach((mesto, k) => {
      // rožnjača uz sleme može da pokriva obe strane: širina po stranama
      const naP = Math.max(0, Math.min(mesto.do, 0) - Math.min(mesto.od, 0))
      const naN = mesto.sirina - naP
      const q = sk * (miP * naP + miN * naN)
      for (let i = 0; i < n; i++) cvornaSila(sl, okviri[i].gornji.get(mesto.zCvor), 0, -q * pripada[i], 0)
      sl.poRoznjaci[k].fill(q)
    })
    return sl
  }
  sneg(padKrova === 2 ? 'Sneg na celom krovu' : 'Sneg', 0.8, 0.8)
  if (padKrova === 2) {
    sneg('Sneg, zadnja strana pola', 0.4, 0.8)
    sneg('Sneg, prednja strana pola', 0.8, 0.4)
  }

  // --- W: vetar ---
  const hVrh = height + mere.vrh + m.purlinH
  const qp = udarniPritisak(vb, hVrh, teren)
  const width = 2 * a
  // cp > 0 pritiska krov na dole; sila je upravna na krovnu ravan
  const krovnaSila = (sl, k, i, pros) => {
    const mesto = mesta[k]
    const F = pros * qp * (mesto.sirina / cos) * pripada[i]
    cvornaSila(sl, okviri[i].gornji.get(mesto.zCvor), 0, -F * cos, F * sin * mesto.smer)
  }
  const naKrov = (sl, cp) => {
    mesta.forEach((mesto, k) => {
      const uzorak = (x1, x2) => {
        let z = 0
        const nx = 4
        const nz = 4
        for (let p = 0; p < nx; p++) for (let q = 0; q < nz; q++) {
          z += cp(x1 + ((p + 0.5) / nx) * (x2 - x1), mesto.od + ((q + 0.5) / nz) * mesto.sirina)
        }
        return z / (nx * nz)
      }
      for (let i = 0; i < n; i++) {
        const x = xOdPocetka(i)
        krovnaSila(sl, k, i, uzorak(Math.max(0, x - (i ? m.razmak / 2 : 0.05)), Math.min(length, x + (i < n - 1 ? m.razmak / 2 : 0.05))))
      }
      for (let i = 0; i < n - 1; i++) sl.poRoznjaci[k][i] = uzorak(xOdPocetka(i), xOdPocetka(i + 1)) * qp * (mesto.sirina / cos)
    })
    sl.upravno = true
  }
  const SMEROVI = ['z+', 'z-', 'x+', 'x-']
  const NAZIV = { 'z+': 'od zadnje ka prednjoj strani', 'z-': 'od prednje ka zadnjoj strani', 'x+': 'od početka ka kraju', 'x-': 'od kraja ka početku' }
  const vektor = { 'z+': [0, 0, 1], 'z-': [0, 0, -1], 'x+': [1, 0, 0], 'x-': [-1, 0, 0] }
  const navetreni = { 'z+': 'pozadi', 'z-': 'napred', 'x+': 'pocetak', 'x-': 'kraj' }
  const zavetreni = { 'z+': 'napred', 'z-': 'pozadi', 'x+': 'kraj', 'x-': 'pocetak' }

  if (zatvorena) {
    for (const smer of SMEROVI) {
      const poprecno = smer[0] === 'z'
      const b = poprecno ? length : width
      const d = poprecno ? width : length
      const cD = cpeZida('D', { h: hVrh, d, b })
      const cE = cpeZida('E', { h: hVrh, d, b })
      // Najjači pritisak spreda i sisanje pozadi ne nastupaju u istom trenutku (7.2.2(3)); važi za ram koji nosi zbir, ne za kalkanski stub
      const zajedno = poprecno ? 0.85 + 0.15 * Math.min(1, Math.max(0, (hVrh / d - 1) / 4)) : 1
      const cBok = (od) => cpeZida('bok', { h: hVrh, d, b, odIvice: od })
      const cpe = (id, st) => {
        if (id === navetreni[smer]) return zajedno * cD
        if (id === zavetreni[smer]) return zajedno * cE
        // bočni zid: udaljenost od navetrene ivice
        const od = poprecno ? (smer === 'z+' ? st.z + a : a - st.z) : smer === 'x+' ? xOdPocetka(st.i) : length - xOdPocetka(st.i)
        return cBok(Math.max(0, od))
      }
      // Unutrašnji pritisak: bez otvora +0,2 / −0,3; kod otvorenih polja 0,9 · cpe na tom zidu (7.2.9)
      const cpi = new Set([0.2, -0.3])
      for (const zid of Object.values(zidovi)) {
        if (zid.polja.every((p) => p.izabrano)) continue
        const c = zid.id === navetreni[smer] ? cD : zid.id === zavetreni[smer] ? cE : -0.8
        cpi.add(+(0.9 * c).toFixed(3))
      }
      const cpiMax = Math.max(...cpi)
      const cpiMin = Math.min(...cpi)
      const krovni = (vrsta) => (x, z) => {
        const [sis, pri] = cpeKrova({ smer, x, z, length, a, h: hVrh, padKrova, ugaoStep })
        if (vrsta === 'S') return sis
        if (vrsta === 'P') return pri
        const naVetru = smer === 'z+' ? z < 0 : z > 0
        return naVetru ? pri : sis
      }
      const varijante = [['S', cpiMax], ['S', cpiMin]]
      if (poprecno) {
        varijante.push(['P', cpiMin], ['P', cpiMax])
        if (padKrova === 2) varijante.push(['M', cpiMax], ['M', cpiMin])
      }
      for (const [vrsta, ci] of varijante) {
        const sl = novi(`Vetar ${NAZIV[smer]}`, 'W', { smer, cpi: ci, krovVarijanta: vrsta })
        const spolja = krovni(vrsta)
        naKrov(sl, (x, z) => {
          // Streha: odozdo deluje pritisak susednog zida umesto unutrašnjeg (7.2.1(3))
          const zidN = strane[1].z + strane[1].profil / 2
          const zidP = strane[0].z - strane[0].profil / 2
          const ispod = z > zidN + 0.1 ? (smer === 'z-' ? cD : smer === 'z+' ? cE : -0.8) : z < zidP - 0.1 ? (smer === 'z+' ? cD : smer === 'z-' ? cE : -0.8) : ci
          return spolja(x, z) - ispod
        })
        stubovi.forEach((st, k) => {
          for (const { id, sirina } of zidoviStuba[k]) {
            // pritisak ka unutra je pozitivan
            const p = (cpe(id, st) - ci) * qp * sirina
            const unutra = { pozadi: [0, 0, 1], napred: [0, 0, -1], pocetak: [1, 0, 0], kraj: [-1, 0, 0] }[id]
            for (const e of st.elementi) sl.linijske.push([e, unutra.map((u) => u * p)])
          }
        })
        // Deo zida iznad stubova ide u binder: pola u gornji, pola u donji pojas
        for (const st of strane) {
          const zid = zidovi[st.id]
          if (!zid || !zid.polja.some((p) => p.izabrano)) continue
          const vis = mere.gornjaIvica(st.z) - mere.donjeDno(st.z) + m.purlinH
          for (let i = 0; i < n; i++) {
            const c = cpe(st.id, { z: st.z, i }) - ci
            const F = -st.znak * c * qp * vis * pripada[i]
            const zg = nadjiKljuc(okviri[i].gornji, st.z)
            cvornaSila(sl, okviri[i].gornji.get(zg), 0, 0, F / 2)
            cvornaSila(sl, okviri[i].donji.get(st.z), 0, 0, F / 2)
          }
        }
        for (const [id, i, u] of [['pocetak', 0, 1], ['kraj', n - 1, -1]]) {
          const zid = zidovi[id]
          if (!zid || !zid.polja.some((p) => p.izabrano)) continue
          mesta.forEach((mesto) => {
            if (mesto.z < strane[0].z - 0.1 || mesto.z > strane[1].z + 0.1) return
            const c = cpe(id, { z: mesto.z, i }) - ci
            const F = u * c * qp * mesto.sirina * (mere.gornjaIvica(mesto.z) - mere.donjeDno(mesto.z))
            cvornaSila(sl, okviri[i].gornji.get(mesto.zCvor), F / 2, 0, 0)
            cvornaSila(sl, okviri[i].donji.get(nadjiKljuc(okviri[i].donji, mesto.z)), F / 2, 0, 0)
          })
        }
      }
    }
  } else {
    const cf = cfNadstresnice(padKrova, ugaoStep, zagradjenost)
    // Izložena površina jednog bindera duž hale
    const povrsBindera = stapovi.reduce((z, st) => (st.okvir === 0 && ['gornji', 'donji', 'ispuna', 'streha'].includes(st.grupa)
      ? z + st.presek.H * Math.hypot(cvorovi[st.i].z - cvorovi[st.j].z, cvorovi[st.i].y - cvorovi[st.j].y) : z), 0)
    for (const smer of SMEROVI) {
      const [vx, , vz] = vektor[smer]
      const poprecno = smer[0] === 'z'
      const raspored = padKrova === 2
        ? [(z) => 1, (z) => (z < 0 ? 1 : 0), (z) => (z >= 0 ? 1 : 0)]
        : poprecno ? [(z) => ((smer === 'z+' ? z < 0 : z > 0) ? 2 : 0)] : [() => 1] // težište sile na četvrtini od navetrene ivice
      raspored.forEach((r, ri) => {
        if (!poprecno && ri > 0) return
        for (const c of [cf.max, cf.min]) {
          const sl = novi(`Vetar ${NAZIV[smer]}`, 'W', { smer, krovVarijanta: c > 0 ? 'P' : 'S', deoKrova: ri })
          naKrov(sl, (x, z) => c * r(z))
          for (const st of stubovi) for (const e of st.elementi) sl.linijske.push([e, [vx * 2 * st.presek.B * qp, 0, vz * 2 * st.presek.B * qp]])
          for (let i = 0; i < n; i++) {
            const g = okviri[i].gornji
            const kljucevi = [...g.keys()]
            if (poprecno) {
              // čelo krova (rožnjača i obloga) na navetrenoj i zavetrenoj ivici; razmak na kraju bindera je otvoren, kao i kod paralelne rešetke
              const F = 1.3 * qp * 0.2 * pripada[i]
              cvornaSila(sl, g.get(kljucevi[0]), 0, 0, vz * F)
              cvornaSila(sl, g.get(kljucevi[kljucevi.length - 1]), 0, 0, vz * F)
            } else {
              const prviNaVetru = smer === 'x+' ? i === 0 : i === n - 1
              const trenje = 0.04 * qp * 2 * width * pripada[i]
              const F = 1.3 * qp * povrsBindera * (prviNaVetru ? 1 : 0.5) + trenje
              for (const k of kljucevi) cvornaSila(sl, g.get(k), (vx * F) / kljucevi.length, 0, 0)
            }
          }
        }
      })
    }
  }

  // --- Imperfekcije: horizontalna sila φ · V u čvorovima (EN 1993-1-1, 5.3.2) ---
  const alfaH = Math.min(1, Math.max(2 / 3, 2 / Math.sqrt(height)))
  const fi = (1 / 200) * alfaH * Math.sqrt(0.5 * (1 + 1 / 2))
  for (const osnova of slucajevi.filter((sl) => sl.vrsta === 'G' || sl === slucajevi.find((q) => q.vrsta === 'S'))) {
    for (const [oznaka, u] of [['x', [1, 0, 0]], ['z', [0, 0, 1]]]) {
      const sl = novi(`Nesavršenost ${oznaka}`, `I${osnova.vrsta}${oznaka}`)
      for (const [c, f] of osnova.cvorne) sl.cvorne.push([c, [u[0] * fi * -f[1], 0, u[2] * fi * -f[1], 0, 0, 0]])
      for (const [e, q] of osnova.linijske) sl.linijske.push([e, [u[0] * fi * -q[1], 0, u[2] * fi * -q[1]]])
    }
  }
  // Jedinična vodoravna sila na vrhu svakog glavnog stuba: iz pomeranja se dobija koliko ostatak hale pridržava vrh stuba
  const jedinicna = novi('Krutost popreko', 'K')
  for (const st of stubovi) if (st.grupa === 'stub') cvornaSila(jedinicna, st.cvorovi[st.cvorovi.length - 1], 0, 0, 1)
  m.qp = qp
  m.zatvorena = zatvorena
  m.udeoZatvorenih = svaPolja.length ? zatvorenih / svaPolja.length : 0
  m.sk = sk
  return slucajevi
}

function nadjiKljuc(mapa, z) {
  let b = null
  for (const k of mapa.keys()) if (b === null || Math.abs(k - z) < Math.abs(b - z)) b = k
  return b
}
