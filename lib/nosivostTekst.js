import { TRAZENI_FAKTOR, cmSnega, kgNaKrovu, udarKmh } from './statika/opterecenja.js'

const metri = (v) => String(v).replace('.', ',')
const na5 = (v) => Math.floor(v / 5 + 1e-6) * 5
const evri = (v) => `${Math.round(v).toLocaleString('de-DE')} €`

/** Kako su zatvoreni zidovi u proračunu: 'otvorena', 'zatvorena' ili 'delimicno' */
export function zatvorenostHale(rez) {
  if (!rez.model.zatvorena) return 'otvorena'
  const polja = (rez.model.cfg.letve?.zidovi || []).flatMap((z) => z.polja)
  return polja.every((p) => p.izabrano) ? 'zatvorena' : 'delimicno'
}

/** Na koliko godina se u proseku javi vetar sa datim delom propisanog (50-godišnjeg) pritiska: EN 1991-1-4, izraz 4.2, K = 0,2 i n = 0,5 */
export const periodVetra = (deo) => 1 / (1 - Math.exp(-Math.exp((1 - deo * (1 - 0.2 * Math.log(-Math.log(0.98)))) / 0.2)))

/** Isto za sneg: EN 1991-1-3, prilog D. Koeficijent varijacije 0,4 je oprezan za naše krajeve; veći bi dao ređi sneg. */
const V = 0.4
export const periodSnega = (deo) => 1 / (1 - Math.exp(-Math.exp((1 - deo * (1 + 2.5923 * V)) / ((V * Math.sqrt(6)) / Math.PI) - 0.57722)))

function kolikoCesto(godina) {
  if (godina < 1.5) return 'skoro svake godine'
  const n = godina < 10 ? Math.round(godina) : Math.round(godina / 5) * 5
  return `otprilike jednom u ${n} ${n < 5 ? 'godine' : 'godina'}`
}

/**
 * Sneg i vetar koje hala ispod propisa drži zajedno, sa celom rezervom od 1,5, i koliko često takvi dolaze.
 * udeo: deo snage najslabijeg dela pod propisanim teretom (1/faktor); on raste srazmerno sa teretom, pa je dovoljno smanjiti teret.
 */
export function kolikoDrzi(rez, udeo) {
  const { sk, qp } = rez.model
  const deo = Math.min(1, 1 / (TRAZENI_FAKTOR * udeo))
  const sneg = na5(kgNaKrovu(sk * deo))
  const vetar = na5(udarKmh(qp * deo))
  const godinaVetar = periodVetra((vetar / udarKmh(qp)) ** 2)
  return { sneg, cm: na5(sneg / 2), vetar, godinaVetar, cestoSneg: kolikoCesto(periodSnega(sneg / kgNaKrovu(sk))), cestoVetar: kolikoCesto(godinaVetar) }
}

/** Ispod ovoga se tekst za kupca ne pravi: toliki sneg ili vetar dolazi praktično svake godine */
export const dovoljnoZaTekst = (drzi) => drzi.sneg >= 25 && drzi.godinaVetar >= 1.5

const ZIDOVI = {
  otvorena: 'Računato je da je hala otvorena, bez zidova. Ako je kasnije zatvarate, javite nam se pre toga, jer vetar tada više opterećuje konstrukciju.',
  delimicno: 'Računato je sa zidovima kao na slici. Ako zatvarate još neki deo, javite nam se pre toga, jer vetar tada više opterećuje konstrukciju.',
  zatvorena: 'Računato je da je hala zatvorena sa svih strana.',
}

/**
 * Tekst za kupca: koliko snega i vetra konstrukcija drži.
 * rez: rezultat izracunajStatiku; p: podešavanja opterećenja; faktor: sigurnosni faktor najslabijeg dela kao tekst.
 * zatege: { uCeni } za izabrane, ili { cena } za one koje proračun podrazumeva dok se mesto ne dogovori
 * ispod: samo za halu koja ne ispunjava propis: { udeo, cena, jaca: { cena, opis: [], faktor, saZategama } | null }
 */
export function tekstNosivosti({ rez, p, faktor, zatege = null, ispod = null }) {
  const { length, width, height } = rez.model.cfg
  const { sk, qp } = rez.model
  const sneg = kgNaKrovu(sk)
  const tona = Math.round((sneg * length * width) / 1000)
  const naslov = `Koliko drži konstrukcija ${metri(length)}m x ${metri(width)}m x ${metri(height)}m`
  const teret = `- sneg od ${sneg} kg po kvadratu krova, što je oko ${cmSnega(sk)} cm slegnutog snega, ukupno oko ${tona} t na celom krovu
- vetar sa udarima do ${Math.round(udarKmh(qp))} km/h`
  const zidovi = ZIDOVI[zatvorenostHale(rez)]
  const saZategama = zatege && (zatege.uCeni
    ? 'Brojevi važe sa zategama u krst (X) iz ponude.'
    : `Brojevi važe kad se ugrade zatege u krst (X) u jednom polju po dužini hale. Mesto biramo zajedno, da ne smetaju vratima. ${!ispod ? 'Nisu uračunate u cenu' : ispod.jaca?.saZategama ? 'U jeftiniju varijantu nisu uračunate' : 'Nisu uračunate u ove cene'} i koštaju ${zatege.cena}.`)
  const pedeset = p.rucno
    ? 'Propis za svako mesto daje takozvani 50-godišnji sneg i vetar, to jest toliko jake da se u proseku javljaju jednom u 50 godina. Pre gradnje proverite da za vaše mesto nisu veći od ovih.'
    : `To je takozvani 50-godišnji sneg i vetar: toliko jaki se u proseku javljaju jednom u 50 godina. ${p.zvanicno ? 'Vrednosti su iz Evrokoda, propisa po kom se računaju građevine u Srbiji.' : 'Vrednosti su procenjene po Evrokodu, prema najbližim mestima iz propisa i nadmorskoj visini.'}`

  if (!ispod) {
    const samoSneg = rez.granicni ? na5(kgNaKrovu(rez.granicni)) : 0
    return [
      naslov,
      `Konstrukcija je računata za ${p.rucno ? 'ovaj sneg i vetar' : `najjači sneg i vetar koji se očekuju u mestu ${p.mesto}`}:\n${teret}`,
      pedeset,
      `I to nije granica, jer postoji i rezerva, takozvani sigurnosni faktor. Kod ove konstrukcije je ${faktor}, što znači da bi izdržala ${faktor} puta veći teret od navedenog.${faktor === '1,5' ? ' Toliku rezervu traži propis.' : ' Propis traži najmanje 1,5.'}`,
      samoSneg >= sneg * 1.1 && `Kad nema jakog vetra, na krovu sme da bude i do ${samoSneg} kg snega po kvadratu (oko ${cmSnega(rez.granicni)} cm slegnutog), a da cela propisana rezerva ostane.`,
      saZategama,
      zidovi,
      'Proračun važi za konstrukciju iz ponude, montiranu po uputstvu i dobro usidrenu u beton. Ako vam treba građevinska dozvola, projekat i konačan proračun potpisuje ovlašćeni inženjer.',
    ].filter(Boolean).join('\n\n')
  }

  const { udeo, cena, jaca } = ispod
  const drzi = kolikoDrzi(rez, udeo)
  const vise = jaca ? jaca.cena - cena : 0
  return [
    naslov,
    `Propis traži da konstrukcija izdrži takozvani 50-godišnji sneg i vetar, toliko jake da se u proseku javljaju jednom u 50 godina, i da povrh toga ima rezervu od 1,5 puta. ${p.rucno ? 'Ovde je uzet' : `Za mesto ${p.mesto} to je`} sneg od ${sneg} kg po kvadratu krova (oko ${cmSnega(sk)} cm slegnutog snega) i vetar sa udarima do ${Math.round(udarKmh(qp))} km/h.${p.rucno || p.zvanicno ? '' : ' Vrednosti su procenjene prema najbližim mestima iz propisa.'}`,
    `Jeftinija varijanta, ${evri(cena)}
Računata je za slabiji sneg i vetar od toga, sa istom rezervom od 1,5 puta:
- sneg do ${drzi.sneg} kg po kvadratu (oko ${drzi.cm} cm), a jači dolazi ${drzi.cestoSneg}
- vetar do ${drzi.vetar} km/h, a jači dolazi ${drzi.cestoVetar}
${udeo > 1
    ? '50-godišnji sneg i vetar po proračunu ne izdržava, pa bi tada mogla da se ošteti ili da padne.'
    : `50-godišnji sneg i vetar po proračunu izdržava, ali sa rezervom od ${faktor} umesto 1,5 puta.`}
Zato ne ispunjava propis i nije za prostor u kom ljudi rade ili borave. Sneg sa krova treba skidati pre nego što pređe ${drzi.cm} cm, a kad je najavljen jači vetar, niko ne treba da boravi u hali.`,
    jaca
      ? [
          `Varijanta po propisu, ${evri(jaca.cena)}${vise > 0 ? ` (${evri(vise)} više)` : ''}`,
          `Drži sve što propis traži, sa rezervom od ${jaca.faktor} puta.`,
          `Razlika: ${jaca.opis.join(', ')}.`,
        ].join('\n')
      : 'Varijantu koja ispunjava propis možemo da izračunamo na vaš zahtev.',
    saZategama,
    zidovi,
    'Proračun važi za konstrukciju montiranu po uputstvu i dobro usidrenu u beton. Za građevinsku dozvolu mora varijanta po propisu, uz projekat koji potpisuje ovlašćeni inženjer.',
  ].filter(Boolean).join('\n\n')
}
