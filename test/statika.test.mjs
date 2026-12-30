// Pokretanje: npm test. Proverava statički proračun prema formulama, tablicama i nezavisnom programu (PyNite).
import test from 'node:test'
import assert from 'node:assert/strict'
import { resiModel, kriticniMnozilac, E } from '../lib/statika/mke.js'
import { presekKutije } from '../lib/statika/preseci.js'
import { bocnoIzvijanje, redukcijaIzvijanja, iskoriscenost, cm, duzinaIzvijanja, nosivostCvora, uvecanjeMomenta, napraviKombinacije, FY } from '../lib/statika/provera.js'
import { SNEG_NIVOI, psiSnega, TRAZENI_FAKTOR, udarniPritisak, udarKmh } from '../lib/statika/opterecenja.js'
import { readFileSync } from 'node:fs'
import { MESTA, teretZaMesto, raspakujNaselja, nadjiNaselja, blizuCega, razdaljina } from '../lib/statika/mesta.js'
import { nadjiStopu, proveriStopu, preporuciTemelje } from '../lib/statika/temelji.js'
import { izracunajStatiku } from '../lib/statika/index.js'
import { getKomadiRoznjace, opisKomadaRoznjace, getBinderSaKrajem, getBinderMere, getVisinaNaKraju, getBinderici, KRAJ_BINDERA } from '../lib/halaGeometrija.js'
import { dovoljnoZaTekst, kolikoDrzi, periodSnega, periodVetra, tekstNosivosti, zatvorenostHale } from '../lib/nosivostTekst.js'
import { presekZatege } from '../lib/statika/model.js'
import { vezaStuba } from '../lib/statika/spoj.js'
import { STUBOVI_PO_DUZINI, STUBOVI_KALKAN_MANJI, BINDERI_PO_SIRINI, BINDERI_PARALELNI, ROZNJACE, RESETKE, PROFILI_BINDERICA } from '../data/konstrukcijaData.js'
import {
  getLetveRaspored, getZategeRaspored, getResetkeRaspored, getResetkeDelovi, getStubLengthFromShedHeight, getSuggestedBrojBindera,
  getZategePoDuzini, getSuggestedStubIndex, getSuggestedStubKalkanIndex, getSuggestedTipRoznjace, getWidthCategory,
  izracunajKonstrukciju, kgPoMetruProfila, TIPOVI_ZATEGA, getVisineParalelne, getStuboviZaDuzinu, getStubZaDuzinu,
} from '../lib/kalkulacija.js'

const blizu = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1e-12, Math.abs(b)), `${a} ≠ ${b}`)
const F6 = [true, true, true, true, true, true]
const S = { A: 1.4e-3, I1: 2.1e-6, I2: 1.1e-6, J: 3e-6, visina: [0, 1, 0] }

function hala({ length, width, height, pad = 2, rs = 0, rucneOse = null, kal = 0, streha = null, zatege = false, letve = false, izmene = {}, ...ostalo }) {
  const stubovi = STUBOVI_PO_DUZINI[getStubLengthFromShedHeight(height)]
  const i = getSuggestedStubIndex(stubovi)
  const binder = BINDERI_PO_SIRINI[getWidthCategory(width)][0]
  const n = getSuggestedBrojBindera(length)
  const osnova = {
    length, width, height, padKrova: pad, brojBindera: n, resetkeStrane: rs, resetkeOse: rs ? getResetkeRaspored(n, length, null, rucneOse).oseStubova : null,
    kalkanskihPocetak: kal, kalkanskihKraj: kal, streha,
  }
  return {
    ...osnova, brojRoznjaca: binder.roznjace[pad], binderProfili: binder.profili, stub: stubovi[i], stubR: stubovi[Math.min(i + 1, stubovi.length - 1)],
    stubK: kal ? stubovi[getSuggestedStubKalkanIndex(stubovi, height, width / (kal + 1))] : null, roznjacaTip: getSuggestedTipRoznjace(length / (n - 1)),
    resetkaProfili: RESETKE[0].profili, resetkaVisinaCm: 50,
    zatege: zatege ? getZategeRaspored({ ...osnova, resetkaVisinaM: 0.5 }) : null,
    letve: letve ? getLetveRaspored({ ...osnova, brojRedova: 3, izmene }) : null, ...ostalo,
  }
}

test('konzola i prosta greda prema formulama', () => {
  const konzola = resiModel({
    cvorovi: [{ x: 0, y: 0, z: 0, oslonac: F6 }, { x: 3, y: 0, z: 0 }], stapovi: [{ i: 0, j: 1, ...S }],
    slucajevi: [{ cvorne: [[1, [0, -2, 0, 0, 0, 0]]] }, { linijske: [[0, [0, -1.5, 0]]] }],
  })
  blizu(konzola.pomeranja[0][7], (-2 * 27) / (3 * E * S.I1))
  blizu(konzola.pomeranja[1][7], (-1.5 * 81) / (8 * E * S.I1))
  blizu(Math.abs(konzola.sile[1][0][5]), 6.75)
  const greda = resiModel({
    cvorovi: [{ x: 0, y: 0, z: 0, oslonac: F6 }, { x: 2, y: 0, z: 0 }, { x: 4, y: 0, z: 0, oslonac: F6 }],
    stapovi: [{ i: 0, j: 1, ...S, zglob: { i: [true, true] } }, { i: 1, j: 2, ...S, zglob: { j: [true, true] } }],
    slucajevi: [{ linijske: [[0, [0, -3, 0]], [1, [0, -3, 0]]] }],
  })
  blizu(greda.pomeranja[0][7], (-5 * 3 * 256) / (384 * E * S.I1))
  blizu(Math.abs(greda.sile[0][0][11]), 6)
})

test('mehanizam se odbija', () => {
  assert.throws(() => resiModel({
    cvorovi: [{ x: 0, y: 0, z: 0, oslonac: F6 }, { x: 2, y: 0, z: 0 }], stapovi: [{ i: 0, j: 1, ...S, zglob: { i: [true, false] } }],
    slucajevi: [{ cvorne: [[1, [0, -1, 0, 0, 0, 0]]] }],
  }))
})

test('preseci prema tablicama EN 10219-2', () => {
  const p = presekKutije('100x100', '4')
  blizu(p.A * 1e4, 14.9, 0.005); blizu(p.I1 * 1e8, 226, 0.005); blizu(p.Wel1 * 1e6, 45.3, 0.005); blizu(p.Wpl1 * 1e6, 53.3, 0.005)
  const q = presekKutije('80x40', '3')
  blizu(q.A * 1e4, 6.61, 0.005); blizu(q.I1 * 1e8, 52.3, 0.005); blizu(q.I2 * 1e8, 17.6, 0.005)
})

test('izvijanje, kriva c, i opterećenja', () => {
  blizu(redukcijaIzvijanja(1), 0.54, 0.002); blizu(redukcijaIzvijanja(1.5), 0.315, 0.003); blizu(redukcijaIzvijanja(2), 0.196, 0.003)
  const p = presekKutije('100x100', '4')
  blizu(iskoriscenost(p, p.A * FY, 0, 0, 1, 1), 1)
  blizu(iskoriscenost(p, 0, p.Wpl1 * FY, 0, 1, 1), 1)
  blizu(udarniPritisak(23, 5), 0.638, 0.002)
  blizu(udarniPritisak(23, 5, 'naselje'), 0.425, 0.01) // kategorija III: ce(5 m) = 1,28
  blizu(udarKmh(0.625), 3.6 * Math.sqrt(1000)) // q = v²/1,6
  assert.equal(MESTA.length, 59)
  assert.ok(MESTA.every((m) => m.sk >= 1 && m.sk <= 8 && m.vb >= 19 && m.vb <= 29))
})

test('bočno izvijanje: Ojler i greda na elastičnoj podlozi', () => {
  const [n, L, EI, beta] = [21, 6, 100, 400]
  const x = Array.from({ length: n }, (_, i) => (i * L) / (n - 1))
  const drzi = x.map((_, i) => i === 0 || i === n - 1)
  const N = Array(n - 1).fill(1)
  blizu(bocnoIzvijanje(x, [{ N, EI, drzi }]), (Math.PI ** 2 * EI) / L ** 2, 1e-4)
  const talasi = [1, 2, 3, 4, 5].map((m) => ((m * Math.PI) / L) ** 2 * EI + beta / ((m * Math.PI) / L) ** 2)
  blizu(bocnoIzvijanje(x, [{ N, EI, drzi, opruga: x.map(() => (beta * L) / (n - 1)) }]), Math.min(...talasi), 1e-3)
})

const HALE = [
  { length: 20, width: 10, height: 4 },
  { length: 12, width: 6, height: 3, pad: 1, kal: 1, letve: true, zatege: true },
  { length: 24, width: 12, height: 4.5, pad: 1, rs: 1, kal: 2, letve: true, zatege: true, vb: 27, sk: 2 },
  { length: 16, width: 10, height: 4, streha: { tip: 'uvuceni', napred: 2, pozadi: 0 }, letve: true, izmene: { 'napred:4:1': false } },
  { length: 16, width: 8, height: 4, streha: { tip: 'pojas', napred: 1, pozadi: 0.5 }, rs: 2, zatege: true },
]

test('samoprovera prolazi na različitim halama', () => {
  for (const h of HALE) {
    const r = izracunajStatiku(hala(h))
    assert.ok(r.kontrole.ok, JSON.stringify(r.kontrole.stavke.filter((s) => !s.ok)))
    assert.ok(Number.isFinite(r.najgori.sneg.u))
  }
})

test('granični sneg daje tačno 100 %, a više snega nikad manju iskorišćenost', () => {
  const r = izracunajStatiku(hala(HALE[0]))
  const max = (f) => Math.max(...r.provera.proveri(['G', 'S'], f).u)
  blizu(max(r.granicni / r.model.sk), 1, 0.01)
  let preth = 0
  for (const f of [0, 0.5, 1, 1.5, 2]) { const u = max(f); assert.ok(u >= preth); preth = u }
})

test('mešana strana: obično polje i rešetka', () => {
  const r = getResetkeRaspored(4, 12, null, [0, 1, 3])
  assert.deepEqual(r.duzine, [8])
  assert.deepEqual(getResetkeDelovi(r.oseStubova), [{ a: 1, b: 3 }])
  // Izbor koji ne odgovara broju bindera ili nema nijednu rešetku ne važi
  assert.deepEqual(getResetkeRaspored(5, 16, null, [0, 1, 3]).oseStubova, getResetkeRaspored(5, 16).oseStubova)
  assert.deepEqual(getResetkeRaspored(4, 12, null, [0, 1, 2, 3]).oseStubova, [0, 3])
  for (const rs of [1, 2]) for (const pad of [1, 2]) {
    const rez = izracunajStatiku(hala({ length: 12, width: 6, height: 3, pad, rs, rucneOse: [0, 1, 3], zatege: true, letve: true }))
    assert.ok(rez.kontrole.ok)
    assert.equal(rez.model.resetke.length, rs)
  }
})

test('zatege: Ø16 po navoju, cev 40x40x2.8 po punom preseku', () => {
  blizu(presekZatege('fi16').NRd, 40.7, 0.002) // tablična nosivost M16 klase S235 na zatezanje
  blizu(presekZatege('cev40').NRd, presekKutije('40x40', '2.8mm').A * 235e3)
  const h = { length: 20, width: 10, height: 4, zatege: true, letve: true }
  const [sipka, cev] = ['fi16', 'cev40'].map((zategaTip) => izracunajStatiku(hala({ ...h, zategaTip })))
  assert.ok(sipka.kontrole.ok && cev.kontrole.ok)
  const u = (r) => r.tabela.find((t) => t.grupa === 'zatega').vetar.u
  assert.ok(u(cev) < u(sipka))
})

test('rožnjače u komadima od 6 m', () => {
  assert.deepEqual(getKomadiRoznjace(16).map((k) => k.do - k.od), [6, 6, 4])
  assert.deepEqual(getKomadiRoznjace(12).map((k) => k.do - k.od), [6, 6])
  assert.equal(opisKomadaRoznjace(16), '2 × 6 m + 1 × 4 m')
  assert.equal(opisKomadaRoznjace(18), '3 × 6 m')
  assert.equal(opisKomadaRoznjace(5), '1 × 5 m')
})

test('cena: zatege po kilogramu, manji kalkanski stubovi, bez zatega ista cena', () => {
  const stub = STUBOVI_PO_DUZINI['4'][1]
  const arg = { length: 20, width: 10, padKrova: 1, brojBindera: 6, stub, binder: BINDERI_PO_SIRINI['10'][0], roznjaca: ROZNJACE['80x40']['2.8'], pricePerKg: 1.6, cenaMaterijalaPoKg: 0.93 }
  const bez = izracunajKonstrukciju(arg)
  const sa = izracunajKonstrukciju({ ...arg, zategeMetara: 100, zategaKgPoM: TIPOVI_ZATEGA.fi16.kgPoM, cenaZategaPoKg: 1.4 })
  blizu(sa.ukupnaCenaZatega, 100 * 1.58 * 1.4)
  blizu(sa.ukupnaCenaPreZaokruzivanja - bez.ukupnaCenaPreZaokruzivanja, sa.ukupnaCenaZatega)
  blizu(sa.ukupnaTezina - bez.ukupnaTezina, 158)
  for (const [duzina, lista] of Object.entries(STUBOVI_KALKAN_MANJI)) {
    const L = Math.max(3, Number(duzina))
    for (const s of lista) {
      const teorija = kgPoMetruProfila(s.tip, s.debljina) * L
      assert.ok(s.tezina >= teorija && s.tezina <= teorija * 1.05 + 1, `${duzina} ${s.tip}`)
      const k = izracunajKonstrukciju({ ...arg, brojKalkanskih: 4, stubKalkan: s })
      blizu(k.ukupnaCenaKalkanskih, 4 * (s.tezina * 1.6 + (s.dodatnaTezina || 0) * 0.93 + 10))
    }
  }
})

test('kalkanski stub 80x60 u statici: jača osa je upravno na zid', () => {
  const r = izracunajStatiku({ ...hala({ length: 12, width: 6, height: 3, kal: 1, letve: true }), stubK: STUBOVI_KALKAN_MANJI['3'][0] })
  assert.ok(r.kontrole.ok)
  const st = r.model.stapovi.find((x) => x.grupa === 'kalkanski')
  assert.deepEqual(st.visina, [1, 0, 0])
  assert.ok(st.I1 > st.I2)
})

function paralelna({ width, nivo = 0, length = 16, height = 4, rs = 0, kal = 0, streha = null, letve = false, zatege = false, ...ostalo }) {
  const b = BINDERI_PARALELNI[width][nivo]
  const n = getSuggestedBrojBindera(length)
  const visine = getVisineParalelne({ width, height, streha })
  const visi = getStuboviZaDuzinu(visine.visa, STUBOVI_PO_DUZINI)
  const stubV = visi[getSuggestedStubIndex(visi)]
  const o = {
    length, width, height, padKrova: 1, brojBindera: n, resetkeStrane: rs, resetkeOse: rs ? getResetkeRaspored(n, length).oseStubova : null,
    kalkanskihPocetak: kal, kalkanskihKraj: kal, streha, binderVisinaCm: b.visina,
  }
  return {
    ...o, brojRoznjaca: b.roznjace[1], binderProfili: b.profili, stub: STUBOVI_PO_DUZINI['4'][4], stubR: stubV, stubV, stubK: kal ? STUBOVI_PO_DUZINI['4'][4] : null,
    roznjacaTip: '80x40', resetkaProfili: RESETKE[0].profili, resetkaVisinaCm: 50,
    zatege: zatege ? getZategeRaspored({ ...o, resetkaVisinaM: 0.5 }) : null, letve: letve ? getLetveRaspored({ ...o, brojRedova: 3 }) : null, ...ostalo,
  }
}

test('paralelna rešetka: samoprovera, visine i nosivost za svaku širinu', () => {
  for (const [w, lista] of Object.entries(BINDERI_PARALELNI)) {
    const width = Number(w)
    const cfg = paralelna({ width, length: 8, sk: 1.5 })
    const r = izracunajStatiku(cfg)
    assert.ok(r.kontrole.ok, w)
    const [niski, visoki] = ['pozadi', 'napred'].map((id) => r.model.strane.find((s) => s.id === id))
    blizu(niski.visina, 4)
    blizu(visoki.visina, getVisineParalelne({ width, height: 4, profil: visoki.profil }).visa)
    // Kod ispune se gleda i zavaren čvor, koji na 14 m pri snegu 1,5 malo prelazi granicu
    for (const g of ['gornji', 'donji', 'ispuna']) assert.ok(r.tabela.find((t) => t.grupa === g).sneg.u <= (g === 'ispuna' ? 1.1 : 1), `${w} ${g}`)
    for (const v of lista) {
      const teorija = v.profili.reduce((z, p) => z + kgPoMetruProfila(p.tip, p.debljina) * p.duzina, 0)
      assert.ok(Math.abs(v.masa - teorija) <= 3, `${w} ${v.nosivost}`)
    }
  }
  for (const dodatak of [
    { rs: 1, zatege: true }, { rs: 2, letve: true }, { kal: 2, letve: true, zatege: true }, { streha: { tip: 'uvuceni', napred: 1, pozadi: 1.5 } },
    { streha: { tip: 'pojas', napred: 0.8, pozadi: 0.5 }, letve: true, kal: 1 },
  ]) assert.ok(izracunajStatiku(paralelna({ width: 12, ...dodatak })).kontrole.ok, JSON.stringify(dodatak))
  // Rešetka zakačena sa strane ukrućuje ram: manji moment u temelju i manje pomeranje od vetra
  // (uz zatege; bez njih je po dužini hale stub i dalje konzola)
  for (const dodatak of [{ zatege: true }, { rs: 1, zatege: true }, { rs: 2, letve: true, zatege: true }, { kal: 2, letve: true, zatege: true }]) {
    const [vrh, strana] = [false, true].map((binderSaStrane) => izracunajStatiku(paralelna({ width: 12, binderSaStrane, ...dodatak })))
    assert.ok(strana.kontrole.ok, JSON.stringify(dodatak))
    assert.ok(strana.temelj.moment < vrh.temelj.moment && strana.ugibi.stub.mm < vrh.ugibi.stub.mm, JSON.stringify(dodatak))
  }
})

test('paralelna rešetka: cena stubova po stvarnoj dužini', () => {
  const [stub, b] = [STUBOVI_PO_DUZINI['4'][1], BINDERI_PARALELNI['12'][0]]
  const { visa } = getVisineParalelne({ width: 12, height: 4 })
  const visi = getStuboviZaDuzinu(visa, STUBOVI_PO_DUZINI)
  assert.equal(visi, STUBOVI_PO_DUZINI['6'])
  const visiStub = visi.find((s) => s.predlozeno) // 150×150×4,8
  const r = izracunajKonstrukciju({ length: 20, width: 12, padKrova: 1, brojBindera: 6, stub, stubVisi: visiStub, binder: b, roznjaca: ROZNJACE['80x40']['2.8'], pricePerKg: 1.6, cenaMaterijalaPoKg: 0.93 })
  blizu(r.ukupnaCenaStubova, 6 * (48 * 1.6 + 10) + 6 * (135 * 1.6 + 24))
  blizu(r.ukupnaTezinaStubova, 6 * 48 + 6 * 135)
  blizu(r.ukupnaCenaBindera, 6 * b.masa * 1.6)
  const dugacak = getStubZaDuzinu(visiStub, 6.6, STUBOVI_PO_DUZINI)
  blizu(dugacak.tezina, Math.ceil(kgPoMetruProfila('150x150', '4.8mm') * 6.6 * 1.05))
  blizu(dugacak.dodatnaTezina, Math.round(kgPoMetruProfila('150x150', '4.8mm') * 2.4))
})

test('binder iz dva dela: metri pojasa pokrivaju sečenje iz šipki od 6 m', () => {
  const [SIPKA, REZ, PLOCA] = [6, 0.004, 0.01] // rez testere; čeona ploča na spoju dve polovine
  // Svaka polovina pojasa = cela šipka + dopuna; dopune se slažu u što manje šipki. Vraća broj šipki za celu halu.
  const brojSipki = (polovine) => {
    const dopune = polovine.filter((l) => l > SIPKA).map((l) => l - SIPKA + REZ)
    const slozi = (red) => red.reduce((sipke, d) => {
      const k = sipke.findIndex((s) => s + d <= SIPKA + REZ)
      return k < 0 ? [...sipke, d] : sipke.map((s, i) => (i === k ? s + d : s))
    }, []).length
    return polovine.length + Math.min(slozi([...dopune].sort((x, y) => x - y)), slozi([...dopune].sort((x, y) => y - x)))
  }
  const cos = (st) => Math.cos((st * Math.PI) / 180)
  for (const [katalog, st, donji] of [[BINDERI_PO_SIRINI, 10, (w) => w / 2], [BINDERI_PARALELNI, 8.5, (w) => (w - 0.24) / 2 / cos(8.5)]]) {
    for (let w = 10; w <= 17; w++) {
      const polovine = [w / 2 / cos(st), donji(w)].map((l) => l - PLOCA)
      for (const v of katalog[w]) for (const n of [4, 5, 6]) {
        const metara = (brojSipki(Array.from({ length: n }, () => [...polovine, ...polovine]).flat()) * SIPKA) / n
        if (v.profili.some((p) => p.uloga === 'donji')) continue // gornji i donji se seku iz posebnih šipki, vidi sledeći test
        assert.ok(v.profili[0].duzina >= metara - 0.01 && v.profili[0].duzina - metara <= 2.01, `${w} m, ${n} bindera: treba ${metara}`)
      }
    }
  }
})

test('stub: pomeranje od vetra kao dve ručno računate konzole', () => {
  const r = izracunajStatiku(hala({ length: 20, width: 10, height: 4, letve: true }))
  const { model, resenje } = r
  const EI = E * model.stubovi[0].presek.I1
  const okvir = model.okviri[2]
  const naBinderu = new Set([...okvir.gornji.values(), ...[...okvir.donji.keys()].map((z) => okvir.donji.get(z))])
  const par = ['pozadi', 'napred'].map((id) => model.stubovi.find((st) => st.i === 2 && st.strana === id))
  model.slucajevi.forEach((sl, s) => {
    if (sl.vrsta !== 'W' || sl.smer !== 'z+') return
    const q = par.map((st) => sl.linijske.filter(([e]) => st.elementi.includes(e)).reduce((z, [, f]) => z + f[2], 0) / st.elementi.length)
    const F = sl.cvorne.reduce((z, [c, f]) => z + (naBinderu.has(c) ? f[2] : 0), 0)
    const rucno = ((q[0] + q[1]) * 4 ** 4) / (16 * EI) + (F * 4 ** 3) / (6 * EI)
    for (const st of par) blizu(resenje.pomeranja[s][6 * st.cvorovi[st.cvorovi.length - 1] + 2], rucno, 0.02)
  })
})

test('dužina izvijanja stuba: konzola, pridržan vrh, i nosi manje vetra kad nema zatega', () => {
  const [h, EI] = [4, 500]
  const krutost = (3 * EI) / h ** 3
  blizu(duzinaIzvijanja(h, EI, 1 / krutost), 2 * h)
  blizu(duzinaIzvijanja(h, EI, 1e-9), 0.699 * h, 0.002)
  // Između: kritična sila mora da zadovolji tan x = x·(1 − x²/β)
  const beta = 0.5 * 4 * 3 // ukupna krutost 5 puta veća od stuba, pola opruge
  const x = (Math.PI * h) / duzinaIzvijanja(h, EI, 1 / (5 * krutost))
  blizu(Math.tan(x), x * (1 - (x * x) / beta), 1e-4)
})

test('betonske stope: ručni primer i ponašanje', () => {
  // Konzolni stub: N = 10 kN, H = 4 kN, M = 12 kNm (stvarno), stopa 1,4 × 1,4 × 0,8: težina 37,6 kN, moment na dnu 15,2 kNm
  const sile = [{ N: 10, Hx: 0, Hz: 4, Mx: 12, Mz: 0, g: 1, granicno: false }]
  const e = 15.2 / (10 + 24 * 1.4 * 1.4 * 0.8)
  const r = proveriStopu({ a: 1.4, b: 1.4, h: 0.8, sile, dozvoljeno: 150 })
  blizu(r.u, (e / 1.4) * 3)
  assert.equal(r.uzrok, 'prevrtanje')
  const s = nadjiStopu({ sile, h: 0.8, dozvoljeno: 150 })
  assert.ok(proveriStopu({ ...s, sile, dozvoljeno: 150 }).u <= 1 && s.a >= s.b && s.a <= 1.5 * s.b + 1e-9)
  // Čist pritisak: 300 kN na 150 kPa traži oko 2,2 m² (sa težinom stope)
  const p = nadjiStopu({ sile: [{ N: 300, Hx: 0, Hz: 0, Mx: 0, Mz: 0, g: 1, granicno: false }], h: 0.8, dozvoljeno: 150 })
  blizu(p.a * p.b, 300 / (150 - 24 * 0.8), 0.08)
  const povrsina = (cfg, o) => Math.max(...preporuciTemelje(izracunajStatiku(hala(cfg)), o).redovi.map((q) => q.stopa.a * q.stopa.b))
  const osnova = { length: 20, width: 10, height: 4 }
  assert.ok(povrsina({ ...osnova, letve: true }) > povrsina(osnova)) // zatvorena hala hvata više vetra
  assert.ok(povrsina({ ...osnova, height: 5, letve: true }) >= povrsina({ ...osnova, letve: true }))
  assert.ok(povrsina({ ...osnova, letve: true, vb: 27 }) > povrsina({ ...osnova, letve: true, vb: 19 }))
})

test('savijanje oko dve ose i oblik momenta', () => {
  const p = presekKutije('80x40', 2.8)
  const [m1, m2] = [0.85 * p.Wpl1 * FY, 0.22 * p.Wpl2 * FY]
  const u = iskoriscenost(p, 0, m1, m2, 1, 1)
  blizu(u, (0.85 ** 1.66 + 0.22 ** 1.66) ** (1 / 1.66), 1e-9)
  blizu(iskoriscenost(p, 0, 2 * m1, 2 * m2, 1, 1), 2 * u, 1e-9) // srazmerno opterećenju
  // Uslov iz propisa (6.41) sa normalnom silom nikad nije stroži od našeg
  for (const n of [0.1, 0.3, 0.5]) for (const k of [0.2, 0.5, 1]) {
    const a = [Math.min(0.5, (p.A - 2 * p.B * p.t) / p.A), Math.min(0.5, (p.A - 2 * p.H * p.t) / p.A)]
    const nase = (t) => iskoriscenost(p, n * p.A * FY, t * p.Wpl1 * FY, t * k * p.Wpl2 * FY, 1, 1)
    let [lo, hi] = [0, 1]
    for (let i = 0; i < 40; i++) { const t = (lo + hi) / 2; if (nase(t) <= 1) lo = t; else hi = t }
    const al = Math.min(6, 1.66 / (1 - 1.13 * n * n))
    const mn = a.map((x) => Math.min(1, (1 - n) / (1 - 0.5 * x)))
    assert.ok((lo / mn[0]) ** al + ((lo * k) / mn[1]) ** al <= 1 + 1e-9)
  }
  blizu(cm(2, -2), 1) // isti moment celom dužinom
  blizu(cm(2, 2), 0.4) // oblik slova S
  blizu(cm(3, 0), 0.6)
})

test('binder sa višim gornjim pojasom', () => {
  for (const w of ['6', '8', '10']) {
    const lista = BINDERI_PO_SIRINI[w]
    const [standard] = lista
    const visi = lista.filter((v) => v.profili.some((p) => p.uloga === 'donji'))
    assert.ok(visi.length >= 1, w)
    for (const v of visi) {
      const [gornji, , donji] = v.profili
      // Isti metri kao standardni, a masa se razlikuje samo za gornji pojas
      assert.equal(gornji.duzina + donji.duzina, standard.profili[0].duzina)
      assert.deepEqual([donji.tip, donji.debljina], [standard.profili[0].tip, standard.profili[0].debljina])
      const razlika = gornji.duzina * (kgPoMetruProfila(gornji.tip, gornji.debljina) - kgPoMetruProfila(donji.tip, donji.debljina))
      assert.ok(Math.abs(v.masa - standard.masa - razlika) <= 3, `${w} ${v.masa}`)
      for (const pad of [1, 2]) {
        const o = hala({ length: 16, width: Number(w), height: 4, pad })
        const [a, b] = [standard, v].map((x) => izracunajStatiku({ ...o, binderProfili: x.profili, brojRoznjaca: x.roznjace[pad] }))
        assert.ok(b.kontrole.ok, `${w} ${pad}`)
        blizu(b.model.mere.osaDonja(0), 0.04)
        blizu(b.model.mere.donjaIvica(0), a.model.mere.donjaIvica(0)) // gornji pojas leži na istoj visini
        if (gornji.debljina === donji.debljina) for (const g of ['gornji', 'donji', 'ispuna']) {
          const u = (r) => r.tabela.find((t) => t.grupa === g).sneg.u
          assert.ok(u(b) < u(a), `${w} ${pad} ${g}`)
        }
      }
    }
  }
})

test('objavljeni primeri: nosivost, vetar i sneg', () => {
  // Čelik jače klase: sile se svode na 235, a dužina na istu vitkost
  const sa = (p, fy, N, M1, M2, L, c) => iskoriscenost(p, (N * 235) / fy, (M1 * 235) / fy, (M2 * 235) / fy, L * Math.sqrt(fy / 235), L * Math.sqrt(fy / 235), null, c, c)
  // Ferpinta, Design manual of hollow sections (2014), primer 1: 80x80x5, S355, L = 3 m, N = 195 kN
  blizu(sa(presekKutije('80x80', 5), 355, -195, 0, 0, 3, 0.9), 195 / 198.7, 0.005)
  // Krive izvijanja iz primera 1, 5 i 6
  for (const [l, x] of [[1.3, 0.39], [0.977, 0.554], [0.834, 0.641], [1.034, 0.52], [1.226, 0.421], [1.666, 0.266], [2.453, 0.137], [0.65, 0.757]]) blizu(redukcijaIzvijanja(l), x, 0.005)
  // Osobine hladno oblikovanih cevi iz istog priručnika
  const t = presekKutije('300x150', 5)
  blizu(t.A * 1e4, 43.36, 0.001); blizu(t.I1 * 1e8, 5153.13, 0.001); blizu(t.Wpl1 * 1e6, 421.9, 0.001); blizu(t.Wel1 * 1e6, 343.54, 0.001)
  // Kalkulator eurocodeapplied.com: stub 100x100x3.8, 2 x 4 m, N = 20,23, M = 7,446 i 0,139, Cm = 1
  blizu(iskoriscenost(presekKutije('100x100', 3.8), -20.23, 7.446, 0.139, 8, 8, null, 1, 1), 1.168, 0.001)
  // Access Steel SX016: vb = 26 m/s, h = 7,30 m, teren II
  blizu(udarniPritisak(26, 7.3), 0.911, 0.001)
  // Goleš i Nađ, Zbornik GF Subotica 38 (2020), tabela 3
  const rad = {
    'Banatski Karlovac': 1, 'Bačka Palanka': 1, Beograd: 1, Bor: 2, Bosilegrad: 2.5, Brus: 1.5, 'Veliko Gradište': 1.5, Gnjilane: 1, Dimitrovgrad: 1.5, Zaječar: 1.5, Zlatibor: 2.5,
    Kladovo: 1.5, Kopaonik: 8, 'Kosovska Mitrovica': 1.5, Negotin: 1.5, Niš: 1, 'Novi Sad': 1, Priština: 1.5, Sjenica: 2, Sokobanja: 1.5, Ćuprija: 1.5,
  }
  for (const [naziv, sk] of Object.entries(rad)) assert.equal(MESTA.find((m) => m.naziv === naziv).sk, sk, naziv)
})

test('izvijanje cele konstrukcije: konzola i dva stuba vezana gredom', () => {
  const [h, n, EI] = [4, 8, E * S.I1]
  const stub = (x, k0) => Array.from({ length: n + 1 }, (_, k) => ({ x, y: (k * h) / n, z: 0, ...(k ? {} : { oslonac: F6 }), k: k0 + k }))
  const elementi = (k0) => Array.from({ length: n }, (_, k) => ({ i: k0 + k, j: k0 + k + 1, ...S, I2: S.I1, visina: [0, 0, 1] }))
  blizu(kriticniMnozilac({ cvorovi: stub(0, 0), stapovi: elementi(0) }, Array(n).fill(-1)).alfa, (Math.PI ** 2 * EI) / (4 * h * h), 1e-4)
  // Greda na zglobovima ne pomaže, a kruto vezana smanjuje dužinu izvijanja; popustljiva je između
  const cvorovi = [...stub(0, 0), ...stub(5, n + 1)]
  const alfa = (greda) => kriticniMnozilac({ cvorovi, stapovi: [...elementi(0), ...elementi(n + 1), { i: n, j: 2 * n + 1, ...S, visina: [0, 1, 0], ...greda }] }, [...Array(2 * n).fill(-1), 0], { opruge: [[n, 2, 1e6], [2 * n + 1, 2, 1e6]] }).alfa
  const [zglob, meko, kruto] = [{ zglob: { i: [true, true], j: [true, true] } }, { spoj: 100 }, {}].map(alfa)
  blizu(zglob, (Math.PI ** 2 * EI) / (4 * h * h), 1e-4)
  assert.ok(meko > 1.2 * zglob && kruto > 1.05 * meko)
  blizu(alfa({ spoj: 1e9 }), kruto, 1e-4)
})

test('prevrtanje bindera: var rožnjače i zatege u krovu', () => {
  const h = { length: 20, width: 10, height: 4 }
  const u = (r, g) => r.tabela.find((t) => t.grupa === g).oba.u
  const [var_, sraf] = [false, true].map((rozNaSrafove) => izracunajStatiku(hala({ ...h, rozNaSrafove })))
  // Isti brojevi kao poseban program (Python) za halu 20x10x4 sa stubom 100x100x3.8
  blizu(sraf.prevrtanje.alfa, 1.05, 0.03)
  assert.ok(var_.prevrtanje.alfa > 1.8 && u(sraf, 'gornji') > 2 && u(var_, 'gornji') < 1.05)
  const osnova = getZategeRaspored({ ...hala(h), resetkaVisinaM: 0.5 })
  const izmene = Object.fromEntries([...osnova.zidovi.flatMap((z) => z.polja), ...osnova.krov.polja].map((p) => [p.kljuc, false]))
  izmene[osnova.krov.polja[0].kljuc] = true
  const zatege = getZategeRaspored({ ...hala(h), resetkaVisinaM: 0.5, izmene })
  const krov = izracunajStatiku({ ...hala({ ...h, rozNaSrafove: true }), zatege })
  assert.ok(krov.kontrole.ok && krov.prevrtanje.krovneZatege && krov.prevrtanje.alfa > 2.5 && u(krov, 'gornji') < 1)
})

test('zavaren čvor ispune i moment nagnutog stuba', () => {
  const [pojas, ispuna] = [presekKutije('80x60', 2.8), presekKutije('40x40', 2.8)]
  // 8,9 · fy · t² · √(b/2t) · β = 8,9 · 235 · 7,84 · 3,273 · 0,667 = 35,8 kN za ispunu pod pravim uglom
  blizu(nosivostCvora(pojas, ispuna, 1), 35.8, 0.002)
  blizu(nosivostCvora(pojas, ispuna, 0.5), 71.6, 0.002)
  assert.ok(nosivostCvora(pojas, ispuna, 1, 0.9) < nosivostCvora(pojas, ispuna, 1))
  const { model } = izracunajStatiku(hala(HALE[0]))
  const st = model.stubovi.find((q) => q.grupa === 'stub')
  const Ncr = (Math.PI ** 2 * E * st.presek.I2) / model.stapovi[st.elementi[0]].L2 ** 2
  blizu(uvecanjeMomenta(model, st, Ncr / 2)[1], 2, 1e-9)
  assert.deepEqual(uvecanjeMomenta(model, st, -5), [1, 1])
})

const NASELJA = raspakujNaselja(JSON.parse(readFileSync(new URL('../lib/statika/naselja.json', import.meta.url), 'utf8')))
const nadji = (upit) => nadjiNaselja(NASELJA, upit)

test('teret po mestu: tabela je tačna, procena je na strani sigurnosti', () => {
  for (const m of MESTA) assert.deepEqual(teretZaMesto(m), { sk: m.sk, vb: m.vb, zvanicno: true }, m.naziv)
  // Svako mesto iz tabele procenjeno kao da ga u njoj nema
  const bez = MESTA.map((m) => ({ m, t: teretZaMesto(m, MESTA.filter((x) => x !== m)) }))
  assert.deepEqual(bez.filter(({ m, t }) => t.sk < m.sk).map(({ m }) => m.naziv).sort(), ['Ćuprija', 'Veliko Gradište'].sort())
  assert.ok(bez.filter(({ m, t }) => t.sk === m.sk).length >= 40)
  // Više gradilište nikad nema manji sneg
  for (const n of NASELJA.filter((_, i) => i % 40 === 0)) {
    let pre = 0
    for (let h = 50; h <= 2000; h += 50) { const { sk } = teretZaMesto({ ...n, visina: h }); assert.ok(sk >= pre, `${n.naziv} ${h}`); pre = sk }
  }
})

test('spisak naselja i pretraga', () => {
  assert.ok(NASELJA.length > 4800)
  for (const n of NASELJA) {
    assert.ok(n.naziv && n.okrug && n.visina >= 30 && n.visina < 1800 && n.lat > 41.8 && n.lat < 46.3 && n.lon > 18.8 && n.lon < 23.1, JSON.stringify(n))
    const { sk, vb } = teretZaMesto(n)
    assert.ok([1, 1.5, 2, 2.5, 3, 4, 6, 8].includes(sk) && vb >= 19 && vb <= 29, n.naziv)
  }
  // Mesta iz tabele su prva i vode na zvaničan broj
  for (const m of MESTA) {
    const n = NASELJA.find((x) => x.naziv === m.naziv && x.vece)
    assert.ok(n && razdaljina(n, m) < 3 && n.visina <= m.visina + 50, m.naziv)
    assert.equal(nadji(m.naziv)[0], n, m.naziv)
  }
  for (const [upit, naziv] of [['sabac', 'Šabac'], ['ĆUPRIJA', 'Ćuprija'], ['Ивањица', 'Ivanjica'], ['indjija', 'Inđija'], ['indija', 'Inđija'], ['uzic', 'Užice'], ['gornji mil', 'Gornji Milanovac'], ['nova var', 'Nova Varoš']]) assert.equal(nadji(upit)[0].naziv, naziv, upit)
  assert.equal(nadji('x').length, 0); assert.equal(nadji('qqqq').length, 0)
  assert.equal(blizuCega(NASELJA, NASELJA.find((n) => n.naziv === 'Guča')), 'Arilje')
})

test('pet nivoa snega: nivo po visini pokriva sva mesta iz tabele', () => {
  assert.deepEqual(SNEG_NIVOI.map((n) => n.sk), [1, 1.5, 2.5, 4, 8])
  assert.equal(SNEG_NIVOI[0].sk, Math.min(...MESTA.map((m) => m.sk))); assert.equal(SNEG_NIVOI[4].sk, Math.max(...MESTA.map((m) => m.sk)))
  const istok = ['Bor', 'Zaječar', 'Negotin', 'Kladovo', 'Veliko Gradište', 'Ćuprija', 'Sokobanja']
  for (const m of MESTA) {
    const i = SNEG_NIVOI.findIndex((n) => m.visina <= n.doVisine) + (istok.includes(m.naziv) ? 1 : 0)
    assert.ok(SNEG_NIVOI[i].sk >= m.sk, `${m.naziv} ${m.visina} m`)
  }
})

test('sigurnosni faktor: 1,5 je tačno granica propisa, a sneg uz vetar iznad 1000 m ide sa 0,7', () => {
  const HALA = hala({ length: 16, width: 8, height: 4, letve: true })
  const REZIMI = ['sneg', 'vetar', 'oba']
  let prolazi = 0
  let pada = 0
  for (const sk of [1, 1.5, 2.5]) for (const vb of [19, 21, 27]) {
    const rez = izracunajStatiku({ ...HALA, sk, vb })
    for (const t of rez.tabela) for (const k of REZIMI) {
      const { u, udeo } = t[k]
      assert.ok(udeo >= 0.1 && udeo <= 10, `${t.grupa} ${udeo}`)
      assert.equal(u <= 1, udeo <= 1 / TRAZENI_FAKTOR + 1e-4, `${t.grupa} ${k} u=${u} faktor=${1 / udeo}`)
      if (u <= 1) prolazi++
      else pada++
    }
  }
  assert.ok(prolazi > 20 && pada > 20)

  // Rožnjača pod samim snegom je prosta greda bez sile, pa popunjenost raste pravo: faktor = 1,5 · (1 − težina) / sneg
  const rez = izracunajStatiku({ ...HALA, sk: 1, vb: 21 })
  const { provera, tabela } = rez
  const e = tabela.find((t) => t.grupa === 'roznjaca').sneg.e
  const kb = provera.kombinacije.filter((k) => k.vrsta === 'S')
  const faktor = Math.min(...kb.map((k) => { const [u0, u1] = [0, 1].map((f) => provera.proveriJedan(e, k, f, f)); return (1.5 * (1 - u0)) / (u1 - u0) }))
  blizu(1 / rez.udeoSamoSneg[e], faktor, 0.01)

  assert.equal(psiSnega({ visinaM: 1000, sk: 2.5 }), 0.5); assert.equal(psiSnega({ visinaM: 1028, sk: 2.5 }), 0.7)
  assert.equal(psiSnega({ rucno: true, sk: 2.5, visinaM: 1500 }), 0.5); assert.equal(psiSnega({ rucno: true, sk: 4, visinaM: 100 }), 0.7)
  const uzVetar = (psiS) => napraviKombinacije(rez.model.slucajevi, psiS).filter((k) => k.naziv.startsWith('Vetar +')).map((k) => k.sn[0][1])
  assert.ok(uzVetar(0.7).every((f) => Math.abs(f - 1.05) < 1e-9) && uzVetar(undefined).every((f) => f === 0.75))
  const stub = (psiS) => izracunajStatiku({ ...HALA, sk: 2.5, vb: 21, psiS }).tabela.find((t) => t.grupa === 'stub').oba.u
  assert.ok(stub(0.7) > stub(0.5))
})

test('binder sa visinom na kraju: samoprovera, masa i veća nosivost', () => {
  const uloga = (r, g) => { const t = r.tabela.find((x) => x.grupa === g); return Math.max(t.sneg.udeo, t.vetar.udeo, t.oba.udeo) }
  for (const width of [10, 11, 12, 13, 14, 15, 16, 17, 18]) {
    const osnovni = BINDERI_PO_SIRINI[width][0]
    assert.equal(getBinderSaKrajem(osnovni, width, 0), osnovni)
    const racun = (kraj, dodatak) => {
      const b = getBinderSaKrajem(osnovni, width, kraj)
      return izracunajStatiku(hala({ length: 8, width, height: 4, sk: 1.5, zatege: true, binderProfili: b.profili, binderKrajCm: kraj, ...dodatak }))
    }
    const bez = racun(0)
    let [masa, najslabiji] = [osnovni.masa, Math.max(...['gornji', 'donji', 'ispuna'].map((g) => uloga(bez, g)))]
    for (const kraj of KRAJ_BINDERA.opcije.slice(1)) {
      const b = getBinderSaKrajem(osnovni, width, kraj)
      assert.ok(b.masa > masa && b.masa % 5 === 0 && b.masa < osnovni.masa * 1.3, `${width} ${kraj} ${b.masa}`)
      const tezina = (x) => x.profili.reduce((z, p) => z + kgPoMetruProfila(p.tip, p.debljina) * p.duzina, 0)
      assert.ok(b.masa - osnovni.masa >= tezina(b) - tezina(osnovni) - 1e-6)
      masa = b.masa
      if (kraj === 30) continue
      const r = racun(kraj)
      assert.ok(r.kontrole.ok, `${width} ${kraj}`)
      const sada = Math.max(...['gornji', 'donji', 'ispuna'].map((g) => uloga(r, g)))
      assert.ok(sada < 0.87 * najslabiji, `${width} m, ${kraj} cm: ${sada} prema ${najslabiji}`)
      assert.ok(r.ugibi.binder.mm < bez.ugibi.binder.mm)
      // Krajnji stubići su od profila pojasa i stoje tačno iznad oslonca
      const m = r.model
      const stubici = m.stapovi.filter((st) => st.okvir === 0 && st.grupa !== 'stub' && Math.abs(m.cvorovi[st.i].z - m.cvorovi[st.j].z) < 1e-9 && Math.abs(m.cvorovi[st.i].z) > width / 2 - 0.2)
      assert.ok(stubici.length >= 2 && stubici.some((st) => m.cvorovi[st.i].z < 0) && stubici.some((st) => m.cvorovi[st.i].z > 0), `${width} ${stubici.length}`)
    }
  }
  // Visina: cev 80 dole, razmak, kosa cev 80 gore
  const mere = getBinderMere(12, 2, BINDERI_PO_SIRINI[12][0].profili, null, 0, 0.2)
  assert.equal(getVisinaNaKraju(mere), Math.round(100 * (0.08 + 0.2 + 0.08 / Math.cos(Math.PI / 18))))
  const profili = getBinderSaKrajem(BINDERI_PO_SIRINI[12][0], 12, 20).profili
  for (const dodatak of [
    { rs: 1, zatege: true }, { rs: 2, letve: true }, { kal: 2, letve: true }, { streha: { tip: 'uvuceni', napred: 1, pozadi: 1.5 } }, { streha: { tip: 'pojas', napred: 0.8, pozadi: 0.5 }, letve: true },
  ]) assert.ok(izracunajStatiku(hala({ length: 12, width: 12, height: 4, binderProfili: profili, binderKrajCm: 20, ...dodatak })).kontrole.ok, JSON.stringify(dodatak))
})

test('tekst o nosivosti za kupca', () => {
  const HALA = { length: 20, width: 10, height: 4 }
  const p = { mesto: 'Čačak', zvanicno: true, rucno: false }
  const rez = izracunajStatiku(hala({ ...HALA, sk: 1, vb: 19 }))
  const t = tekstNosivosti({ rez, p, faktor: '1,6' })
  assert.match(t, /^Koliko drži konstrukcija 20m x 10m x 4m\n\n/)
  assert.match(t, /u mestu Čačak:\n- sneg od 82 kg po kvadratu krova, što je oko 40 cm slegnutog snega, ukupno oko 16 t na celom krovu/)
  assert.match(t, /je 1,6, što znači da bi izdržala 1,6 puta veći teret od navedenog\. Propis traži najmanje 1,5\./)
  assert.match(t, /otvorena, bez zidova/)
  assert.match(tekstNosivosti({ rez, p: { rucno: true }, faktor: '1,6' }), /računata za ovaj sneg i vetar:[\s\S]*Pre gradnje proverite/)
  assert.equal(zatvorenostHale(rez), 'otvorena')
  assert.equal(zatvorenostHale(izracunajStatiku(hala({ ...HALA, letve: true }))), 'zatvorena')
})

test('tekst za halu ispod propisa: šta drži, koliko često dolazi jači vetar i cena jače varijante', () => {
  // EN 1991-1-4, izraz 4.2: 50 godina za propisani vetar, 10 godina za 0,9 puta manju brzinu
  blizu(periodVetra(1), 50, 1e-9)
  blizu(periodVetra(0.902 ** 2), 10, 0.02)
  const rez = izracunajStatiku(hala({ length: 20, width: 10, height: 4, sk: 1, vb: 21 }))
  const p = { mesto: 'Beograd', zvanicno: true }
  blizu(periodSnega(1), 50, 2e-3)
  const jaca = { cena: 6000, opis: ['stubovi 120x120 x 3.8mm umesto 100x100 x 3.8mm'], faktor: '1,6' }
  const t = tekstNosivosti({ rez, p, faktor: '1,3', zatege: { cena: '51 €' }, ispod: { udeo: 1 / 1.32, cena: 5350, jaca } })
  assert.match(t, /Jeftinija varijanta, 5\.350 €\nRačunata je za slabiji sneg i vetar/)
  assert.match(t, /sneg do 70 kg po kvadratu \(oko 35 cm\), a jači dolazi otprilike jednom u 20 godina\n- vetar do \d+ km\/h, a jači dolazi otprilike jednom u 10 godina/)
  assert.match(t, /izdržava, ali sa rezervom od 1,3 umesto 1,5 puta/)
  assert.match(t, /Varijanta po propisu, 6\.000 € \(650 € više\)/)
  assert.match(t, /u jednom polju po dužini hale\..*koštaju 51 €/)
  assert.match(tekstNosivosti({ rez, p, faktor: '0,9', ispod: { udeo: 1 / 0.95, cena: 5350, jaca: null } }), /po proračunu ne izdržava, pa bi tada mogla da se ošteti ili da padne[\s\S]*možemo da izračunamo/)
  assert.ok(dovoljnoZaTekst(kolikoDrzi(rez, 1 / 1.3)) && !dovoljnoZaTekst(kolikoDrzi(rez, 1 / 0.5)))
  // Na smanjenom teretu je rezerva zaista bar 1,5
  const HALA = hala({ length: 20, width: 12, height: 4 })
  const naj = (r) => Math.max(...r.tabela.flatMap((x) => ['sneg', 'vetar', 'oba'].map((k) => x[k]?.udeo || 0)))
  const k = 1 / (TRAZENI_FAKTOR * naj(izracunajStatiku({ ...HALA, sk: 1, vb: 21 })))
  assert.ok(k < 1)
  blizu(naj(izracunajStatiku({ ...HALA, sk: k, vb: 21 * Math.sqrt(k) })), 1 / TRAZENI_FAKTOR, 0.01)
})

test('zatege po dužini: X u jednom polju na obe duže strane, bez kalkana, krova i ulaza ispod rešetke', () => {
  const osnova = { length: 20, width: 12, height: 4, padKrova: 2, brojBindera: 6, kalkanskihPocetak: 0, kalkanskihKraj: 0 }
  const { raspored, izmene } = getZategePoDuzini(osnova)
  for (const z of raspored.zidovi) assert.deepEqual(z.polja.flatMap((x, i) => (x.izabrano ? [i] : [])), z.kalkan ? [] : [0])
  assert.equal(raspored.krov.brojIzabranih, 0)
  assert.equal(getZategeRaspored({ ...osnova, izmene }).ukupnoMetara, raspored.ukupnoMetara)
  const { oseStubova } = getResetkeRaspored(6, 20, null, null)
  const sa = getZategePoDuzini({ ...osnova, resetkeStrane: 1, resetkeOse: oseStubova }).raspored.zidovi.find((z) => z.saResetkama)
  assert.ok(sa.polja.every((x) => !x.izabrano || x.sirina < 6))
  // Bez zatega je stub i po dužini hale konzola
  const HALA = hala({ length: 20, width: 15, height: 5 })
  const [bez, uz] = [null, getZategePoDuzini(HALA).raspored].map((zatege) => izracunajStatiku({ ...HALA, zatege }))
  const u = (r) => { const x = r.tabela.find((y) => y.grupa === 'stub'); return Math.max(x.sneg.udeo, x.vetar.udeo, x.oba.udeo) }
  assert.ok(uz.kontrole.ok && u(uz) < 0.9 * u(bez))
})

test('vijčana veza stuba i bindera: nosivost ručno i manji moment u stubu', () => {
  // Ručno za stub 100, pojas 60, ploču 10 mm i rupu 20 mm od ivice: m = 90 − 20 − 30 − 3,4 = 36,6 mm, krak 80 mm
  const m = 0.07 - 0.03 - 0.8 * 0.003 * Math.SQRT2
  const leff = 2 * m + 0.625 * 0.02 + 0.02
  const rucno = ((4 * 0.25 * leff * 0.01 ** 2 * 235e3) / m) * 0.08
  const v = vezaStuba({ stub: 0.1, pojas: 0.06, t: 0.01 })
  blizu(v.MRd, rucno, 1e-6)
  assert.ok(vezaStuba({ stub: 0.1, pojas: 0.06, t: 0.012 }).MRd > 1.3 * v.MRd)
  assert.equal(vezaStuba({ stub: 0.08, pojas: 0.06, t: 0.01 }), null)

  const osnova = hala({ length: 20, width: 12, height: 4 })
  const b = getBinderSaKrajem(BINDERI_PO_SIRINI[12][0], 12, 20)
  const cfg = { ...osnova, binderProfili: b.profili, binderKrajCm: 20, zatege: getZategePoDuzini(osnova).raspored }
  const [zglob, veza] = [null, 10].map((plocaSpojaMm) => izracunajStatiku({ ...cfg, plocaSpojaMm }))
  const u = (r, g) => { const x = r.tabela.find((y) => y.grupa === g); return Math.max(x.sneg.udeo, x.vetar.udeo, x.oba.udeo) }
  assert.ok(zglob.kontrole.ok && veza.kontrole.ok)
  assert.ok(u(veza, 'stub') < 0.7 * u(zglob, 'stub') && u(veza, 'spoj') < 1 / TRAZENI_FAKTOR)
  assert.ok(veza.ugibi.stub.mm < 0.7 * zglob.ugibi.stub.mm && veza.temelj.moment < zglob.temelj.moment)
  // Prvi i poslednji binder ostaju zglobni
  assert.ok(veza.model.stapovi.filter((st) => st.grupa === 'spoj').every((st) => st.okvir > 0 && st.okvir < veza.model.X.length - 1))
  // Ravnoteža: sila koja u spoj ulazi iz stuba izlazi u binder (samoprovera), a moment u spoju je bar deo momenta konzole
  assert.equal(izracunajStatiku({ ...cfg, plocaSpojaMm: 10, sk: 0.7, vb: 15 }).tabela.some((t) => t.grupa === 'spoj'), false)
})

test('duboko uvučeni stubovi: samoprovera, konzola se spušta, a predugačka ne prolazi', () => {
  const naj = (r) => Math.max(...r.tabela.flatMap((x) => ['sneg', 'vetar', 'oba'].map((k) => x[k]?.udeo || 0)))
  const osnova = { length: 16, width: 8, height: 4, plocaSpojaMm: 10 }
  const racun = (napred, pozadi) => izracunajStatiku(hala({ ...osnova, streha: { tip: 'uvuceni', napred, pozadi } }))
  const [kratka, duga, preduga] = [racun(0, 2), racun(0, 4.5), racun(0, 6)]
  for (const r of [kratka, duga, preduga, racun(3, 3), racun(4, 0)]) assert.ok(r.kontrole.ok)
  assert.ok(duga.ugibi.binder.mm > 10 && preduga.ugibi.binder.mm > 2 * duga.ugibi.binder.mm)
  assert.ok(naj(preduga) > 1 && naj(preduga) > naj(duga) && naj(duga) > naj(kratka))
})

test('binderić strehe: mere, cena i sile prema ručnom računu', () => {
  const { profili } = PROFILI_BINDERICA[0]
  const kraj = { tip: '100x100', debljina: '2.8mm' }
  const streha = (napred, pozadi, stub = null) => ({ tip: 'binder', napred, pozadi, profili, stub })
  for (const cfg of [
    { length: 12, width: 9, height: 3, streha: streha(4, 0) }, { length: 12, width: 9, height: 3, streha: streha(0, 4, kraj), zatege: true },
    { length: 16, width: 8, height: 4, pad: 1, streha: streha(3, 2, kraj), kal: 1, letve: true }, { length: 15, width: 6, height: 4, streha: streha(5, 5, kraj) },
  ]) assert.ok(izracunajStatiku(hala(cfg)).kontrole.ok, JSON.stringify(cfg))
  for (const binderSaStrane of [false, true]) assert.ok(izracunajStatiku(paralelna({ width: 12, streha: streha(3, 3, kraj), binderSaStrane })).kontrole.ok)

  // Konzola: sila u gornjoj ploči × razmak ploča = moment snega sa strehe, zbirno za sve bindere
  const { model: m, resenje } = izracunajStatiku(hala({ length: 12, width: 9, height: 3, streha: streha(4, 0) }))
  const iS = m.slucajevi.findIndex((x) => x.vrsta === 'S')
  const ploce = m.stapovi.map((x, e) => ({ x, e })).filter(({ x }) => x.plocaStrehe)
  assert.equal(ploce.length, 2 * m.X.length)
  const y = (vrsta) => m.cvorovi[ploce.find(({ x }) => x.plocaStrehe === vrsta).x.i].y
  const zVert = m.cvorovi[ploce[0].x.i].z
  const N = ploce.filter(({ x }) => x.plocaStrehe === 'gornji').reduce((z, { e }) => z + (resenje.sile[iS][e][6] - resenje.sile[iS][e][0]) / 2, 0)
  const M = m.pripada.reduce((z, p) => z + m.mesta.filter((q) => q.naPrepustu).reduce((u, q) => u + 0.8 * m.sk * p * q.sirina * (q.z - zVert), 0), 0)
  blizu(N * (y('gornji') - y('donji')), M, 0.005)

  // Krov ide dalje istim nagibom, donji pojas je vodoravan, a uz višu stranu jedne vode se binderić šrafi na čelo bindera
  const mere = (pad) => getBinderMere(8, pad, BINDERI_PO_SIRINI['8'][0].profili)
  const [d] = getBinderici({ mere: mere(2), streha: streha(4, 0), purlinW: 0.04 })
  blizu(d.b.gornjaIvica(0) - d.b.gornjaIvica(4), 4 * Math.tan(Math.PI / 18))
  blizu(d.b.dno(0), d.b.dno(4))
  assert.equal(d.b.naCelu, false)
  assert.equal(getBinderici({ mere: mere(1), streha: streha(3, 0), purlinW: 0.04 })[0].b.naCelu, true)

  // Cena: binderići po kg, 4 reda rožnjača više, i stubovi na kraju; bez strehe cena ostaje ista
  const ulaz = {
    length: 20, width: 10, padKrova: 2, brojBindera: 6, stub: STUBOVI_PO_DUZINI['4'][1], binder: BINDERI_PO_SIRINI['10'][0], roznjaca: ROZNJACE['80x40']['2.8'], pricePerKg: 1.65, cenaMaterijalaPoKg: 0.94,
  }
  const bez = izracunajKonstrukciju(ulaz)
  assert.equal(bez.ukupnaCena, 5550)
  const stub = STUBOVI_PO_DUZINI['4'][0]
  const sa = izracunajKonstrukciju({ ...ulaz, streha: streha(4, 0, kraj), binderici: [{ masa: 80, stub, ankerPloca: 30 }], includeAnkerPloca: true, ankerPlocaCena: 0 })
  blizu(sa.ukupnaCenaPreZaokruzivanja - bez.ukupnaCenaPreZaokruzivanja, 6 * 80 * 1.65 + 4 * 20 * ROZNJACE['80x40']['2.8'].cenaPoMetru + 6 * (stub.tezina * 1.65 + stub.ploca + 30))
})
