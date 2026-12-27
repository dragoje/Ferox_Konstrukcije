import { iskoriscenostUToku, tokOpterecenja, PUNO_OPTERECENJE, TRAJANJE } from './StatikaScena'

// Snimak opterećenja za kupca, uspravno 9:16: gore hala kako se savija, ispod nje teret, tabela delova i ocena.
// Savijanje u centimetrima namerno nije ovde, ono je za vlasnika i stoji u kalkulatoru.
const [W, H] = [1080, 1920]
const IVICA = 56
const [ZAGLAVLJE, TERET, NASLOV_TABELE, OCENA, PODNOZJE] = [148, 178, 60, 132, 64]
const [SLIKA_NAJVISE, RED_NAJVISE] = [860, 84]
const ZADRZI = 3.5 // s, puno opterećenje i ocena na kraju

const T = { podloga: '#ffffff', polje: '#f3f3f0', tekst: '#111110', tiho: '#6b6b66', linija: '#dfdfda', zleb: '#dcdcd7', dobro: '#1a7f45', lose: '#b91c1c' }

const mala = (s) => s.charAt(0).toLowerCase() + s.slice(1)

/**
 * puno: iskorišćenost po štapu za najgori pravac vetra (bez obzira na to koji se pravac vidi na slici), da ocena važi za celu halu.
 * Vraća sve što se u kadru ne menja, i mere kadra.
 */
export function pripremiSnimak({ rez, puno, pocetno, rezim, GRUPE, naslov, mesto, sneg, vetar }) {
  const { stapovi } = rez.model
  const redovi = rez.tabela
    .map((r) => ({ naziv: GRUPE[r.grupa], profil: r.profil.replace(/x/g, ' × ').replace(/×(?=\d+\.)/, ' × ').replace('.', ','), stapovi: stapovi.map((_, e) => e).filter((e) => stapovi[e].grupa === r.grupa) }))
    .map((r) => ({ ...r, kraj: Math.max(...r.stapovi.map((e) => puno[e])) }))
  const slabi = redovi.filter((r) => r.kraj > 1)
  const drzi = { sneg: 'Hala drži ovaj sneg', vetar: 'Hala drži ovaj vetar', oba: 'Hala drži sneg i vetar zajedno' }[rezim]
  const tereti = [
    rezim !== 'vetar' && { naziv: 'Sneg na krovu', vrednost: sneg, jedinica: 'kg/m²', od: 'sneg' },
    rezim !== 'sneg' && { naziv: 'Udari vetra', vrednost: vetar, jedinica: 'km/h', od: 'vetar' },
  ].filter(Boolean)
  const stalno = ZAGLAVLJE + TERET + NASLOV_TABELE + OCENA + PODNOZJE
  const red = Math.min(RED_NAJVISE, (H - stalno - 600) / redovi.length)
  const slika = Math.min(SLIKA_NAJVISE, 2 * Math.floor((H - stalno - red * redovi.length) / 2))
  return {
    rezim, redovi, tereti, naslov, uSneg: rez.uSamoSneg, puno, pocetno, podnaslov: `Provera nosivosti, ${mesto}`,
    ocena: slabi.length ? { ok: false, tekst: `Preslabo: ${slabi.map((r) => mala(r.naziv)).join(', ')}` } : { ok: true, tekst: drzi },
    // Ako delova ima malo, ostatak visine ide u razmak oko tabele
    mere: { w: W, h: H, slika, yslike: ZAGLAVLJE, red, vazduh: H - stalno - slika - red * redovi.length },
    pokret: PUNO_OPTERECENJE * TRAJANJE[rezim], zadrzi: ZADRZI,
  }
}

/** Mesto u animaciji za kadar: do punog opterećenja, pa stoji */
export const vremeKadra = (snimak, sekunda) => Math.min(PUNO_OPTERECENJE, (PUNO_OPTERECENJE * sekunda) / snimak.pokret)

/** crtajSliku(ctx, w, h) crta halu u svom prostoru; opisSlike i belešku o uveličanom savijanju ispod nje dodaje ovaj kadar */
export function nacrtajKadarSnimka(ctx, snimak, { t, font, logo, uvecanje, crtajSliku, opisSlike = null }) {
  const { mere, redovi, tereti, rezim } = snimak
  const desno = mere.w - IVICA
  const { sneg: kS, vetar } = tokOpterecenja(rezim, t)
  const udeo = { sneg: Math.min(1, kS), vetar: Math.min(1, Math.max(0, vetar)) }
  const kraj = t >= PUNO_OPTERECENJE - 1e-6
  // Vraća širinu, da jedinica može da stane uz broj
  const tekst = (s, x, y, { velicina, debljina = 500, boja = T.tekst, poravnanje = 'left', najvise = null }) => {
    ctx.font = `${debljina} ${velicina}px ${font}`
    let sir = ctx.measureText(s).width
    if (najvise && sir > najvise) {
      ctx.font = `${debljina} ${Math.floor((velicina * najvise) / sir)}px ${font}`
      sir = ctx.measureText(s).width
    }
    ctx.fillStyle = boja
    ctx.textAlign = poravnanje
    ctx.fillText(s, x, y)
    return sir
  }
  const pravougaonik = (x, y, w, h, boja) => { ctx.fillStyle = boja; ctx.fillRect(x, y, w, h) }
  const znak = (x, y, r, ok, krug, crta) => {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fillStyle = krug
    ctx.fill()
    ctx.strokeStyle = crta
    ctx.lineWidth = r * 0.24
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    if (ok) { ctx.moveTo(x - r * 0.42, y + r * 0.04); ctx.lineTo(x - r * 0.1, y + r * 0.36); ctx.lineTo(x + r * 0.44, y - r * 0.32) }
    else { ctx.moveTo(x, y - r * 0.5); ctx.lineTo(x, y + r * 0.1); ctx.moveTo(x, y + r * 0.48); ctx.lineTo(x, y + r * 0.49) }
    ctx.stroke()
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.textBaseline = 'alphabetic'
  pravougaonik(0, 0, mere.w, mere.h, T.podloga)

  let xt = IVICA
  if (logo) {
    const hL = 100
    const wL = (hL * logo.naturalWidth) / logo.naturalHeight
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(logo, IVICA, (ZAGLAVLJE - hL) / 2, wL, hL)
    xt += wL + 36
  }
  tekst(snimak.naslov, xt, 72, { velicina: 48, debljina: 700, boja: '#111110', najvise: desno - xt })
  tekst(snimak.podnaslov, xt, 114, { velicina: 29, debljina: 400, boja: '#6b6b66', najvise: desno - xt })

  // Hala
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, mere.yslike, mere.w, mere.slika)
  ctx.clip()
  ctx.translate(0, mere.yslike)
  crtajSliku(ctx, mere.w, mere.slika)
  ctx.restore()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.textBaseline = 'alphabetic'
  const podSlikom = { velicina: 25, debljina: 400, boja: '#6b6b66' }
  if (opisSlike) tekst(opisSlike, IVICA, mere.yslike + mere.slika - 24, podSlikom)
  if (uvecanje > 1) tekst(`Savijanje na slici uveličano ${uvecanje} puta`, desno, mere.yslike + mere.slika - 24, { ...podSlikom, poravnanje: 'right' })

  // Teret: veliki brojevi rastu zajedno sa opterećenjem
  let y = mere.yslike + mere.slika
  pravougaonik(0, y, mere.w, TERET, T.polje)
  const razmak = 64
  const kolona = (n) => (desno - IVICA - (n - 1) * razmak) / n
  tereti.forEach((q, i) => {
    const s = kolona(tereti.length)
    const x = IVICA + i * (s + razmak)
    tekst(q.naziv, x, y + 48, { velicina: 28, debljina: 500, boja: T.tiho })
    const sir = tekst(String(Math.round(q.vrednost * udeo[q.od])), x, y + 122, { velicina: 76, debljina: 700 })
    tekst(q.jedinica, x + sir + 14, y + 122, { velicina: 32, debljina: 500 })
    pravougaonik(x, y + 146, s, 6, T.zleb)
    pravougaonik(x, y + 146, s * udeo[q.od], 6, T.tekst)
  })
  y += TERET + mere.vazduh * 0.5

  // Tabela: puna traka je granica propisa
  const [xProfil, xTrake, wTrake, xProcenat, xZnaka] = [410, 660, 200, 964, desno - 18]
  const glava = { velicina: 25, debljina: 500, boja: T.tiho }
  tekst('Deo konstrukcije', IVICA, y + 42, glava)
  tekst('Profil u mm', xProfil, y + 42, glava)
  tekst('Iskorišćena snaga', xTrake, y + 42, glava)
  y += NASLOV_TABELE
  for (const r of redovi) {
    const u = Math.max(...r.stapovi.map((e) => iskoriscenostUToku(rezim, kS, vetar, snimak.pocetno[e], snimak.uSneg[e], snimak.puno[e])))
    const boja = u > 1 ? T.lose : T.dobro
    pravougaonik(IVICA, y, desno - IVICA, 2, T.linija)
    const osnova = y + mere.red / 2 + 12
    tekst(r.naziv, IVICA, osnova, { velicina: 32, debljina: 600, najvise: xProfil - IVICA - 20 })
    tekst(r.profil, xProfil, osnova, { velicina: 29, debljina: 400, boja: T.tiho, najvise: xTrake - xProfil - 20 })
    pravougaonik(xTrake, y + mere.red / 2 - 5, wTrake, 12, T.zleb)
    pravougaonik(xTrake, y + mere.red / 2 - 5, wTrake * Math.min(1, u), 12, boja)
    tekst(u > 3 ? '>300%' : `${Math.round(u * 100)}%`, xProcenat, osnova, { velicina: 32, debljina: 700, boja: u > 1 ? T.lose : T.tekst, poravnanje: 'right' })
    znak(xZnaka, y + mere.red / 2 + 1, 18, u <= 1, boja, T.podloga)
    y += mere.red
  }
  pravougaonik(IVICA, y, desno - IVICA, 2, T.linija)

  // Ocena
  y = mere.h - PODNOZJE - OCENA
  const sredina = y + OCENA / 2
  pravougaonik(0, y, mere.w, OCENA, !kraj ? T.polje : snimak.ocena.ok ? '#17693b' : '#a31515')
  if (kraj) {
    znak(IVICA + 34, sredina, 34, snimak.ocena.ok, '#ffffff', snimak.ocena.ok ? '#17693b' : '#a31515')
    tekst(snimak.ocena.tekst, IVICA + 96, sredina + 17, { velicina: 48, debljina: 700, boja: '#ffffff', najvise: desno - IVICA - 96 })
  } else {
    const uToku = rezim === 'vetar' ? 'Vetar jača' : rezim === 'sneg' || udeo.vetar < 0.02 ? 'Sneg pada na krov' : 'Uz sneg duva i vetar'
    tekst(uToku, IVICA, sredina + 15, { velicina: 42, debljina: 600, boja: T.tiho })
  }
  tekst('Kontrolni proračun po Evrokodu. Konačnu potvrdu daje statičar.', IVICA, mere.h - 24, { velicina: 24, debljina: 400, boja: T.tiho })
}
