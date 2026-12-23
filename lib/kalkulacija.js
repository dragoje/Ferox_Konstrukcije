// Čista računica kalkulatora: bez React-a i bez importa, da može da se testira samostalno.

// Uvek zaokružuje na višu pedeseticu (npr. 5.201 → 5.250, 5.250 → 5.250)
export const roundUpTo50 = (value) => {
  const amount = Math.round((Number(value) || 0) * 100) / 100
  if (amount <= 0) return 0
  return Math.ceil(amount / 50) * 50
}

// Dužina stuba (ključ u STUBOVI_PO_DUZINI) na osnovu visine hale
export const getStubLengthFromShedHeight = (shedHeight) => {
  if (shedHeight <= 2.5) return '2.5'
  if (shedHeight <= 3) return '3'
  if (shedHeight <= 4) return '4'
  if (shedHeight <= 4.5) return '4.5'
  if (shedHeight <= 5) return '5'
  return '6'
}

// Kategorija širine (ključ u BINDERI_PO_SIRINI)
export const getWidthCategory = (shedWidth) => {
  if (shedWidth < 6) return '5'
  if (shedWidth < 7) return '6'
  if (shedWidth < 8) return '7'
  if (shedWidth < 9) return '8'
  if (shedWidth < 10) return '9'
  if (shedWidth < 12) return '10'
  if (shedWidth < 14) return '12'
  if (shedWidth < 16) return '14'
  return '16'
}

// Predloženi stub: onaj sa predlozeno: true, inače druga opcija (ili prva ako je samo jedna)
export const getSuggestedStubIndex = (stubovi) => {
  const idx = stubovi.findIndex((s) => s.predlozeno)
  if (idx >= 0) return idx
  return stubovi.length > 1 ? 1 : 0
}

// Predloženi tip rožnjače na osnovu razmaka između stubova
export const getSuggestedTipRoznjace = (razmak) => {
  if (razmak <= 3) return '60x40'
  if (razmak <= 4) return '80x40'
  return '100x50'
}

export const getSuggestedBrojBindera = (length) => Math.max(2, Math.ceil(length / 4) + 1)

// Masa kutijastog profila po metru: "80x60" + "2.8mm" → (2·t·(a+b) − 4·t²) × 0,00785
export const kgPoMetruProfila = (tip, debljina) => {
  const [a, b] = String(tip).split('x').map(Number)
  const t = parseFloat(debljina)
  if (!a || !t) return 0
  return (2 * t * (a + (b || a)) - 4 * t * t) * 0.00785
}

/**
 * Geometrija rešetke (isti proračun koristi i 3D prikaz):
 * pojasevi gore i dole, krajnje vertikale i cik-cak dijagonale pod ~45° (širina polja ≈ razmak osa pojaseva).
 * visinaCm je spoljna visina rešetke, pojasVisinaM visina profila pojasa.
 */
export function getResetkaGeometrija(duzina, visinaCm, pojasVisinaM = 0.08) {
  const osovinskaVisina = Math.max(0.1, visinaCm / 100 - pojasVisinaM)
  const brojPanela = Math.max(2, Math.round(duzina / osovinskaVisina))
  const panel = duzina / brojPanela
  const dijagonala = Math.hypot(panel, osovinskaVisina)
  const duzinaIspune = brojPanela * dijagonala + 2 * osovinskaVisina
  return { osovinskaVisina, brojPanela, panel, dijagonala, duzinaIspune }
}

// Masa jedne rešetke: 2 pojasa + ispuna, +5 % za spojeve i ploče, zaokruženo naviše na kg
export function getMasaResetke(resetka, duzina, visinaCm) {
  if (!resetka || !(duzina > 0)) return 0
  const pojas = resetka.profili.find((p) => p.uloga === 'pojasevi') || resetka.profili[0]
  const ispuna = resetka.profili.find((p) => p.uloga === 'ispuna') || resetka.profili[1] || pojas
  const pojasVisinaM = (Number(String(pojas.tip).split('x')[0]) || 80) / 1000
  const { duzinaIspune } = getResetkaGeometrija(duzina, visinaCm, pojasVisinaM)
  const masa = 2 * duzina * kgPoMetruProfila(pojas.tip, pojas.debljina) + duzinaIspune * kgPoMetruProfila(ispuna.tip, ispuna.debljina)
  return Math.ceil(Math.round(masa * 1.05 * 1000) / 1000)
}

// Deli `brojPolja` na `brojResetki` delova što ravnomernije; duži delovi idu simetrično od krajeva
function rasporediPolja(brojPolja, brojResetki) {
  const q = Math.floor(brojPolja / brojResetki)
  let ostatak = brojPolja % brojResetki
  const polja = Array(brojResetki).fill(q)
  if (ostatak % 2 === 1 && brojResetki % 2 === 1) {
    polja[(brojResetki - 1) / 2] += 1
    ostatak -= 1
  }
  let i = 0
  while (ostatak >= 2) {
    polja[i] += 1
    polja[brojResetki - 1 - i] += 1
    ostatak -= 2
    i += 1
  }
  if (ostatak === 1) polja[i] += 1
  return polja
}

/**
 * Moguće podele jedne duže strane na rešetke. Svaka rešetka pokriva bar 2 polja (inače ne uklanja nijedan stub),
 * a duže od maxDuzina m se ne nude (osim ako nema druge mogućnosti).
 * Primer: 24 m, 7 bindera (6 polja po 4 m) → 2 × 12 m ili 3 × 8 m.
 */
export function getResetkeOpcije(brojBindera, length, maxDuzina = 16) {
  const brojPolja = Math.max(0, brojBindera - 1)
  if (brojPolja < 2) return []
  const razmak = length / brojPolja
  const sve = []
  for (let n = 1; n <= Math.floor(brojPolja / 2); n++) {
    const polja = rasporediPolja(brojPolja, n)
    const oseStubova = [0]
    for (const k of polja) oseStubova.push(oseStubova[oseStubova.length - 1] + k)
    sve.push({ broj: n, polja, duzine: polja.map((k) => k * razmak), oseStubova })
  }
  const kratke = sve.filter((o) => Math.max(...o.duzine) <= maxDuzina + 1e-9)
  return kratke.length > 0 ? kratke : [sve[sve.length - 1]]
}

// Izabrana podela: traženi broj rešetki po strani; null ili nedostupno → najbliža opcija (podrazumevano najviše rešetki)
export function getResetkeRaspored(brojBindera, length, brojPoStrani = null, maxDuzina = 16) {
  const opcije = getResetkeOpcije(brojBindera, length, maxDuzina)
  if (opcije.length === 0) return { broj: 0, polja: [], duzine: [], oseStubova: [] }
  if (brojPoStrani == null) return opcije[opcije.length - 1]
  return opcije.reduce((best, o) => (Math.abs(o.broj - brojPoStrani) < Math.abs(best.broj - brojPoStrani) ? o : best))
}

// Predlog za stubove uz rešetke: prvi jači od izabranog glavnog stuba (nose više opterećenja)
export const getSuggestedStubUzResetkeIndex = (stubovi, glavniIndex) =>
  Math.max(0, Math.min(glavniIndex + 1, stubovi.length - 1))

// Nagib krova u stepenima po broju voda (isti koristi i 3D prikaz)
export const PAD_KROVA_STEPENI = { 1: 8.5, 2: 10 }

// Koliko se krov diže iznad visine stubova (m)
export const getVisinaKrova = (width, padKrova) =>
  (padKrova === 1 ? width : width / 2) * Math.tan((PAD_KROVA_STEPENI[padKrova] * Math.PI) / 180)

/*
 * PROVERA NA VETAR za letve i kalkanske stubove (samo za predlog profila, ne zamenjuje statički proračun)
 *   opterećenje 0,6 kN/m² (karakteristično, pritisak + unutrašnji podpritisak), prosta greda između oslonaca
 *   uslovi: 1,5 · M ≤ W · 235 MPa  i  ugib ≤ L/150; profil stoji "na kant" (veća mera upravno na zid)
 */
export const VETAR_KN_M2 = 0.6

export function izdrziVetar(tip, debljina, raspon, traka) {
  const [h, b] = String(tip).split('x').map(Number)
  const t = parseFloat(debljina)
  const sirina = b || h
  const inercija = (0.95 * (sirina * h ** 3 - (sirina - 2 * t) * (h - 2 * t) ** 3)) / 12 // mm⁴, −5 % za zaobljene ivice
  const otporniMoment = inercija / (h / 2)
  const w = VETAR_KN_M2 * traka // kN/m = N/mm
  const L = raspon * 1000
  const napon = (1.5 * w * L * L) / 8 / otporniMoment
  const ugib = (5 * w * L ** 4) / (384 * 210000 * inercija)
  return napon <= 235 && ugib <= L / 150
}

// --- Kalkanski stubovi: između ugaonih stubova na čelu hale, do donjeg pojasa bindera ---
// Predlog: razmak najviše 4 m
export const getSuggestedBrojKalkanskih = (width) => Math.max(1, Math.ceil(width / 4) - 1)

export const getSuggestedStubKalkanIndex = (stubovi, height, razmak) => {
  const idx = stubovi.findIndex((s) => izdrziVetar(s.tip, s.debljina, height, razmak))
  return idx >= 0 ? idx : Math.max(0, stubovi.length - 1)
}

// --- Letve za oblogu zidova (horizontalne; panel ili lim ide uspravno) ---
// Najveći razmak redova po visini. Panel 5 cm: tablice proizvođača na 2,5 m daju ≥ 0,9 kN/m² i na odizanje.
// Lim T18–T20 od 0,5 mm: oko 1 m.
export const OBLOGE = {
  panel: { naziv: 'panel', maxRazmak: 2.5 },
  lim: { naziv: 'lim', maxRazmak: 1.25 },
}
export const MAX_RASPON_LETVE = 6 // m, dužina šipke
// Odmak prvog reda od poda i poslednjeg od vrha zida (cm)
export const ODMAK_LETVI = { min: 0, max: 50, korak: 5, podrazumevan: 20 }

export const getSuggestedBrojRedova = (height, obloga) => Math.max(2, Math.ceil(height / OBLOGE[obloga].maxRazmak - 1e-9) + 1)

/**
 * Raspored letvi po zidovima.
 * Zidovi: napred i pozadi (duže strane), pocetak (osa 1) i kraj (poslednja osa). Kod jedne vode viša strana je napred.
 * Polje zida je prostor između dva susedna stuba. `izmene` = { [ključ polja]: true (zatvoreno) | false (otvoreno) };
 * ključ sadrži broj polja, pa se izbor sam poništi kad se promeni raspored stubova.
 * Podrazumevano su sva polja zatvorena, osim na strani sa rešetkama (ona se obično ostavlja otvorena).
 *
 * Duže strane: letve idu sa spoljne strane stubova, prvi red je `odmak` od poda, poslednji `odmak` ispod vrha stuba.
 * Viša strana kod jedne vode ide do vrha krova, pa ima još red ispod vrha (i međured ako treba);
 * iznad vrata na toj strani ostaju redovi od vrha stuba naviše.
 * Kalkani: letve su između stubova, u ravni sa spoljnom stranom, a gore se obloga hvata za binder.
 * Zato kalkan nema poslednji red ni letve iznad stubova, a otvoreno polje je prazno do bindera.
 * Segmenti su u koordinatama zida: t duž zida (napred/pozadi od ose 1, kalkani od zadnje strane), y od ploče.
 */
export function getLetveRaspored({
  length, width, height, padKrova, brojBindera, brojRedova,
  odmak = ODMAK_LETVI.podrazumevan / 100, maxRazmak = 2.5, resetkeStrane = 0, resetkeOse = null, kalkanskihPocetak = 0, kalkanskihKraj = 0, izmene = {},
}) {
  const imaResetke = resetkeStrane > 0 && Array.isArray(resetkeOse) && resetkeOse.length > 1
  const razmakOsa = length / Math.max(1, brojBindera - 1)
  const sveOse = Array.from({ length: Math.max(2, brojBindera) }, (_, i) => i)
  const ravnomerno = (duzina, delova) => Array.from({ length: delova + 1 }, (_, i) => (i * duzina) / delova)
  const visinaKrova = getVisinaKrova(width, padKrova)
  const saResetkama = { napred: imaResetke, pozadi: imaResetke && resetkeStrane >= 2 }
  const strana = (id) => (saResetkama[id] ? resetkeOse : sveOse).map((i) => i * razmakOsa)

  const opis = [
    { id: 'napred', naziv: 'Prednja strana', duzina: length, oslonci: strana('napred'), visa: padKrova === 1 },
    { id: 'pozadi', naziv: 'Zadnja strana', duzina: length, oslonci: strana('pozadi') },
    { id: 'pocetak', naziv: 'Kalkan na početku', duzina: width, oslonci: ravnomerno(width, kalkanskihPocetak + 1), kalkan: true },
    { id: 'kraj', naziv: 'Kalkan na kraju', duzina: width, oslonci: ravnomerno(width, kalkanskihKraj + 1), kalkan: true },
  ]

  const n = Math.max(2, brojRedova)
  const razmak = (height - 2 * odmak) / (n - 1)
  const redovi = Array.from({ length: n }, (_, k) => odmak + k * razmak)
  const delovaGore = Math.max(1, Math.ceil(visinaKrova / maxRazmak - 1e-9))

  const zidovi = opis.map((zid) => {
    const brojPolja = zid.oslonci.length - 1
    const polja = zid.oslonci.slice(1).map((kraj, i) => {
      const kljuc = `${zid.id}:${brojPolja}:${i}`
      return { kljuc, od: zid.oslonci[i], do: kraj, sirina: kraj - zid.oslonci[i], zatvoreno: izmene[kljuc] ?? !saResetkama[zid.id] }
    })
    const imaZatvorenih = polja.some((p) => p.zatvoreno)
    const segmenti = []
    for (const p of polja) {
      const dodaj = (y) => segmenti.push({ t1: p.od, t2: p.do, y })
      if (p.zatvoreno) (zid.kalkan ? redovi.slice(0, -1) : redovi).forEach(dodaj)
      else if (imaZatvorenih && zid.visa) dodaj(redovi[n - 1])
      if (imaZatvorenih && zid.visa) {
        for (let j = 1; j <= delovaGore; j++) dodaj(redovi[n - 1] + (j * visinaKrova) / delovaGore)
      }
    }
    // Rasponi letvi do visine stubova: otvoreno polje se računa samo ako iznad njega ide letva
    const noseca = polja.filter((p) => p.zatvoreno || (imaZatvorenih && zid.visa))
    return {
      id: zid.id, naziv: zid.naziv, kalkan: Boolean(zid.kalkan), saResetkama: Boolean(saResetkama[zid.id]), duzina: zid.duzina, polja, segmenti,
      brojZatvorenih: polja.filter((p) => p.zatvoreno).length,
      maxRaspon: noseca.reduce((m, p) => Math.max(m, p.sirina), 0),
    }
  })

  const metara = zidovi.reduce((sum, z) => sum + z.segmenti.reduce((a, g) => a + g.t2 - g.t1, 0), 0)
  // Zidovi sa predugačkim rasponom traže dodatne stubove, pa ne određuju profil letvi
  const rasponi = zidovi.map((z) => z.maxRaspon).filter((x) => x > 0 && x <= MAX_RASPON_LETVE + 1e-9)
  return {
    zidovi,
    brojRedova: n,
    razmak,
    traka: razmak + odmak / 2, // širina zida koju nosi srednji red (na kalkanu je do bindera malo više)
    ukupnoMetara: Math.ceil(metara - 1e-6),
    maxRaspon: rasponi.length ? Math.max(...rasponi) : MAX_RASPON_LETVE,
    predugackiZidovi: zidovi.filter((z) => z.maxRaspon > MAX_RASPON_LETVE + 1e-9),
  }
}

// Najlakši profil koji nosi letvu za dati raspon i razmak redova; raspon preko dužine šipke se ne uzima u obzir
export const getSuggestedTipLetve = (tipovi, raspon, traka) =>
  tipovi.find((tip) => izdrziVetar(tip, '2.8mm', Math.min(raspon, MAX_RASPON_LETVE), traka)) || tipovi[tipovi.length - 1]

/**
 * stub: element iz STUBOVI_PO_DUZINI, binder: varijanta iz BINDERI_PO_SIRINI,
 * roznjaca: ROZNJACE[tip]['2.8'], ankerSrafData: element iz ANKER_SRAFO_CENA
 * stubUzResetke (+ njegove cene ankera): stub za stranu sa rešetkama; bez njega važi isti kao ostali
 */
export function izracunajKonstrukciju({
  length,
  width,
  padKrova,
  brojBindera,
  stub,
  binder,
  roznjaca,
  pricePerKg,
  cenaMaterijalaPoKg,
  ankerPlocaCena = 0,
  ankerSrafData = null,
  includeAnkerPloca = false,
  includeAnkerSraf = false,
  ukljuciOtpad = true, // otpad stubova (dodatnaTezina) po nabavnoj ceni gvožđa
  resetka = null, // varijanta iz RESETKE
  resetkeStrane = 0, // 0, 1 ili 2 duže strane sa rešetkama umesto stubova
  brojResetkiPoStrani = null, // null = najviše rešetki (najkraće)
  resetkaVisinaCm = 50,
  stubUzResetke = null,
  ankerPlocaCenaUzResetke = null,
  ankerSrafDataUzResetke = null,
  brojKalkanskih = 0, // ukupno na oba kalkana
  stubKalkan = null,
  ankerPlocaCenaKalkan = 0,
  ankerSrafDataKalkan = null,
  letva = null, // ROZNJACE[tip]['2.8']
  letveMetara = 0,
  cenaLetviPoKg = 0,
  letveUCeni = false, // podrazumevano se samo ispisuje količina
}) {
  const raspored = resetkeStrane > 0 && resetka ? getResetkeRaspored(brojBindera, length, brojResetkiPoStrani) : null
  const straneSaResetkama = raspored && raspored.duzine.length > 0 ? resetkeStrane : 0
  const brojStubovaUzResetke = straneSaResetkama * (straneSaResetkama > 0 ? raspored.oseStubova.length : 0)
  const brojStubovaObicnih = (2 - straneSaResetkama) * brojBindera
  const brojStubova = brojStubovaObicnih + brojStubovaUzResetke
  const povrsinaHale = length * width

  // Rešetkasti nosači: masa iz geometrije (dužina, visina, profili), po ceni po kg (kao binderi)
  const resetkeDuzine = straneSaResetkama > 0 ? raspored.duzine : []
  const resetkeMase = resetkeDuzine.map((d) => getMasaResetke(resetka, d, resetkaVisinaCm))
  const brojResetki = straneSaResetkama * resetkeDuzine.length
  const ukupnaDuzinaResetki = straneSaResetkama * resetkeDuzine.reduce((a, b) => a + b, 0)
  const ukupnaTezinaResetki = straneSaResetkama * resetkeMase.reduce((a, b) => a + b, 0)
  const ukupnaCenaResetki = ukupnaTezinaResetki * pricePerKg

  if (!stub) {
    return {
      brojBindera: 0, brojStubova: 0, tezinaStuba: 0, ukupnaTezinaStubova: 0, cenaPloca: 0,
      ankerPlocaCena: 0, ukupnaCenaAnkerPloca: 0, ankerSrafCena: 0, ankerSrafData: null,
      ukupnaCenaAnkerSraf: 0, ukupnaCenaAnkera: 0, ukupnaCenaStubovaBezAnkera: 0, ukupnaCenaStubova: 0,
      brojRoznjacaPoBinderu: 0, ukupanBrojRoznjaca: 0, tezinaBindera: 0, ukupnaTezinaBindera: 0,
      ukupnaCenaBindera: 0, cenaRoznjace: 0, tezinaRoznjace: 0, ukupnaCenaRoznjaca: 0,
      ukupnaTezinaRoznjaca: 0, ukupnaTezina: 0, ukupnaCenaPreZaokruzivanja: 0, ukupnaCena: 0,
      straneSaResetkama: 0, resetkeDuzine: [], resetkeMase: [], resetkeOseStubova: null, brojResetki: 0,
      ukupnaDuzinaResetki: 0, ukupnaTezinaResetki: 0, ukupnaCenaResetki: 0, povrsinaHale, cenaPoMetru: 0,
      brojStubovaObicnih: 0, brojStubovaUzResetke: 0, tezinaStubaUzResetke: 0,
      brojKalkanskih: 0, tezinaKalkanskog: 0, ukupnaTezinaKalkanskih: 0, ukupnaCenaKalkanskih: 0, brojAnkerisanih: 0,
      letveMetara: 0, letveSipki: 0, ukupnaTezinaLetvi: 0, ukupnaCenaLetvi: 0,
    }
  }

  // Stubovi: osnovna težina po punoj ceni, otpad (ako je uključen) po nabavnoj ceni, plus ploča
  const otpadStuba = (s) => (ukljuciOtpad ? s.dodatnaTezina || 0 : 0)
  const cenaStuba = (s) => s.tezina * pricePerKg + otpadStuba(s) * cenaMaterijalaPoKg + s.ploca
  const dodatnaTezina = otpadStuba(stub)
  const tezinaStuba = stub.tezina + dodatnaTezina
  const cenaPloca = stub.ploca
  const cenaJednogStuba = cenaStuba(stub)

  // Stubovi uz rešetke (na strani sa rešetkama) mogu biti jačeg profila, sa svojim cenama ankera
  const stubR = stubUzResetke || stub
  const tezinaStubaUzResetke = stubR.tezina + otpadStuba(stubR)
  const ankerPlocaCenaR = stubUzResetke ? (ankerPlocaCenaUzResetke ?? ankerPlocaCena) : ankerPlocaCena
  const ankerSrafCenaR = (stubUzResetke ? ankerSrafDataUzResetke : ankerSrafData)?.cena || 0

  // Kalkanski stubovi: ista računica kao ostali stubovi, svoj profil
  const kalkanskih = stubKalkan ? brojKalkanskih : 0
  const tezinaKalkanskog = stubKalkan ? stubKalkan.tezina + otpadStuba(stubKalkan) : 0
  const ukupnaTezinaKalkanskih = kalkanskih * tezinaKalkanskog
  const ukupnaCenaKalkanskih = kalkanskih > 0 ? kalkanskih * cenaStuba(stubKalkan) : 0

  // Letve za oblogu: profili se samo očiste i ofarbaju, pa idu po svojoj ceni po kg (masa iz cenovnika rožnjača)
  const ukupnaTezinaLetvi = letveMetara * (letva?.masa || 0)
  const ukupnaCenaLetvi = ukupnaTezinaLetvi * cenaLetviPoKg

  const ankerSrafCena = ankerSrafData?.cena || 0
  const ukupnaCenaAnkerPloca = includeAnkerPloca ? ankerPlocaCena * brojStubovaObicnih + ankerPlocaCenaR * brojStubovaUzResetke + ankerPlocaCenaKalkan * kalkanskih : 0
  const ukupnaCenaAnkerSraf = includeAnkerSraf ? ankerSrafCena * brojStubovaObicnih + ankerSrafCenaR * brojStubovaUzResetke + (ankerSrafDataKalkan?.cena || 0) * kalkanskih : 0
  const ukupnaCenaAnkera = ukupnaCenaAnkerPloca + ukupnaCenaAnkerSraf

  const ukupnaCenaStubovaBezAnkera = brojStubovaObicnih * cenaJednogStuba + brojStubovaUzResetke * cenaStuba(stubR)
  const ukupnaCenaStubova = ukupnaCenaStubovaBezAnkera + ukupnaCenaAnkera
  const ukupnaTezinaStubova = tezinaStuba * brojStubovaObicnih + tezinaStubaUzResetke * brojStubovaUzResetke

  // Binderi
  const tezinaBindera = binder?.masa || 0
  const ukupnaCenaBindera = tezinaBindera * pricePerKg * brojBindera
  const ukupnaTezinaBindera = tezinaBindera * brojBindera

  // Rožnjače: broj po binderu × dužina hale = ukupno metara
  const brojRoznjacaPoBinderu = binder?.roznjace?.[padKrova.toString()] || 0
  const ukupanBrojRoznjaca = brojRoznjacaPoBinderu * length
  const cenaRoznjace = roznjaca?.cenaPoMetru || 0
  const tezinaRoznjace = roznjaca?.masa || 0
  const ukupnaCenaRoznjaca = cenaRoznjace * ukupanBrojRoznjaca
  const ukupnaTezinaRoznjaca = tezinaRoznjace * ukupanBrojRoznjaca

  const ukupnaTezina = ukupnaTezinaStubova + ukupnaTezinaBindera + ukupnaTezinaRoznjaca + ukupnaTezinaResetki + ukupnaTezinaKalkanskih + (letveUCeni ? ukupnaTezinaLetvi : 0)
  const ukupnaCenaPreZaokruzivanja = ukupnaCenaStubova + ukupnaCenaBindera + ukupnaCenaRoznjaca + ukupnaCenaResetki + ukupnaCenaKalkanskih + (letveUCeni ? ukupnaCenaLetvi : 0)
  const ukupnaCena = roundUpTo50(ukupnaCenaPreZaokruzivanja)

  return {
    brojBindera,
    brojStubova,
    tezinaStuba,
    ukupnaTezinaStubova,
    cenaPloca,
    ankerPlocaCena,
    ukupnaCenaAnkerPloca,
    ankerSrafCena,
    ankerSrafData,
    ukupnaCenaAnkerSraf,
    ukupnaCenaAnkera,
    ukupnaCenaStubovaBezAnkera,
    ukupnaCenaStubova, // sa ankerima
    brojRoznjacaPoBinderu,
    ukupanBrojRoznjaca,
    tezinaBindera,
    ukupnaTezinaBindera,
    ukupnaCenaBindera,
    cenaRoznjace,
    tezinaRoznjace,
    ukupnaCenaRoznjaca,
    ukupnaTezinaRoznjaca,
    brojStubovaObicnih,
    brojStubovaUzResetke,
    tezinaStubaUzResetke,
    brojKalkanskih: kalkanskih, // nisu u brojStubova
    tezinaKalkanskog,
    ukupnaTezinaKalkanskih,
    ukupnaCenaKalkanskih, // bez ankera (ankeri su u ukupnaCenaAnkera)
    brojAnkerisanih: brojStubova + kalkanskih,
    letveMetara,
    letveSipki: Math.ceil(letveMetara / MAX_RASPON_LETVE), // šipke od 6 m, bez otpada od sečenja
    ukupnaTezinaLetvi,
    ukupnaCenaLetvi,
    straneSaResetkama,
    resetkeDuzine, // dužine rešetki na jednoj strani (m)
    resetkeMase, // mase tih rešetki (kg po komadu)
    resetkeOseStubova: straneSaResetkama > 0 ? raspored.oseStubova : null, // ose sa stubovima na strani sa rešetkama
    brojResetki,
    ukupnaDuzinaResetki,
    ukupnaTezinaResetki,
    ukupnaCenaResetki,
    ukupnaTezina,
    ukupnaCenaPreZaokruzivanja,
    ukupnaCena,
    povrsinaHale,
    cenaPoMetru: ukupnaCena / povrsinaHale,
  }
}
