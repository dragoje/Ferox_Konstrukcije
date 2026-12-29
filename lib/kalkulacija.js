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

/**
 * Stub istog profila za proizvoljnu dužinu (viša strana i kalkani uz paralelnu rešetku). Do 6 m važi cenovnik;
 * preko 6 m šipka se nastavlja: masa = dužina × kg/m × 1,05, a ostatak do pola šipke je otpad.
 */
export function getStubZaDuzinu(stub, duzina, katalog) {
  if (!stub) return null
  if (duzina <= 6) {
    const kljuc = getStubLengthFromShedHeight(duzina)
    const isti = (katalog[kljuc] || []).find((s) => s.tip === stub.tip && s.debljina === stub.debljina)
    if (isti) return { ...isti, duzina }
    const L = Math.max(3, Number(kljuc))
    const tezina = Math.ceil(kgPoMetruProfila(stub.tip, stub.debljina) * L * 1.05)
    const otpad = { 4.5: tezina / 3, 5: tezina / 5 }[kljuc]
    return { tip: stub.tip, debljina: stub.debljina, tezina, ...(otpad ? { dodatnaTezina: Math.round(otpad) } : {}), ploca: stub.ploca, duzina }
  }
  const kg = kgPoMetruProfila(stub.tip, stub.debljina)
  return {
    tip: stub.tip, debljina: stub.debljina, tezina: Math.ceil(kg * duzina * 1.05), dodatnaTezina: Math.round(kg * (Math.ceil(duzina / 3) * 3 - duzina)),
    ploca: stub.ploca, duzina, nastavljen: true,
  }
}

/** Izbor profila za stub date dužine: cenovnik, a preko 6 m profili od 6 m preračunati na tu dužinu */
export const getStuboviZaDuzinu = (duzina, katalog) => (duzina <= 6
  ? katalog[getStubLengthFromShedHeight(duzina)] || []
  : (katalog['6'] || []).map((s) => ({ ...getStubZaDuzinu(s, duzina, katalog), predlozeno: s.predlozeno })))

/**
 * Visine stubova uz paralelnu rešetku (m): niža strana je `height`, a viša je duža za pad krova. naKalkanu(t) je visina kalkanskog
 * stuba na t metara od niže strane. dodatak: kad je rešetka zakačena sa strane, stub ide do gornjeg pojasa, za toliko više. `profil` je širina stuba: vrh je ispod najniže tačke kosog pojasa nad njim.
 */
export function getVisineParalelne({ width, height, streha = null, profil = 0.1, dodatak = 0 }) {
  const tan = Math.tan((PAD_KROVA_STEPENI[1] * Math.PI) / 180)
  const sirina = getSirinaIzmedjuZidova(width, streha)
  const visaSvetla = height + (sirina - profil) * tan // ispod rešetke na višoj strani
  return { niza: height + dodatak, visa: visaSvetla + dodatak, visaSvetla, tan, naKalkanu: (t, p = profil) => height + Math.max(0, t - p / 2) * tan }
}

// Kategorija širine (ključ u BINDERI_PO_SIRINI)
export const getWidthCategory = (shedWidth) => String(Math.min(18, Math.max(5, Math.floor(shedWidth))))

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

/** Binder sa `metara` pojasa više (masa na 5 kg, kao u tabeli) */
export function getBinderSaDodatkom(binder, metara) {
  if (!binder || !(metara > 0)) return binder
  const [pojas, ...ostalo] = binder.profili
  const masa = binder.masa + Math.round((metara * kgPoMetruProfila(pojas.tip, pojas.debljina)) / 5) * 5
  return { ...binder, masa, profili: [{ ...pojas, duzina: pojas.duzina + metara }, ...ostalo] }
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
/**
 * Raspored iz ručno izabranih osa sa stubovima, npr. [0, 1, 3]: obično polje 1–2, pa rešetka preko polja 2–3 i 3–4.
 * Rešetka je samo tamo gde je izostavljen bar jedan stub. Vraća null ako izbor ne odgovara broju bindera ili nema nijedne rešetke.
 */
export function getRucniRaspored(oseStubova, brojBindera, length) {
  if (!Array.isArray(oseStubova) || oseStubova[0] !== 0 || oseStubova[oseStubova.length - 1] !== brojBindera - 1) return null
  const razmak = length / Math.max(1, brojBindera - 1)
  const polja = getResetkeDelovi(oseStubova).map(({ a, b }) => b - a)
  if (polja.length === 0) return null
  return { broj: polja.length, polja, duzine: polja.map((k) => k * razmak), oseStubova }
}

/** Delovi strane pokriveni rešetkom: [{ a, b }] po osama; obična polja (jedan razmak bindera) nisu u listi */
export const getResetkeDelovi = (oseStubova) =>
  (oseStubova || []).slice(1).map((b, j) => ({ a: oseStubova[j], b })).filter(({ a, b }) => b - a > 1)

export function getResetkeRaspored(brojBindera, length, brojPoStrani = null, rucneOse = null, maxDuzina = 16) {
  const rucni = getRucniRaspored(rucneOse, brojBindera, length)
  if (rucni) return rucni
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

// Inercija (mm⁴) i otporni moment (mm³) kutijastog profila na kant, −5 % za zaobljene ivice
function presekProfila(tip, debljina) {
  const [h, b] = String(tip).split('x').map(Number)
  const t = parseFloat(debljina)
  const sirina = b || h
  const inercija = (0.95 * (sirina * h ** 3 - (sirina - 2 * t) * (h - 2 * t) ** 3)) / 12
  return { inercija, otporniMoment: inercija / (h / 2) }
}

export function izdrziVetar(tip, debljina, raspon, traka) {
  const { inercija, otporniMoment } = presekProfila(tip, debljina)
  const w = VETAR_KN_M2 * traka // kN/m = N/mm
  const L = raspon * 1000
  const napon = (1.5 * w * L * L) / 8 / otporniMoment
  const ugib = (5 * w * L ** 4) / (384 * 210000 * inercija)
  return napon <= 235 && ugib <= L / 150
}

/*
 * --- Streha ---
 * { tip, napred, pozadi }: dužine u metrima po strani (0 = nema)
 *   uvuceni: stubovi te strane se pomere ka unutra, binder i krov ostaju iste širine (cena konstrukcije se ne menja)
 *   pojas:   gornji pojas se produži preko stuba, po nagibu krova, i dodaju se rožnjače
 *   binder:  poseban mali binder (binderić) po svakom stubu, zašrafljen spolja na stub i na čelo bindera; krov ide dalje po istom nagibu.
 *            profili: [pojasevi, ispuna], vidi getBindericStrehe u halaGeometrija
 */
export const STREHA = {
  uvuceni: { min: 50, podrazumevana: 200, izmedjuStubova: 2 }, // cm; izmedjuStubova (m) mora da ostane
  pojas: { min: 20, max: 200, podrazumevana: 50 },
  binder: { min: 100, max: 500, podrazumevana: 400 },
  korak: 5,
}
export const uvlacenjeStubova = (streha, strana) => (streha?.tip === 'uvuceni' ? streha[strana] || 0 : 0)
export const prepustPojasa = (streha, strana) => (streha?.tip === 'pojas' ? streha[strana] || 0 : 0)
export const duzinaBinderica = (streha, strana) => (streha?.tip === 'binder' ? streha[strana] || 0 : 0)
/** Koliko krov prelazi preko stubova na toj strani, bilo pojasom ili binderićem */
export const prepustKrova = (streha, strana) => prepustPojasa(streha, strana) || duzinaBinderica(streha, strana)
export const getSirinaIzmedjuZidova = (width, streha) => width - uvlacenjeStubova(streha, 'napred') - uvlacenjeStubova(streha, 'pozadi')

// Dodatne rožnjače na prepustu: jedna na kraju pojasa, a preko 1,1 m još po jedna
export const getBrojRoznjacaPrepusta = (prepust) => (prepust > 0 ? Math.max(1, Math.ceil(prepust / 1.1 - 1e-9)) : 0)

// Da li produženi pojas kao konzola nosi sneg 1 kN/m² (računski 1,65 kN/m² sa krovom); samo za upozorenje
export function izdrziPrepust(tip, debljina, prepust, razmakBindera) {
  const M = (1.65 * razmakBindera * (prepust * 1000) ** 2) / 2 // N·mm
  return M / presekProfila(tip, debljina).otporniMoment <= 235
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
 * Zidovi hale podeljeni na polja (prostor između dva susedna stuba); isti izbor koriste letve i zatege.
 * napred i pozadi su duže strane, pocetak (osa 1) i kraj (poslednja osa) su kalkani. Kod jedne vode viša strana je napred.
 * `izmene` = { [ključ polja]: true | false } je ručni izbor; ključ sadrži broj polja, pa se izbor sam poništi
 * kad se promeni raspored stubova. Bez izmene važi podrazumevano(zid, polje).
 */
export function getZidoviSaPoljima({
  length, width, padKrova, brojBindera, resetkeStrane = 0, resetkeOse = null, kalkanskihPocetak = 0, kalkanskihKraj = 0, izmene = {}, streha = null, podrazumevano,
}) {
  const sirinaKalkana = getSirinaIzmedjuZidova(width, streha)
  const imaResetke = resetkeStrane > 0 && Array.isArray(resetkeOse) && resetkeOse.length > 1
  const razmakOsa = length / Math.max(1, brojBindera - 1)
  const sveOse = Array.from({ length: Math.max(2, brojBindera) }, (_, i) => i)
  const ravnomerno = (duzina, delova) => Array.from({ length: delova + 1 }, (_, i) => (i * duzina) / delova)
  const strana = (id, naziv, saResetkama) => ({
    id, naziv, duzina: length, oslonci: (saResetkama ? resetkeOse : sveOse).map((i) => i * razmakOsa), saResetkama, kalkan: false, visa: id === 'napred' && padKrova === 1 && uvlacenjeStubova(streha, 'napred') === 0,
  })
  const kalkan = (id, naziv, broj) => ({ id, naziv, duzina: sirinaKalkana, oslonci: ravnomerno(sirinaKalkana, broj + 1), saResetkama: false, kalkan: true, visa: false })

  return [
    strana('napred', 'Prednja strana', imaResetke),
    strana('pozadi', 'Zadnja strana', imaResetke && resetkeStrane >= 2),
    kalkan('pocetak', 'Kalkan na početku', kalkanskihPocetak),
    kalkan('kraj', 'Kalkan na kraju', kalkanskihKraj),
  ].map(({ oslonci, ...zid }) => {
    const brojPolja = oslonci.length - 1
    const polja = oslonci.slice(1).map((kraj, i) => {
      const polje = { kljuc: `${zid.id}:${brojPolja}:${i}`, od: oslonci[i], do: kraj, sirina: kraj - oslonci[i] }
      return { ...polje, izabrano: izmene[polje.kljuc] ?? podrazumevano(zid, polje) }
    })
    return { ...zid, polja, brojIzabranih: polja.filter((x) => x.izabrano).length }
  })
}

/**
 * Raspored letvi po zidovima.
 * Izabrano polje je zatvoreno (ima letve), ostala su otvorena. Podrazumevano su sva polja zatvorena, osim na strani sa rešetkama (ona se obično ostavlja otvorena).
 *
 * Duže strane: letve idu sa spoljne strane stubova, prvi red je `odmak` od poda, poslednji `odmak` ispod vrha stuba.
 * Viša strana kod jedne vode (kad stubovi nisu uvučeni zbog strehe) ide do vrha krova, pa ima još red ispod vrha (i međured ako treba);
 * iznad vrata na toj strani ostaju redovi od vrha stuba naviše.
 * Kalkani: letve su između stubova, u ravni sa spoljnom stranom, a gore se obloga hvata za binder.
 * Zato kalkan nema poslednji red ni letve iznad stubova, a otvoreno polje je prazno do bindera.
 * Segmenti su u koordinatama zida: t duž zida (napred/pozadi od ose 1, kalkani od zadnje strane), y od ploče.
 */
export function getLetveRaspored({
  length, width, height, padKrova, brojBindera, brojRedova,
  odmak = ODMAK_LETVI.podrazumevan / 100, maxRazmak = 2.5, resetkeStrane = 0, resetkeOse = null, kalkanskihPocetak = 0, kalkanskihKraj = 0, izmene = {}, streha = null, binderVisinaCm = null, dodatakStuba = 0,
}) {
  const paralelna = padKrova === 1 && binderVisinaCm ? getVisineParalelne({ width, height, streha, dodatak: dodatakStuba }) : null
  const visinaKrova = paralelna ? binderVisinaCm / 100 : getVisinaKrova(width, padKrova)
  const n = Math.max(2, brojRedova)
  const razmak = (height - 2 * odmak) / (n - 1)
  const redovi = Array.from({ length: n }, (_, k) => odmak + k * razmak)
  const delovaGore = Math.max(1, Math.ceil(visinaKrova / maxRazmak - 1e-9))

  const osnova = getZidoviSaPoljima({
    length, width, padKrova, brojBindera, resetkeStrane, resetkeOse, kalkanskihPocetak, kalkanskihKraj, izmene, streha,
    podrazumevano: (zid) => !zid.saResetkama,
  })
  // Uz paralelnu rešetku je viša strana viša za pad krova: isti razmak redova, pa ih ima više
  const redoviDo = (visina) => {
    if (!paralelna || visina === height) return redovi
    const m = Math.max(n, Math.ceil((visina - 2 * odmak) / razmak - 0.05) + 1)
    return Array.from({ length: m }, (_, k) => odmak + (k * (visina - 2 * odmak)) / (m - 1))
  }
  const zidovi = osnova.map((osnovni) => {
    // Obe duže strane idu do vrha rešetke, pa imaju još red iznad stubova
    // (kad stub ide do gornjeg pojasa, iznad njega nema šta da se zatvara)
    const zid = paralelna && !osnovni.kalkan ? { ...osnovni, visa: dodatakStuba === 0 } : osnovni
    const { polja } = zid
    const imaZatvorenih = polja.some((p) => p.izabrano)
    const segmenti = []
    const redoviZida = !paralelna || zid.kalkan ? redovi : redoviDo(zid.id === 'napred' ? paralelna.visa : paralelna.niza)
    const vrhReda = redoviZida[redoviZida.length - 1]
    for (const p of polja) {
      const dodaj = (y) => segmenti.push({ t1: p.od, t2: p.do, y })
      if (paralelna && zid.kalkan) {
        // Redovi se nastavljaju naviše dok ne naiđu na kosi pojas; skraćeni red počinje tamo gde je zid dovoljno visok
        if (p.izabrano) for (let y = odmak; y < paralelna.naKalkanu(p.do) - 0.35; y += razmak) {
          const t1 = Math.max(p.od, (y + 0.1 - height) / paralelna.tan)
          if (p.do - t1 > 0.3) segmenti.push({ t1, t2: p.do, y })
        }
        continue
      }
      if (p.izabrano) (zid.kalkan ? redovi.slice(0, -1) : redoviZida).forEach(dodaj)
      else if (imaZatvorenih && zid.visa) dodaj(vrhReda)
      if (imaZatvorenih && zid.visa) {
        for (let j = 1; j <= delovaGore; j++) dodaj(vrhReda + (j * visinaKrova) / delovaGore)
      }
    }
    // Rasponi letvi do visine stubova: otvoreno polje se računa samo ako iznad njega ide letva
    const noseca = polja.filter((p) => p.izabrano || (imaZatvorenih && zid.visa))
    return {
      ...zid,
      segmenti,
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

// Predložena polja za zatege: krajnja, plus srednja tako da između dva polja sa zategama ne ostane više od 5 bez njih
export function getSuggestedPoljaZatega(brojPolja) {
  const srednja = Math.max(0, Math.ceil((brojPolja - 7) / 6))
  return [...new Set([
    0,
    ...Array.from({ length: srednja }, (_, k) => Math.round(((k + 1) * (brojPolja - 1)) / (srednja + 1))),
    brojPolja - 1,
  ])].sort((a, b) => a - b)
}

/** Zatege: okrugla šipka sa navojem na kraju ili kutijasta cev. kgPoM je masa za poručivanje. */
export const TIPOVI_ZATEGA = {
  fi16: { naziv: 'Ø16', opis: 'šipka', precnik: 16, kgPoM: 1.58 },
  cev40: { naziv: '40x40', opis: 'cev 2.8mm', tip: '40x40', debljina: '2.8mm', kgPoM: kgPoMetruProfila('40x40', '2.8mm') },
}

/**
 * Zatege u krst (X) po izabranim poljima zidova i krova. Ulaze u cenu po kilogramu, po svojoj ceni.
 * Predlog: krov i duže strane u istim poljima; kalkani se biraju ručno.
 * Zid: X ide od poda do vrha stuba (ispod rešetke do njene donje ivice).
 * Krov: svaka ravan krova u polju deli se na približno kvadratne delove, po jedan X u svakom.
 */
export function getZategeRaspored({
  length, width, height, padKrova, brojBindera, resetkeStrane = 0, resetkeOse = null, resetkaVisinaM = 0.5, kalkanskihPocetak = 0, kalkanskihKraj = 0, izmene = {}, streha = null, binderVisinaCm = null, dodatakStuba = 0,
}) {
  const paralelna = padKrova === 1 && binderVisinaCm ? getVisineParalelne({ width, height, streha, dodatak: dodatakStuba }) : null
  const brojPolja = Math.max(1, brojBindera - 1)
  const razmakOsa = length / brojPolja
  const predlog = getSuggestedPoljaZatega(brojPolja)
  const DNO = 0.12

  const zidovi = getZidoviSaPoljima({
    length, width, padKrova, brojBindera, resetkeStrane, resetkeOse, kalkanskihPocetak, kalkanskihKraj, izmene, streha,
    podrazumevano: (zid, polje) =>
      !zid.kalkan && predlog.some((b) => (b + 0.5) * razmakOsa > polje.od && (b + 0.5) * razmakOsa < polje.do),
  }).map((zid) => ({
    ...zid,
    yDole: DNO,
    polja: zid.polja.map((p) => {
      const vrh = (t) => (!paralelna ? height : zid.kalkan ? paralelna.naKalkanu(t) : zid.id === 'napred' ? paralelna.visa : paralelna.niza)
      const ispod = zid.saResetkama && p.sirina > 1.5 * razmakOsa ? resetkaVisinaM + 0.03 : 0.05
      return { ...p, yGore: vrh(p.od) - ispod, yGoreDo: vrh(p.do) - ispod } // na početku i na kraju polja
    }),
  }))

  const poljaKrova = Array.from({ length: brojPolja }, (_, i) => {
    const kljuc = `krov:${brojPolja}:${i}`
    return { kljuc, od: i * razmakOsa, do: (i + 1) * razmakOsa, sirina: razmakOsa, izabrano: izmene[kljuc] ?? predlog.includes(i) }
  })
  const kosina = Math.hypot(padKrova === 1 ? width : width / 2, getVisinaKrova(width, padKrova))
  const krov = {
    id: 'krov',
    naziv: 'Krov',
    polja: poljaKrova,
    brojIzabranih: poljaKrova.filter((x) => x.izabrano).length,
    delovaNagiba: Math.max(1, Math.round(kosina / razmakOsa)),
  }

  let brojX = krov.brojIzabranih * krov.delovaNagiba * padKrova
  let metara = 2 * brojX * Math.hypot(razmakOsa, kosina / krov.delovaNagiba)
  for (const zid of zidovi) {
    for (const polje of zid.polja.filter((x) => x.izabrano)) {
      brojX += 1
      metara += Math.hypot(polje.sirina, polje.yGore - zid.yDole) + Math.hypot(polje.sirina, polje.yGoreDo - zid.yDole)
    }
  }
  return { zidovi, krov, brojX, brojZatega: 2 * brojX, ukupnoMetara: Math.ceil(metara - 1e-6) }
}

/**
 * Zatege koje mogu uvek, dok se tačna mesta ne dogovore: X u jednom polju na obe duže strane.
 * Široka polja ispod rešetke su ulazi, pa se preskaču. Vraća { izmene, raspored }.
 */
export function getZategePoDuzini(ulaz) {
  const prazno = getZategeRaspored({ ...ulaz, izmene: {} })
  const izmene = Object.fromEntries([...prazno.zidovi.flatMap((z) => z.polja), ...prazno.krov.polja].map((p) => [p.kljuc, false]))
  const razmak = ulaz.length / Math.max(1, ulaz.brojBindera - 1)
  for (const zid of prazno.zidovi.filter((z) => !z.kalkan)) {
    const polje = zid.polja.find((p) => p.sirina < 1.5 * razmak)
    if (polje) izmene[polje.kljuc] = true
  }
  return { izmene, raspored: getZategeRaspored({ ...ulaz, izmene }) }
}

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
  resetkeRucneOse = null, // ručno izabrane ose sa stubovima, vidi getRucniRaspored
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
  streha = null, // vidi STREHA
  binderici = [], // po strani: { masa, stub, ankerPloca, ankerSraf }; stub je na kraju strehe ili null. Po jedan na svakom binderu.
  letveUCeni = false, // podrazumevano se samo ispisuje količina
  zategeMetara = 0,
  zategaKgPoM = 0, // TIPOVI_ZATEGA[tip].kgPoM
  cenaZategaPoKg = 0,
  // Paralelna rešetka: stub na višoj strani, stub uz rešetke na nižoj strani, i svaki kalkanski stub posebno (razne dužine)
  stubVisi = null,
  stubUzResetkeNizi = null,
  stuboviKalkan = null,
  ankerPoTipu = null, // { [tip]: { ploca, sraf } } u €, samo uz stubVisi
}) {
  const raspored = resetkeStrane > 0 && resetka ? getResetkeRaspored(brojBindera, length, brojResetkiPoStrani, resetkeRucneOse) : null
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
      dodatneRoznjace: 0, tezinaPrepusta: 0,
      brojBinderica: 0, ukupnaTezinaBinderica: 0, ukupnaCenaBinderica: 0, brojStubovaStrehe: 0, ukupnaTezinaStubovaStrehe: 0, ukupnaCenaStubovaStrehe: 0,
      brojKalkanskih: 0, tezinaKalkanskog: 0, ukupnaTezinaKalkanskih: 0, ukupnaCenaKalkanskih: 0, brojAnkerisanih: 0,
      letveMetara: 0, letveSipki: 0, ukupnaTezinaLetvi: 0, ukupnaCenaLetvi: 0, ukupnaTezinaZatega: 0, ukupnaCenaZatega: 0,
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
  let ukupnaTezinaKalkanskih = kalkanskih * tezinaKalkanskog
  let ukupnaCenaKalkanskih = kalkanskih > 0 ? kalkanskih * cenaStuba(stubKalkan) : 0

  // Letve za oblogu: profili se samo očiste i ofarbaju, pa idu po svojoj ceni po kg (masa iz cenovnika rožnjača)
  const ukupnaTezinaLetvi = letveMetara * (letva?.masa || 0)
  const ukupnaCenaLetvi = ukupnaTezinaLetvi * cenaLetviPoKg

  // Zatege: samo se farbaju, pa idu po svojoj ceni po kg
  const ukupnaTezinaZatega = zategeMetara * zategaKgPoM
  const ukupnaCenaZatega = ukupnaTezinaZatega * cenaZategaPoKg

  const ankerSrafCena = ankerSrafData?.cena || 0
  let ukupnaCenaAnkerPloca = includeAnkerPloca ? ankerPlocaCena * brojStubovaObicnih + ankerPlocaCenaR * brojStubovaUzResetke + ankerPlocaCenaKalkan * kalkanskih : 0
  let ukupnaCenaAnkerSraf = includeAnkerSraf ? ankerSrafCena * brojStubovaObicnih + ankerSrafCenaR * brojStubovaUzResetke + (ankerSrafDataKalkan?.cena || 0) * kalkanskih : 0
  let ukupnaCenaAnkera = ukupnaCenaAnkerPloca + ukupnaCenaAnkerSraf

  let ukupnaCenaStubovaBezAnkera = brojStubovaObicnih * cenaJednogStuba + brojStubovaUzResetke * cenaStuba(stubR)
  let ukupnaCenaStubova = ukupnaCenaStubovaBezAnkera + ukupnaCenaAnkera
  let ukupnaTezinaStubova = tezinaStuba * brojStubovaObicnih + tezinaStubaUzResetke * brojStubovaUzResetke

  // Uz paralelnu rešetku stubovi su po stranama različiti: niža strana, viša strana, i kalkanski svaki svoje dužine
  let paralelno = null
  if (stubVisi) {
    const grupe = [
      straneSaResetkama >= 2 ? { stub: stubUzResetkeNizi || stub, broj: raspored.oseStubova.length } : { stub, broj: brojBindera },
      straneSaResetkama >= 1 ? { stub: stubR, broj: raspored.oseStubova.length } : { stub: stubVisi, broj: brojBindera },
    ]
    const kalkanski = kalkanskih > 0 ? (stuboviKalkan || []).map((s) => ({ stub: s, broj: 1 })) : []
    const zbir = (lista, f) => lista.reduce((z, g) => z + g.broj * f(g.stub), 0)
    const anker = (vrsta) => zbir([...grupe, ...kalkanski], (s) => ankerPoTipu?.[s.tip]?.[vrsta] || 0)
    const ankeri = (includeAnkerPloca ? anker('ploca') : 0) + (includeAnkerSraf ? anker('sraf') : 0)
    const bezAnkera = zbir(grupe, cenaStuba)
    paralelno = {
      ukupnaCenaStubovaBezAnkera: bezAnkera, ukupnaCenaStubova: bezAnkera + ankeri, ukupnaCenaAnkera: ankeri,
      ukupnaCenaAnkerPloca: includeAnkerPloca ? ankeri : 0, ukupnaCenaAnkerSraf: includeAnkerSraf ? ankeri : 0,
      ukupnaTezinaStubova: zbir(grupe, (s) => s.tezina + otpadStuba(s)),
      ukupnaTezinaKalkanskih: zbir(kalkanski, (s) => s.tezina + otpadStuba(s)), ukupnaCenaKalkanskih: zbir(kalkanski, cenaStuba),
      grupeStubova: grupe, tezinaVisegStuba: stubVisi.tezina + otpadStuba(stubVisi),
    }
    ;({
      ukupnaCenaStubovaBezAnkera, ukupnaCenaStubova, ukupnaCenaAnkera, ukupnaCenaAnkerPloca, ukupnaCenaAnkerSraf,
      ukupnaTezinaStubova, ukupnaTezinaKalkanskih, ukupnaCenaKalkanskih,
    } = paralelno)
  }

  // Binderići strehe, i stubovi na njenom kraju: ista računica kao binderi i stubovi hale
  const bindericZbir = (f) => brojBindera * binderici.reduce((z, b) => z + f(b), 0)
  const saStubom = binderici.filter((b) => b.stub)
  const stubStreheZbir = (f) => brojBindera * saStubom.reduce((z, b) => z + f(b), 0)
  const ukupnaTezinaBinderica = bindericZbir((b) => b.masa)
  const ukupnaCenaBinderica = ukupnaTezinaBinderica * pricePerKg
  const brojStubovaStrehe = brojBindera * saStubom.length
  const ukupnaTezinaStubovaStrehe = stubStreheZbir((b) => b.stub.tezina + otpadStuba(b.stub))
  const ukupnaCenaStubovaStrehe = stubStreheZbir((b) => cenaStuba(b.stub))
  const [ankerPloceStrehe, ankerSrafStrehe] = [includeAnkerPloca ? stubStreheZbir((b) => b.ankerPloca || 0) : 0, includeAnkerSraf ? stubStreheZbir((b) => b.ankerSraf || 0) : 0]
  ukupnaCenaAnkerPloca += ankerPloceStrehe
  ukupnaCenaAnkerSraf += ankerSrafStrehe
  ukupnaCenaAnkera += ankerPloceStrehe + ankerSrafStrehe
  ukupnaCenaStubova += ankerPloceStrehe + ankerSrafStrehe

  // Binderi
  // Prepust strehe produžava gornji pojas svakog bindera
  const prepusti = binder ? [prepustPojasa(streha, 'napred'), prepustPojasa(streha, 'pozadi')] : [0, 0]
  const pojas = binder?.profili?.[0]
  const produzetakPojasa = (prepusti[0] + prepusti[1]) / Math.cos(((PAD_KROVA_STEPENI[padKrova] || 0) * Math.PI) / 180)
  const tezinaPrepusta = produzetakPojasa > 0 ? Math.ceil(produzetakPojasa * kgPoMetruProfila(pojas.tip, pojas.debljina)) : 0
  const tezinaBindera = (binder?.masa || 0) + tezinaPrepusta
  const ukupnaCenaBindera = tezinaBindera * pricePerKg * brojBindera
  const ukupnaTezinaBindera = tezinaBindera * brojBindera

  // Rožnjače: broj po binderu × dužina hale = ukupno metara
  const brojRoznjacaPoBinderu = binder?.roznjace?.[padKrova.toString()] || 0
  const dodatneRoznjace = binder ? getBrojRoznjacaPrepusta(prepustKrova(streha, 'napred')) + getBrojRoznjacaPrepusta(prepustKrova(streha, 'pozadi')) : 0
  const ukupanBrojRoznjaca = (brojRoznjacaPoBinderu + dodatneRoznjace) * length
  const cenaRoznjace = roznjaca?.cenaPoMetru || 0
  const tezinaRoznjace = roznjaca?.masa || 0
  const ukupnaCenaRoznjaca = cenaRoznjace * ukupanBrojRoznjaca
  const ukupnaTezinaRoznjaca = tezinaRoznjace * ukupanBrojRoznjaca

  const ukupnaTezina = ukupnaTezinaBinderica + ukupnaTezinaStubovaStrehe + ukupnaTezinaStubova + ukupnaTezinaBindera + ukupnaTezinaRoznjaca + ukupnaTezinaResetki + ukupnaTezinaKalkanskih + ukupnaTezinaZatega + (letveUCeni ? ukupnaTezinaLetvi : 0)
  const ukupnaCenaPreZaokruzivanja = ukupnaCenaBinderica + ukupnaCenaStubovaStrehe + ukupnaCenaStubova + ukupnaCenaBindera + ukupnaCenaRoznjaca + ukupnaCenaResetki + ukupnaCenaKalkanskih + ukupnaCenaZatega + (letveUCeni ? ukupnaCenaLetvi : 0)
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
    brojRoznjacaPoBinderu, // bez dodatnih na strehi
    dodatneRoznjace,
    tezinaPrepusta,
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
    brojAnkerisanih: brojStubova + kalkanskih + brojStubovaStrehe,
    brojBinderica: brojBindera * binderici.length,
    ukupnaTezinaBinderica,
    ukupnaCenaBinderica,
    brojStubovaStrehe, // nisu u brojStubova
    ukupnaTezinaStubovaStrehe,
    ukupnaCenaStubovaStrehe, // bez ankera
    grupeStubova: paralelno?.grupeStubova || null, // [niža strana, viša strana], samo uz paralelnu rešetku
    tezinaVisegStuba: paralelno?.tezinaVisegStuba || 0,
    letveMetara,
    letveSipki: Math.ceil(letveMetara / MAX_RASPON_LETVE), // šipke od 6 m, bez otpada od sečenja
    ukupnaTezinaLetvi,
    ukupnaCenaLetvi,
    ukupnaTezinaZatega,
    ukupnaCenaZatega,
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
