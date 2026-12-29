import { PAD_KROVA_STEPENI, kgPoMetruProfila, duzinaBinderica, getBrojRoznjacaPrepusta } from './kalkulacija.js'

// Geometrija hale koju dele 3D prikaz i statički proračun (metri; z = širina, viša strana kod jedne vode je +z)

// "100x100" → [0.1, 0.1] u metrima
export function parseProfileM(tip, fallbackMm) {
  const parts = String(tip || '').split('x').map(Number)
  const a = parts[0] > 0 ? parts[0] : fallbackMm[0]
  const b = parts[1] > 0 ? parts[1] : (parts[0] > 0 ? parts[0] : fallbackMm[1])
  return [a / 1000, b / 1000]
}

/** Profil donjeg pojasa; isti je kao gornji osim kad varijanta bindera ima poseban */
export const getDonjiPojas = (profili) => profili?.find((p) => p.uloga === 'donji') || profili?.[0]

/**
 * Binder kao u delu "Crtež": donji pojas je dug koliko i hala široka, a gornji na strehi leži na njemu
 * (donja ivica gornjeg na gornjoj ivici donjeg), sa pravim rezovima na krajevima.
 * Visine su od donje ivice donjeg pojasa, z od sredine hale; kod jedne vode viša strana je +z.
 *
 * visinaParalelne (m): paralelna rešetka na jednu vodu. Oba pojasa prate pad krova, na uspravnom razmaku visinaParalelne
 * (spolja do spolja), a stubovi na višoj strani su duži za donjeDno(z). Visine su i tada od vrha nižih stubova (uvlacenjePozadi: ako su
 * zbog strehe uvučeni).
 *
 * visinaKraja (m): razmak između pojaseva na strehi kod krova na dve vode (stubić na kraju bindera); 0 = gornji pojas leži na donjem.
 */
export function getBinderMere(width, padKrova, profili, visinaParalelne = null, uvlacenjePozadi = 0, visinaKraja = 0) {
  const [H, W] = parseProfileM(profili?.[0]?.tip, [80, 60]) // na kant: veća mera je visina
  const [Hd] = parseProfileM(getDonjiPojas(profili)?.tip, [80, 60])
  const ugao = (PAD_KROVA_STEPENI[padKrova] * Math.PI) / 180
  const a = width / 2
  const smer = (z) => (padKrova === 1 ? 1 : z > 0 ? -1 : 1) // +1: krov raste sa z
  const paralelna = padKrova === 1 && visinaParalelne > 0
  const kraj = padKrova === 2 ? Math.max(0, visinaKraja || 0) : 0
  const Hv = H / Math.cos(ugao) // visina nagnutog pojasa merena uspravno
  const HvD = Hd / Math.cos(ugao)
  const donjeDno = (z) => (paralelna ? (z + a - uvlacenjePozadi) * Math.tan(ugao) : 0) // donja ivica donjeg pojasa
  const donjaIvica = (z) => (paralelna // gornjeg pojasa
    ? donjeDno(z) + visinaParalelne - Hv
    : Hd + kraj + (padKrova === 1 ? z + a : a - Math.abs(z)) * Math.tan(ugao))
  return {
    H, Hd, W, a, ugao, smer, donjaIvica, paralelna, donjeDno, visinaKraja: kraj,
    vrhDonjeg: (z) => donjeDno(z) + (paralelna ? HvD : Hd), // gornja ivica donjeg pojasa
    osaDonja: (z) => donjeDno(z) + (paralelna ? HvD : Hd) / 2,
    gornjaIvica: (z) => donjaIvica(z) + H / Math.cos(ugao),
    osa: (z) => donjaIvica(z) + H / (2 * Math.cos(ugao)),
    vrh: donjaIvica(padKrova === 1 ? a : 0) + H / Math.cos(ugao),
  }
}

const RIDGE_PURLIN_OFFSET = 0.03 // dve rožnjače priljubljene na slivu (2 vode)

// Pozicije rožnjača popreko širine
export function getRoznjacePositions(width, count, padKrova) {
  if (count <= 0) return []
  if (count === 1) return [0]

  const leftEdge = -width / 2
  const rightEdge = width / 2

  // 2 vode: kraj + kraj + dve priljubljene na slivu + ravnomerno po obe polovine
  if (padKrova === 2) {
    if (count === 2) return [leftEdge, rightEdge]
    if (count === 3) return [leftEdge, 0, rightEdge]

    const leftCenter = -RIDGE_PURLIN_OFFSET
    const rightCenter = RIDGE_PURLIN_OFFSET
    const middle = count - 4
    const leftMiddleCount = Math.floor(middle / 2)
    const rightMiddleCount = middle - leftMiddleCount
    const positions = [leftEdge]

    for (let i = 1; i <= leftMiddleCount; i++) {
      positions.push(leftEdge + (i / (leftMiddleCount + 1)) * (leftCenter - leftEdge))
    }
    positions.push(leftCenter, rightCenter)
    for (let i = 1; i <= rightMiddleCount; i++) {
      positions.push(rightCenter + (i / (rightMiddleCount + 1)) * (rightEdge - rightCenter))
    }
    positions.push(rightEdge)
    return positions
  }

  // 1 voda: kraj + kraj + ravnomerno između
  const positions = []
  for (let i = 0; i < count; i++) {
    positions.push(leftEdge + i * (width / (count - 1)))
  }
  return positions
}

// Pozicije vertikalnih šipki u binderu — 2 vode: jedna na slivu, ne dve
export function getBinderStubPositions(width, count, padKrova) {
  if (count <= 0) return []
  if (padKrova === 1) return getRoznjacePositions(width, count, padKrova)

  const leftEdge = -width / 2
  const rightEdge = width / 2

  if (count === 1) return [0]
  if (count === 2) return []
  if (count === 3) return [0]
  if (count === 4) return [0]

  const leftRidge = -RIDGE_PURLIN_OFFSET
  const rightRidge = RIDGE_PURLIN_OFFSET
  const middle = count - 4
  const leftMiddleCount = Math.floor(middle / 2)
  const rightMiddleCount = middle - leftMiddleCount
  const positions = []

  for (let i = 1; i <= leftMiddleCount; i++) {
    positions.push(leftEdge + (i / (leftMiddleCount + 1)) * (leftRidge - leftEdge))
  }
  positions.push(0)
  for (let i = 1; i <= rightMiddleCount; i++) {
    positions.push(rightRidge + (i / (rightMiddleCount + 1)) * (rightEdge - rightRidge))
  }

  return positions
}

/**
 * Čvorovi ispune bindera: vertikale tamo gde između pojaseva ima mesta, i dijagonale od dna niže do vrha sledeće više.
 * Vraća { vertikale: [{ z, pola }], dijagonale: [{ dole, gore }] } (indeksi u vertikale); kod jedne vode je poslednja
 * "vertikala" krajnji stub bindera na višoj strani (pun profil pojasa), a kod dve vode sa visinom na kraju su to prva i poslednja.
 */
export function getIspunaBindera(mere, padKrova, stubPositions, w) {
  const { H, Hd, a, donjaIvica } = mere
  const vertikale = [...stubPositions]
    .sort((x, y) => x - y)
    .filter((z) => Math.abs(z) < a - H - w / 2 && donjaIvica(z) - Hd > 0.05)
    .map((z) => ({ z, pola: w / 2 }))
  if (padKrova === 1) vertikale.push({ z: a - H / 2, pola: H / 2, glavna: true })
  else if (mere.visinaKraja > 0) {
    vertikale.unshift({ z: -(a - H / 2), pola: H / 2, glavna: true })
    vertikale.push({ z: a - H / 2, pola: H / 2, glavna: true })
  }
  const dijagonale = []
  for (let i = 0; i < vertikale.length - 1; i++) {
    const raste = padKrova === 1 || (vertikale[i].z + vertikale[i + 1].z) / 2 <= 0
    const [dole, gore] = raste ? [i, i + 1] : [i + 1, i]
    const s = raste ? 1 : -1
    const z1 = vertikale[dole].z + s * (vertikale[dole].pola + w * 0.6)
    const z2 = vertikale[gore].z - s * (vertikale[gore].pola + w * 0.6)
    if ((z2 - z1) * s >= w) dijagonale.push({ dole, gore, z1, z2 })
  }
  return { vertikale, dijagonale }
}

/**
 * Cik-cak ispuna paralelne rešetke: gornji čvorovi su pod rožnjačama, donji na sredini između njih, a na krajevima su uspravni
 * štapovi iznad stubova (kraj = [zadnji, prednji]). Oslonac unutar raspona (uvučen stub) pomera najbliži donji čvor na sebe.
 */
export function getIspunaParalelne(mere, width, brojRoznjaca, kraj, oslonci = []) {
  const p = width / (brojRoznjaca - 1)
  const gornji = Array.from({ length: brojRoznjaca }, (_, k) => (k === 0 ? kraj[0] : k === brojRoznjaca - 1 ? kraj[1] : -mere.a + k * p))
  const donji = Array.from({ length: brojRoznjaca - 1 }, (_, k) => -mere.a + (k + 0.5) * p)
  for (const z of oslonci) {
    const i = donji.reduce((b, v, k) => (Math.abs(v - z) < Math.abs(donji[b] - z) ? k : b), 0)
    donji[i] = z
  }
  const dijagonale = donji.flatMap((zd, k) => [{ zd, zg: gornji[k] }, { zd, zg: gornji[k + 1] }])
  return { gornji, donji, dijagonale, kraj }
}

/** Čvorovi rožnjača na prepustu krova, mereno od ivice bindera ka spolja */
const getRoznjacePrepusta = (prepust, broj, pola) => Array.from({ length: broj }, (_, k) => ((k + 1) * prepust) / broj - pola)

const MIN_VISINA_BINDERICA = 0.35 // m, razmak pojaseva uz stub, da stane i donja ploča
export const PLOCA_BINDERICA = { sirina: 0.18, visina: 0.15, debljina: 0.01, odVrha: 0.09 } // odVrha: sredina gornje ploče ispod vrha stuba

// Bez stuba na kraju gornja ploča vuče, a vertikala uz stub viri iznad nje i savija se, pa ide od jače cevi
const VERTIKALA_KONZOLE = { tip: '100x100', debljina: '3.8mm' }
export const getVertikalaUzStub = (streha) => (streha.stub ? streha.profili[0] : VERTIKALA_KONZOLE)

/**
 * Binderić strehe: trougao kao pola bindera, viši kraj uz stub, a na vrhu gornji pojas leži na donjem. Gornja ivica prati krov hale.
 * Kad krov pada od hale, donji pojas je vodoravan. t je rastojanje od spoljne ivice stuba, visine su od vrha stuba kao u getBinderMere.
 *
 * Šrafi se sa strane na stub: sa dve ploče (gornja vuče, donja gura), a kad na kraju strehe ima svoje stubove dovoljna je gornja, pa
 * binderić samo leži i ne savija stub hale. Gde je čelo bindera visoko (paralelna rešetka, podignut kraj, viša strana jedne vode), gornja
 * ploča ide na čelo (goreNaCelu), a ako je čelo dovoljno visoko za ceo binderić, na njega idu obe (naCelu).
 */
export function getBindericStrehe({ mere, znak, streha, duzina, brojRoznjaca, purlinW = 0.04, saStrane = false }) {
  const [H, W] = parseProfileM(streha.profili[0].tip, [80, 60])
  const [w] = parseProfileM(streha.profili[1].tip, [40, 40])
  const [Hp, Wp] = parseProfileM(getVertikalaUzStub(streha).tip, [80, 60])
  const cos = Math.cos(mere.ugao)
  const z = (t) => znak * (mere.a + t)
  const gornjaIvica = (t) => mere.gornjaIvica(z(t))
  const donjaIvica = (t) => gornjaIvica(t) - H / cos // gornjeg pojasa
  const pad = donjaIvica(0) - donjaIvica(duzina)
  const potrebna = Math.max(Math.abs(pad), MIN_VISINA_BINDERICA)
  const cela = saStrane ? 0 : mere.donjaIvica(z(0)) - mere.vrhDonjeg(z(0)) // čist razmak pojaseva na čelu bindera
  const visinaCela = donjaIvica(0) - mere.donjeDno(z(0)) - H
  const naCelu = !saStrane && visinaCela >= potrebna - 0.01
  const visina = naCelu ? visinaCela : potrebna
  const nagib = (visina - pad) / duzina // donjeg pojasa, ka spolja
  const Hv = H * Math.sqrt(1 + nagib * nagib)
  const vrhDonjeg = (t) => donjaIvica(0) - visina + t * nagib
  const roznjace = getRoznjacePrepusta(duzina, brojRoznjaca, (purlinW / 2) * cos)
  const vertikale = [{ t: Hp / 2, pola: Hp / 2, glavna: true }, ...roznjace.slice(0, -1)
    .filter((t) => t > Hp + 0.15 && donjaIvica(t) - vrhDonjeg(t) > 0.05).map((t) => ({ t, pola: w / 2 }))]
  // Zategnute pod snegom kad na kraju nema stuba: od dna spoljne vertikale do vrha one bliže hali
  const dijagonale = vertikale.slice(1).map((v, i) => ({
    dole: i + 1, gore: i, t1: v.t - v.pola - w * 0.6, t2: vertikale[i].t + vertikale[i].pola + w * 0.6,
  })).filter((d) => d.t1 - d.t2 >= w)
  return {
    H, W, w, Hp, Wp, z, znak, duzina, visina, nagib, naCelu, goreNaCelu: naCelu || cela > 0.15, brojPloca: streha.stub ? 1 : 2,
    gornjaIvica, donjaIvica, vrhDonjeg, dno: (t) => vrhDonjeg(t) - Hv,
    osa: (t) => gornjaIvica(t) - H / (2 * cos), osaDonja: (t) => vrhDonjeg(t) - Hv / 2,
    roznjace, vertikale, dijagonale,
    visinaUzStub: gornjaIvica(0) - vrhDonjeg(0) + Hv, // spolja do spolja
  }
}

/** Dužine cevi (m) i masa jednog binderića sa pločama, i njihovim parovima na stubu; naviše na 5 kg kao kod bindera */
export function getMasaBinderica(b, streha) {
  const [pojas, ispuna] = streha.profili
  const post = getVertikalaUzStub(streha)
  const pojasevi = Math.hypot(b.duzina, b.gornjaIvica(0) - b.gornjaIvica(b.duzina)) + b.duzina * Math.hypot(1, b.nagib)
  const ispune = b.vertikale.slice(1).reduce((m, v) => m + b.donjaIvica(v.t) - b.vrhDonjeg(v.t), 0)
    + b.dijagonale.reduce((m, d) => m + Math.hypot(d.t1 - d.t2, b.donjaIvica(d.t2) - b.vrhDonjeg(d.t1)), 0)
  const kg = (p, m) => m * kgPoMetruProfila(p.tip, p.debljina)
  const cevi = kg(pojas, pojasevi) + kg(post, b.visina) + kg(ispuna, ispune)
  const { sirina, visina, debljina } = PLOCA_BINDERICA
  return { pojasevi, ispuna: ispune, vertikala: b.visina, masa: Math.ceil((cevi * 1.05 + 2 * b.brojPloca * sirina * visina * debljina * 7850) / 5 - 1e-6) * 5 }
}

/** Binderići po stranama hale: [{ id, znak, b, tKraj, visinaIspod }]; tKraj je mesto stuba na kraju strehe, a visinaIspod je do donjeg pojasa, od vrha stuba hale */
export function getBinderici({ mere, streha, purlinW, saStrane = false }) {
  return [['napred', 1], ['pozadi', -1]].filter(([id]) => duzinaBinderica(streha, id) > 0).map(([id, znak]) => {
    const duzina = duzinaBinderica(streha, id)
    const b = getBindericStrehe({ mere, znak, streha, duzina, brojRoznjaca: getBrojRoznjacaPrepusta(duzina), purlinW, saStrane })
    const tKraj = b.roznjace[b.roznjace.length - 1]
    return { id, znak, b, tKraj, visinaIspod: Math.min(b.dno(0), b.dno(tKraj)), visinaStuba: b.dno(tKraj), ...getMasaBinderica(b, streha) }
  })
}

/** Mesta rožnjača po širini (sredina naleganja na gornji pojas), krajnje ne prelaze ivicu bindera */
export function getMestaRoznjaca({ mere, width, broj, padKrova, purlinW, prepustNapred = 0, prepustPozadi = 0, brojNaPrepustu }) {
  const pola = (purlinW / 2) * Math.cos(mere.ugao)
  const mesta = getRoznjacePositions(width, broj, padKrova).map((zPos) => {
    const naSlemenu = padKrova === 2 && zPos === 0
    const odSredine = Math.min(mere.a - pola, padKrova === 2 && !naSlemenu ? Math.max(Math.abs(zPos), pola + 0.005) : Math.abs(zPos))
    return { z: Math.sign(zPos) * odSredine, smer: naSlemenu ? 0 : mere.smer(zPos) }
  })
  for (const [znak, prepust] of [[1, prepustNapred], [-1, prepustPozadi]]) {
    for (const t of getRoznjacePrepusta(prepust, brojNaPrepustu(prepust), pola)) {
      const z = znak * (mere.a + t)
      mesta.push({ z, smer: mere.smer(z), naPrepustu: true })
    }
  }
  return mesta
}

/** Visina bindera na kraju (cm, razmak između pojaseva): od ove širine može da se bira, a preko nje se i predlaže */
export const KRAJ_BINDERA = { odSirine: 10, opcije: [0, 20, 30, 40], predlog: 20 }

// Uz podignut kraj pojasevi rasterećuju, pa ispuna 40x40 postaje najslabija; 50x50x2,8 je iste mase kao 40x40x3,8, a nosi više
const ISPUNA_UZ_KRAJ = { tip: '50x50', debljina: '2.8mm' }

/** Metri ispune i krajnjih stubića bindera na dve vode, po osama čvorova */
function metriIspune(width, binder, brojRoznjaca, visinaKraja) {
  const mere = getBinderMere(width, 2, binder.profili, null, 0, visinaKraja)
  const [w] = parseProfileM(binder.profili[1].tip, [40, 40])
  const { vertikale, dijagonale } = getIspunaBindera(mere, 2, getBinderStubPositions(width, brojRoznjaca, 2), w)
  const visina = ({ z }) => mere.donjaIvica(z) - mere.Hd
  return {
    ispuna: vertikale.filter((v) => !v.glavna).reduce((m, v) => m + visina(v), 0)
      + dijagonale.reduce((m, d) => m + Math.hypot(d.z2 - d.z1, visina({ z: d.z2 })), 0),
    stubici: vertikale.filter((v) => v.glavna).reduce((m, v) => m + visina(v), 0),
  }
}

/** Ukupna visina bindera na strehi u cm, od donje ivice donjeg do gornje ivice gornjeg pojasa */
export const getVisinaNaKraju = (mere) => Math.round(mere.gornjaIvica(mere.a) * 100)

/** Binder podignut na kraju: više ispune (umesto 40x40 ide 50x50) i dva stubića od profila gornjeg pojasa; masa naviše na 5 kg, metri naviše na pola metra */
export function getBinderSaKrajem(binder, width, krajCm) {
  if (!binder || !(krajCm > 0)) return binder
  const [bez, sa] = [0, krajCm / 100].map((v) => metriIspune(width, binder, binder.roznjace['2'], v))
  const naPola = (v) => Math.ceil(v * 2 - 1e-6) / 2
  const ispune = naPola(sa.ispuna - bez.ispuna)
  const stubica = naPola(sa.stubici)
  const [pojas, ispuna, ...ostalo] = binder.profili
  const novaIspuna = { ...ispuna, ...(ispuna.tip === '40x40' ? ISPUNA_UZ_KRAJ : {}), duzina: ispuna.duzina + ispune }
  const masa = (p, m) => m * kgPoMetruProfila(p.tip, p.debljina)
  const kg = masa(pojas, stubica) + masa(novaIspuna, novaIspuna.duzina) - masa(ispuna, ispuna.duzina)
  return {
    ...binder, krajCm, masa: binder.masa + Math.ceil(kg / 5 - 1e-6) * 5,
    profili: [{ ...pojas, duzina: pojas.duzina + stubica }, novaIspuna, ...ostalo],
  }
}

export const SIPKA_ROZNJACE = 6 // m, rožnjače dolaze u komadu i ne seku se

/** Komadi jednog reda rožnjača od početka hale: 16 m → 6 + 6 + 4. Vraća [{ od, do }]. */
export function getKomadiRoznjace(length, sipka = SIPKA_ROZNJACE) {
  const komadi = []
  for (let od = 0; length - od > 0.01; od += sipka) komadi.push({ od, do: Math.min(length, od + sipka) })
  return komadi
}

/** "2 × 6 m + 1 × 4 m" */
export function opisKomadaRoznjace(length) {
  const komadi = getKomadiRoznjace(length)
  const celih = komadi.filter((k) => k.do - k.od > SIPKA_ROZNJACE - 0.01).length
  const ostatak = komadi.length > celih ? Math.round((length - celih * SIPKA_ROZNJACE) * 100) / 100 : 0
  return [celih && `${celih} × ${SIPKA_ROZNJACE} m`, ostatak && `1 × ${String(ostatak).replace('.', ',')} m`].filter(Boolean).join(' + ')
}
