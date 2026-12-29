/*
 * Kontrole koje se izvršavaju uz svaki proračun. Svaka poredi rezultat sa nečim što je izračunato nezavisno od njega.
 */
export function samoprovera(model, resenje) {
  const { slucajevi, stapovi, cvorovi, strane, mere, pripada, ivicaP, ivicaN, cfg } = model
  const stavke = []
  const dodaj = (naziv, greska, granica, opis) => stavke.push({ naziv, greska, granica, ok: greska <= granica, opis })

  // 1. Ravnoteža u svakom čvoru
  dodaj('Ravnoteža u svakom čvoru', Math.max(...resenje.greskaRavnoteze), 1e-4, 'zbir sila u svakom čvoru mora biti nula')

  // 2. Ukupno opterećenje = ukupne reakcije, i sile i momenti oko početka, za sve slučajeve
  let gr = 0
  slucajevi.forEach((sl, s) => {
    const P = [0, 0, 0, 0, 0, 0]
    let mera = 0
    const sila = (x, y, z, f) => {
      P[0] += f[0]; P[1] += f[1]; P[2] += f[2]
      P[3] += y * f[2] - z * f[1]; P[4] += z * f[0] - x * f[2]; P[5] += x * f[1] - y * f[0]
      mera += Math.abs(f[0]) + Math.abs(f[1]) + Math.abs(f[2])
    }
    for (const [c, f] of sl.cvorne) sila(cvorovi[c].x, cvorovi[c].y, cvorovi[c].z, f)
    for (const [e, q] of sl.linijske) {
      const [a, b] = [cvorovi[stapovi[e].i], cvorovi[stapovi[e].j]]
      sila((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, q.map((v) => v * resenje.duzine[e]))
    }
    for (const [c, r] of resenje.reakcije[s]) {
      sila(cvorovi[c].x, cvorovi[c].y, cvorovi[c].z, r)
      P[3] += r[3]; P[4] += r[4]; P[5] += r[5]
    }
    const krak = Math.max(cfg.length, cfg.width, cfg.height)
    gr = Math.max(gr, ...P.slice(0, 3).map((v) => Math.abs(v) / mera), ...P.slice(3).map((v) => Math.abs(v) / (mera * krak)))
  })
  dodaj('Opterećenje = reakcije temelja', gr, 1e-5, 'sve što deluje na halu mora da stigne u temelj')

  // 3. Težina snega: površina krova × opterećenje
  const iS = slucajevi.findIndex((q) => q.vrsta === 'S')
  let R = 0
  for (const r of resenje.reakcije[iS].values()) R += r[1]
  const rucnoS = 0.8 * model.sk * (ivicaN - ivicaP) * cfg.length
  dodaj('Težina snega ručno', Math.abs(R / rucnoS - 1), 0.005, `${rucnoS.toFixed(0)} kN = 0,8 · sk · površina krova`)

  // 4. Uzajamnost radova (Betti): sneg na pomeranjima od vetra = vetar na pomeranjima od snega
  const iW = slucajevi.findIndex((q) => q.vrsta === 'W')
  const rad = (a, b) => { // čvorne sile slučaja a na pomeranjima b, i linijske preko sila u štapovima
    let w = 0
    for (const [c, f] of slucajevi[a].cvorne) for (let d = 0; d < 6; d++) w += f[d] * resenje.pomeranja[b][6 * c + d]
    return w
  }
  const samoCvorne = slucajevi.map((q, k) => k).filter((k) => slucajevi[k].linijske.length === 0)
  const [p, q] = slucajevi[iW].linijske.length ? [samoCvorne[0], samoCvorne[1]] : [iS, iW]
  if (q != null && samoCvorne.length > 1) {
    const [w1, w2] = [rad(p, q), rad(q, p)]
    dodaj('Uzajamnost radova (Betti)', Math.abs(w1 - w2) / Math.max(1e-9, Math.abs(w1), Math.abs(w2)), 1e-5, 'krutost konstrukcije mora biti simetrična')
  }

  // 5. Binder kao prosta greda: moment od snega ručno prema sili u pojasevima × visina
  const n = model.X.length
  // Binder koji krovna zatega vezuje za susedni deli opterećenje sa njim, pa nije prosta greda: uzima se slobodan binder
  const naKrovu = new Set(model.okviri.flatMap((o) => [...o.gornji.values()]))
  const vezani = new Set(model.krstovi.flatMap(([e]) => {
    const { i: a, j: b } = stapovi[e]
    return naKrovu.has(a) && naKrovu.has(b) ? [stapovi[e].okvir, stapovi[e].okvir + 1] : []
  }))
  const slobodni = Array.from({ length: Math.max(0, n - 2) }, (_, k) => k + 1).filter((k) => !vezani.has(k))
  const i = slobodni[Math.floor(slobodni.length / 2)]
  if (i != null && !cfg.krutaVeza && !cfg.kosnici && !cfg.binderSaStrane) {
    const pojasevi = stapovi.map((s, e) => ({ s, e })).filter(({ s }) => s.okvir === i && s.grupa === 'donji')
    const zc = (strane[0].z + strane[1].z) / 2 + 0.01
    const naj = pojasevi.find(({ s }) => cvorovi[s.i].z <= zc && cvorovi[s.j].z >= zc)
    const qn = 0.8 * model.sk * pripada[i]
    const L = strane[1].z - strane[0].z
    // Rožnjače na binderiću strehe ne leže na binderu
    const naBinderu = model.mesta.filter((m) => !(model.binderici.length && m.naPrepustu))
    const [od, kraj] = [naBinderu[0].od, naBinderu[naBinderu.length - 1].do]
    const Q = qn * (kraj - od)
    const RP = (Q * (strane[1].z - (kraj + od) / 2)) / L
    // presek kroz sredinu donjeg pojasa koji prolazi između čvorova; opterećenje iz mesta rožnjača levo od preseka
    // (kod paralelne rešetke je na sredini donjeg polja gornji čvor, pa se seče na četvrtini)
    const udeo = mere.paralelna ? 0.25 : 0.5
    const z = cvorovi[naj.s.i].z + udeo * (cvorovi[naj.s.j].z - cvorovi[naj.s.i].z)
    let M = RP * (z - strane[0].z)
    naBinderu.forEach((m) => { if (m.zCvor < z) M -= 0.8 * model.sk * m.sirina * pripada[i] * (z - m.zCvor) })
    const osaDonjeg = cvorovi[naj.s.i].y + udeo * (cvorovi[naj.s.j].y - cvorovi[naj.s.i].y)
    // Kosi binder na stubovima nejednake visine: i vodoravna sila levog oslonca pravi moment oko preseka
    if (mere.paralelna) {
      const levi = model.stubovi.find((st) => st.i === i && st.strana === 'pozadi' && st.grupa === 'stub')
      if (levi) M += resenje.reakcije[iS].get(levi.cvorovi[0])[2] * (osaDonjeg - cvorovi[model.okviri[i].donji.get(strane[0].z)].y)
    }
    let Mu = 0
    stapovi.forEach((s, e) => {
      if (s.okvir !== i || !['donji', 'gornji', 'ispuna'].includes(s.grupa)) return
      const [a, b] = [cvorovi[s.i], cvorovi[s.j]]
      if (!((a.z < z && b.z > z) || (a.z > z && b.z < z))) return
      // sila na levom kraju preseka, u globalnim osama, i moment oko tačke (z, osa donjeg pojasa)
      const f = resenje.sile[iS][e]
      const Rm = resenje.ose[e]
      const desni = b.z > z
      const kraj = desni ? 6 : 0
      const c = desni ? b : a
      const g = [0, 1, 2].map((d) => Rm[0][d] * f[kraj] + Rm[1][d] * f[kraj + 1] + Rm[2][d] * f[kraj + 2])
      const mx = Rm[0][0] * f[kraj + 3] + Rm[1][0] * f[kraj + 4] + Rm[2][0] * f[kraj + 5]
      Mu += (c.y - osaDonjeg) * g[2] - (c.z - z) * g[1] + mx
    })
    dodaj('Binder kao prosta greda ručno', Math.abs(Math.abs(Mu) - Math.abs(M)) / Math.max(Math.abs(M), (Q * L) / 16), 0.05, `moment ${Math.abs(M).toFixed(1)} kNm od snega na jednom binderu`)
  }
  return { stavke, ok: stavke.every((x) => x.ok) }
}
