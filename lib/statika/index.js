import { napraviModel } from './model.js'
import { resiModel, E } from './mke.js'
import { pripremiProveru, granicniSneg, granicniVetar, primeniPridrzanje, proveriStope, GRUPE } from './provera.js'
import { preporuciTemelje } from './temelji.js'
import { samoprovera } from './samoprovera.js'

import { TRAZENI_FAKTOR } from './opterecenja.js'

export * from './opterecenja.js'
export * from './mesta.js'
export { GRUPE, preporuciTemelje }

const najveciUdeo = (rez) => Math.max(...rez.tabela.flatMap((t) => ['sneg', 'vetar', 'oba'].map((k) => t[k]?.udeo || 0)))

/**
 * Kompletan proračun jedne hale. cfg je opisan u model.js.
 * Uz plocaSpojaMm se prvo proba uobičajen zglob na vrhu stuba. Ako tako ne prolazi, računa se stvarna vijčana veza, koja rasterećuje
 * stub a više opterećuje binder, i uzima se povoljniji od ta dva proračuna; oba su u ravnoteži, a ploča popušta pre vijaka.
 */
export function izracunajStatiku(cfg) {
  const { plocaSpojaMm, ...zglob } = cfg
  const rez = izracunajJedan(zglob)
  if (!plocaSpojaMm || najveciUdeo(rez) <= 1 / TRAZENI_FAKTOR) return rez
  const saVezom = izracunajJedan(cfg)
  return najveciUdeo(saVezom) < najveciUdeo(rez) ? saVezom : rez
}

function izracunajJedan(cfg) {
  const model = napraviModel(cfg)
  const resenje = resiModel(model)
  primeniPridrzanje(model, resenje)
  const provera = pripremiProveru(model, resenje)
  const kontrole = samoprovera(model, resenje)

  const vrste = { sneg: ['G', 'S'], vetar: ['W'], oba: ['SW'] }
  const rezultati = Object.fromEntries(Object.entries(vrste).map(([k, v]) => [k, { ...provera.proveri(v), udeo: provera.udeoSnage(v) }]))
  const tabela = {}
  const najgori = {}
  for (const [k, { u, komb, udeo }] of Object.entries(rezultati)) {
    najgori[k] = { u: 0 }
    model.stapovi.forEach((st, e) => {
      if (st.grupa === 'veza') return
      const red = (tabela[st.grupa] ??= { grupa: st.grupa, naziv: GRUPE[st.grupa], profil: opisPreseka(st, model) })
      const udeoDo = Math.max(red[k]?.udeo || 0, udeo[e])
      if (!(red[k]?.u >= u[e])) red[k] = { u: u[e], e }
      red[k].udeo = udeoDo // deo snage koji troše propisani sneg i vetar, 1/faktor
      if (u[e] > najgori[k].u) najgori[k] = { u: u[e], e, komb: komb[e], grupa: st.grupa }
    })
  }
  const redosled = Object.keys(GRUPE)
  const stope = proveriStope(model, resenje, provera)
  return {
    model, resenje, provera, kontrole, najgori,
    uSamoSneg: rezultati.sneg.u, udeoSamoSneg: rezultati.sneg.udeo,
    tabela: Object.values(tabela).sort((a, b) => redosled.indexOf(a.grupa) - redosled.indexOf(b.grupa)),
    granicni: granicniSneg(model, provera),
    granicniVetar: granicniVetar(provera), // udeo zadatog pritiska vetra
    stopa: stope.reduce((b, x) => (x.u > b.u ? x : b)),
    temelj: {
      pritisak: Math.max(...stope.map((x) => x.maxPritisak)),
      odizanje: Math.max(...stope.map((x) => x.maxOdizanje)),
      horizontalna: Math.max(...stope.map((x) => x.maxH)),
      moment: Math.max(...stope.map((x) => x.M)),
    },
    ugibi: getUgibi(model, resenje),
    // Šta drži bindere da se ne prevrnu duž hale
    prevrtanje: {
      alfa: provera.prevrtanje.alfa, krovneZatege: Boolean(cfg.zatege?.krov.polja.some((p) => p.izabrano)),
    },
  }
}

function opisPreseka(st, model) {
  if (st.grupa === 'spoj') return `ploče ${model.cfg.plocaSpojaMm} mm, M16`
  return st.grupa === 'zatega' ? st.presek.naziv : `${st.presek.tip}×${(st.presek.t * 1000).toFixed(1)}`
}

// Granično stanje upotrebljivosti: ugib bindera i rožnjača (L/200), bočno pomeranje vrha stuba (h/150)
function getUgibi(model, resenje) {
  const { slucajevi, okviri, strane, stubovi, cfg, mesta, presekRoznjace, razmak, mere } = model
  const u = (s, c, d) => resenje.pomeranja[s][6 * c + d]
  const G = slucajevi.findIndex((s) => s.vrsta === 'G')
  const S = slucajevi.map((s, i) => i).filter((i) => slucajevi[i].vrsta === 'S')
  const W = slucajevi.map((s, i) => i).filter((i) => slucajevi[i].vrsta === 'W')
  let binder = 0
  let konzola = { w: 0, L: 1 } // deo bindera preko uvučenog stuba
  for (const s of S) for (const o of okviri) {
    const w = (c) => u(G, c, 1) + u(s, c, 1)
    const [p, q] = strane.map((st) => ({ z: st.z, w: w(o.donji.get(st.z)) }))
    if (!cfg.streha?.stub) for (const [id, { kraj, zKraj }] of Object.entries(o.uzStub)) { // binderić strehe bez stubova na kraju
      const st = id === 'pozadi' ? p : q
      const [pad, L] = [st.w - w(kraj), Math.abs(zKraj - st.z)]
      if (pad / L > konzola.w / konzola.L) konzola = { w: pad, L }
    }
    for (const [z, c] of o.donji) {
      if (z <= p.z || z >= q.z) {
        const L = z <= p.z ? p.z - z : z - q.z
        const pad = w(z <= p.z ? o.donji.get(p.z) : o.donji.get(q.z)) - w(c)
        if (L > 0.3 && pad / L > konzola.w / konzola.L) konzola = { w: pad, L }
        continue
      }
      binder = Math.max(binder, p.w + ((z - p.z) / (q.z - p.z)) * (q.w - p.w) - w(c))
    }
  }
  let vrh = 0
  let odnos = -1
  let hVrha = cfg.height
  for (const s of W) for (const st of stubovi) {
    const c = st.cvorovi[st.cvorovi.length - 1]
    const d = Math.hypot(u(G, c, 0) + u(s, c, 0), u(G, c, 2) + u(s, c, 2))
    if (d / st.hStuba > odnos) { odnos = d / st.hStuba; vrh = d; hVrha = st.hStuba }
  }
  let roznjaca = 0
  for (const s of S) mesta.forEach((_, k) => {
    const q = slucajevi[G].poRoznjaci[k][0] + slucajevi[s].poRoznjaci[k][0]
    roznjaca = Math.max(roznjaca, (5 * q * Math.cos(mere.ugao) * razmak ** 4) / (384 * E * presekRoznjace.I1))
  })
  return {
    // Za konzolu važi dvostruka dužina; prikazuje se ono što je bliže preporuci
    binder: konzola.w / (2 * konzola.L) > binder / (strane[1].z - strane[0].z)
      ? { mm: konzola.w * 1000, dozvoljeno: (2 * konzola.L * 1000) / 200 } : { mm: binder * 1000, dozvoljeno: ((strane[1].z - strane[0].z) * 1000) / 200 },
    roznjaca: { mm: roznjaca * 1000, dozvoljeno: (razmak * 1000) / 200 },
    stub: { mm: vrh * 1000, dozvoljeno: (hVrha * 1000) / 150 },
  }
}

/**
 * Podaci za animaciju. rezim: 'sneg' | 'vetar' | 'oba'; smer: null (najgori) ili 'z+', 'z-', 'x+', 'x-'.
 * Vraća delove štapova (početna i krajnja tačka) sa pomeranjima od G, S i W, i iskorišćenost na početku i pri punom opterećenju.
 */
export function pripremiPrikaz(rez, rezim, smer = null) {
  const { model, resenje, provera, najgori } = rez
  const { stapovi, cvorovi, slucajevi, mesta, presekRoznjace } = model
  const odgovara = (k) => (rezim === 'sneg' ? k.vrsta === 'S' || k.vrsta === 'G' : k.vrsta === (rezim === 'vetar' ? 'W' : 'SW') && (!smer || slucajevi[k.w].smer === smer))
  const puno = provera.proveri(odgovara)
  const samoG = provera.proveri(['G'])
  let e = 0
  puno.u.forEach((v, i) => { if (v > puno.u[e]) e = i })
  const komb = provera.kombinacije[puno.komb[e]]
  const iG = slucajevi.findIndex((s) => s.vrsta === 'G')
  const iS = rezim === 'vetar' ? null : slucajevi.findIndex((s) => s.vrsta === 'S') // sneg po celom krovu
  const iW = rezim === 'sneg' ? null : komb?.w
  const polja = [iG, iS, iW]

  const delovi = [] // { e, a: [x,y,z], b, da: [G, S, W], db }
  stapovi.forEach((st, ei) => {
    if (st.grupa === 'veza') return
    const [A, B] = [cvorovi[st.i], cvorovi[st.j]]
    const L = resenje.duzine[ei]
    const [ex, ey, ez] = resenje.ose[ei]
    const prav = st.grupa === 'zatega' || st.grupa === 'kosnik'
    const brojDelova = prav ? 1 : st.grupa === 'roznjaca' ? 6 : L > 0.5 ? 3 : 1
    // Pomeranje tačke na štapu: kubna elastična linija iz pomeranja i obrtanja krajeva
    const pomeranje = (s, t) => {
      if (s == null) return [0, 0, 0]
      const U = resenje.pomeranja[s]
      const lok = (c, o) => [ex, ey, ez].map((osa) => osa[0] * U[6 * c + o] + osa[1] * U[6 * c + o + 1] + osa[2] * U[6 * c + o + 2])
      const [ui, uj] = [lok(st.i, 0), lok(st.j, 0)]
      let v, w
      const u = ui[0] + t * (uj[0] - ui[0])
      if (prav || st.grupa === 'roznjaca') {
        v = ui[1] + t * (uj[1] - ui[1])
        w = ui[2] + t * (uj[2] - ui[2])
        if (st.grupa === 'roznjaca') {
          const q = slucajevi[s].poRoznjaci[st.mesto][st.okvir] * (slucajevi[s].upravno ? 1 : Math.cos(model.mere.ugao))
          v -= ((q * L ** 4) / (24 * E * presekRoznjace.I1)) * (t - 2 * t ** 3 + t ** 4)
        }
      } else {
        const [ri, rj] = [lok(st.i, 3), lok(st.j, 3)]
        const h = [1 - 3 * t ** 2 + 2 * t ** 3, L * (t - 2 * t ** 2 + t ** 3), 3 * t ** 2 - 2 * t ** 3, L * (t ** 3 - t ** 2)]
        v = h[0] * ui[1] + h[1] * ri[2] + h[2] * uj[1] + h[3] * rj[2]
        w = h[0] * ui[2] - h[1] * ri[1] + h[2] * uj[2] - h[3] * rj[1]
      }
      return [0, 1, 2].map((d) => ex[d] * u + ey[d] * v + ez[d] * w)
    }
    // Rožnjača se crta na pojasu, a u modelu je u njegovoj osi
    let pomak = [0, 0, 0]
    if (st.grupa === 'roznjaca') {
      const m = mesta[st.mesto]
      const iznad = (model.mere.H + model.purlinH) / 2
      const nagib = m.smer * model.mere.ugao
      pomak = [0, Math.cos(nagib) * iznad + (m.z - m.zCvor) * Math.tan(nagib), m.z - m.zCvor - Math.sin(nagib) * iznad]
    }
    const tacka = (t) => [A.x + t * (B.x - A.x) + pomak[0], A.y + t * (B.y - A.y) + pomak[1], A.z + t * (B.z - A.z) + pomak[2]]
    for (let k = 0; k < brojDelova; k++) {
      const [t1, t2] = [k / brojDelova, (k + 1) / brojDelova]
      delovi.push({ e: ei, a: tacka(t1), b: tacka(t2), da: polja.map((s) => pomeranje(s, t1)), db: polja.map((s) => pomeranje(s, t2)) })
    }
  })

  // Krovna površina za sneg: rožnjače × binderi
  const krov = mesta.map((m) => model.okviri.map((o) => {
    const c = o.gornji.get(m.zCvor)
    return { x: cvorovi[c].x, y: cvorovi[c].y, z: m.z, d: polja.map((s) => (s == null ? [0, 0, 0] : [0, 1, 2].map((k) => resenje.pomeranja[s][6 * c + k]))) }
  }))

  // Strelice vetra: sile po čvorovima krova i po sredini stubova
  const strelice = []
  if (iW != null) {
    const sl = slucajevi[iW]
    const zbir = new Map()
    for (const [c, f] of sl.cvorne) {
      const z = zbir.get(c) || [0, 0, 0]
      zbir.set(c, [z[0] + f[0], z[1] + f[1], z[2] + f[2]])
    }
    for (const [c, f] of zbir) strelice.push({ p: [cvorovi[c].x, cvorovi[c].y, cvorovi[c].z], f })
    for (const [k, q] of sl.linijske) {
      const [a, b] = [cvorovi[stapovi[k].i], cvorovi[stapovi[k].j]]
      strelice.push({ p: [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2], f: q.map((v) => v * resenje.duzine[k]) })
    }
  }
  let maxPomeraj = 0
  for (const d of delovi) {
    const v = [0, 1, 2].map((k) => d.da[0][k] + d.da[1][k] + d.da[2][k])
    maxPomeraj = Math.max(maxPomeraj, Math.hypot(...v))
  }
  return {
    delovi, krov, strelice, maxPomeraj, uPocetno: samoG.u, uPuno: puno.u, udeoPuno: provera.udeoSnage(odgovara), najgoriStap: e, komb,
    miSnega: iS == null ? null : slucajevi[iS].mi, smer: iW == null ? null : slucajevi[iW].smer,
    maxU: puno.u[e], grupa: stapovi[e].grupa,
  }
}
