/*
 * Sneg na tlu sk (kN/m²) i osnovna brzina vetra vb,0 (m/s) po mestima: tabele iz srpskih priloga uz
 * SRPS EN 1991-1-3/NA:2017 i SRPS EN 1991-1-4/NA:2017 (nadmorska visina mesta je već uračunata).
 * Red: naziv, sk, vb, nadmorska visina (m), geografska širina i dužina.
 */
export const MESTA = [
  ['Banatski Karlovac', 1, 23, 100, 45.05, 21.02], ['Bačka Palanka', 1, 19, 83, 45.25, 19.39], ['Bečej', 1, 19, 77, 45.62, 20.03],
  ['Beograd', 1, 21, 132, 44.82, 20.46], ['Bor', 2, 19, 381, 44.08, 22.10], ['Bosilegrad', 2.5, 21, 696, 42.50, 22.47],
  ['Brus', 1.5, 23, 429, 43.38, 21.03], ['Čačak', 1, 19, 242, 43.89, 20.35], ['Ćuprija', 1.5, 19, 123, 43.92, 21.37],
  ['Dimitrovgrad', 1.5, 21, 450, 43.02, 22.78], ['Gnjilane', 1, 21, 508, 42.46, 21.47], ['Jagodina', 1, 19, 111, 43.98, 21.26],
  ['Kikinda', 1, 19, 73, 45.82, 20.46], ['Kladovo', 1.5, 21, 67, 44.60, 22.61], ['Knjaževac', 1, 19, 220, 43.57, 22.26],
  ['Kopaonik', 8, 29, 1710, 43.29, 20.81], ['Kosovska Mitrovica', 1.5, 25, 500, 42.89, 20.87], ['Kragujevac', 1, 19, 180, 44.01, 20.92],
  ['Kraljevo', 1, 19, 207, 43.72, 20.69], ['Kruševac', 1, 19, 137, 43.58, 21.33], ['Kuršumlija', 1, 21, 366, 43.14, 21.27],
  ['Lazarevac', 1, 19, 161, 44.38, 20.26], ['Leskovac', 1, 19, 228, 43.00, 21.95], ['Loznica', 1, 19, 142, 44.53, 19.23],
  ['Ljubovija', 1, 19, 174, 44.19, 19.37], ['Negotin', 1.5, 19, 42, 44.23, 22.53], ['Niš', 1, 19, 202, 43.32, 21.90],
  ['Novi Sad', 1, 21, 84, 45.26, 19.83], ['Obrenovac', 1, 19, 76, 44.67, 20.22], ['Odžaci', 1, 19, 87, 45.52, 19.27],
  ['Pančevo', 1, 21, 80, 44.87, 20.65], ['Peć', 1, 23, 505, 42.66, 20.29], ['Pirot', 1, 19, 367, 43.15, 22.59],
  ['Požarevac', 1, 23, 94, 44.62, 21.19], ['Požega', 1, 19, 315, 43.85, 20.05], ['Priboj', 1, 19, 392, 43.58, 19.53],
  ['Prizren', 1, 21, 402, 42.21, 20.74], ['Priština', 1.5, 23, 573, 42.67, 21.17], ['Prokuplje', 1, 19, 273, 43.23, 21.59],
  ['Raška', 1, 23, 413, 43.29, 20.61], ['Ruma', 1, 21, 111, 45.00, 19.83], ['Senta', 1, 19, 92, 45.93, 20.09],
  ['Sjenica', 2, 21, 1038, 43.27, 20.00], ['Smederevo', 1, 23, 72, 44.66, 20.93], ['Smederevska Palanka', 1, 21, 125, 44.37, 20.96],
  ['Sokobanja', 1.5, 19, 400, 43.64, 21.87], ['Sombor', 1, 19, 89, 45.78, 19.12], ['Sremska Mitrovica', 1, 19, 82, 44.97, 19.61],
  ['Subotica', 1, 19, 109, 46.10, 19.67], ['Šabac', 1, 19, 65, 44.76, 19.69], ['Ub', 1, 19, 162, 44.45, 20.07],
  ['Valjevo', 1, 19, 185, 44.27, 19.88], ['Veliko Gradište', 1.5, 25, 82, 44.75, 21.52], ['Vranje', 1, 19, 487, 42.55, 21.90],
  ['Vrbas', 1, 19, 78, 45.57, 19.64], ['Vršac', 1, 27, 101, 45.12, 21.30], ['Zaječar', 1.5, 19, 144, 43.90, 22.28],
  ['Zlatibor', 2.5, 21, 1028, 43.73, 19.70], ['Zrenjanin', 1, 19, 76, 45.38, 20.39],
].map(([naziv, sk, vb, visina, lat, lon]) => ({ naziv, sk, vb, visina, lat, lon }))

export const KARTA_SNEGA = 'https://www.dlubal.com/en/load-zones-for-snow-wind-earthquake/snow-srps-en-1991-1-3.html'
export const KARTA_VETRA = 'https://www.dlubal.com/en/load-zones-for-snow-wind-earthquake/wind-srps-en-1991-1-4.html'
/** Ista karta, otvorena na datom mestu */
export const kartaKod = (karta, m) => (m?.lat ? `${karta}?&center=${m.lat},${m.lon}&zoom=11&marker=${m.lat},${m.lon}` : karta)

/*
 * MESTA KOJIH NEMA U TABELI. Zvanična karta postoji samo kao slika, pa se vrednost procenjuje iz najbližih mesta iz tabele:
 * razlika u visini se preračuna krivom g(A) = 0,175·(1 + (A/256)²) (oblik iz EN 1991-1-3, prilog C), uzme se najnepovoljnije od
 * najviše tri najbliža mesta i zaokruži na prvi veći razred karte. Ispod najmanjeg što tabela daje za tu visinu (1,0 do 500 m,
 * pa pravo do 2,0 na 1038 m, Sjenica) se ne ide. Provera (test): kad se svako od 59 mesta proceni
 * bez svoje vrednosti, 57 izađe tačno ili više, a manje samo Ćuprija i Veliko Gradište (1,0 umesto 1,5).
 */
const RAZREDI = [1, 1.5, 2, 2.5, 3, 4, 6, 8] // razredi karte snega
const POLA_RAZREDA = { 1: 0, 1.5: 0.25, 2: 0.25, 2.5: 0.25, 3: 0.25, 4: 0.5, 6: 1, 8: 1 }
const g = (A) => 0.175 * (1 + (A / 256) ** 2)
const naRazred = (x) => RAZREDI.find((r) => x <= r + 0.1) ?? 8
const najmanje = (visina) => 1 + Math.max(0, visina - 500) / 538
const preracunaj = (m, visina) => m.sk - POLA_RAZREDA[m.sk] + g(visina) - g(m.visina)

/** Rastojanje u km */
export function razdaljina(a, b) {
  const rad = Math.PI / 180
  return 6371 * Math.hypot((b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad), (b.lat - a.lat) * rad)
}

const najblizaDo3 = (lista) => {
  const d0 = lista[0].d
  const krug = d0 < 8 ? 8 : Math.max(1.8 * d0, 25)
  return lista.slice(0, 3).filter((x) => x.d <= krug)
}

/** Sneg i vetar za mesto { naziv, lat, lon, visina }. zvanicno: broj je iz tabele, inače je procena. */
export function teretZaMesto(mesto, tabela = MESTA) {
  const red = tabela.map((m) => ({ m, d: razdaljina(mesto, m) })).sort((a, b) => a.d - b.d)
  const svoje = red[0].d < 3 && red[0].m.naziv === mesto.naziv ? red[0].m : null
  if (svoje) {
    if (mesto.visina <= svoje.visina + 50) return { sk: svoje.sk, vb: svoje.vb, zvanicno: true }
    return { sk: Math.max(svoje.sk, naRazred(preracunaj(svoje, mesto.visina))), vb: svoje.vb, zvanicno: false }
  }
  const sk = naRazred(Math.max(najmanje(mesto.visina), ...najblizaDo3(red).map(({ m }) => preracunaj(m, mesto.visina))))
  // Kopaonik je vrh planine, njegov vetar ne važi za doline oko njega
  const vb = Math.max(...najblizaDo3(red.filter(({ m }) => m.naziv !== 'Kopaonik' || mesto.visina >= 900)).map(({ m }) => m.vb))
  return { sk, vb, zvanicno: false }
}

/* PRETRAGA. naselja.json: Wikidata (CC0) i GeoNames (CC BY 4.0), visine proverene prema SRTM. Prvo mesta iz tabele, pa opštinska, pa ostala. */
const CIRILICA = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'č', џ: 'dž', ш: 'š',
}
/** Bez kvačica, velikih slova i ćirilice */
export const obicno = (s) => s.toLowerCase().replace(/[а-џ]/g, (c) => CIRILICA[c] ?? c).replace(/đ/g, 'dj').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()

export function raspakujNaselja({ okruzi, opstinskih, mesta }) {
  return mesta.split(';').map((red, i) => {
    const [naziv, o, visina, lat, lon] = red.split(',')
    const kljuc = obicno(naziv)
    return { naziv, okrug: okruzi[o], visina: +visina, lat: lat / 100, lon: lon / 100, vece: i < opstinskih, kljuc, kljuc2: kljuc.replace(/dj/g, 'd') }
  })
}

export function nadjiNaselja(naselja, upit, najvise = 6) {
  const q = obicno(upit)
  if (q.length < 2) return []
  const rang = (k) => (k === q ? 0 : k.startsWith(q) ? 1 : k.includes(` ${q}`) ? 2 : k.includes(q) ? 3 : 9)
  return naselja
    .map((n, i) => ({ n, i, r: Math.min(rang(n.kljuc), rang(n.kljuc2)) }))
    .filter((x) => x.r < 9)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, najvise)
    .map((x) => x.n)
}

/** Najbliže veće mesto, da se razlikuju sela sa istim imenom */
export function blizuCega(naselja, n) {
  let naj = null
  for (const v of naselja) {
    if (!v.vece) break
    if (v === n || v.naziv === n.naziv) continue
    const d = razdaljina(v, n)
    if (!naj || d < naj.d) naj = { d, naziv: v.naziv }
  }
  return naj?.naziv
}
