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

  const ankerSrafCena = ankerSrafData?.cena || 0
  const ukupnaCenaAnkerPloca = includeAnkerPloca ? ankerPlocaCena * brojStubovaObicnih + ankerPlocaCenaR * brojStubovaUzResetke : 0
  const ukupnaCenaAnkerSraf = includeAnkerSraf ? ankerSrafCena * brojStubovaObicnih + ankerSrafCenaR * brojStubovaUzResetke : 0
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

  const ukupnaTezina = ukupnaTezinaStubova + ukupnaTezinaBindera + ukupnaTezinaRoznjaca + ukupnaTezinaResetki
  const ukupnaCenaPreZaokruzivanja = ukupnaCenaStubova + ukupnaCenaBindera + ukupnaCenaRoznjaca + ukupnaCenaResetki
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
