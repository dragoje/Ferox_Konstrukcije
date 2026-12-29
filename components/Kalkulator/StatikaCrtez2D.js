'use client'

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { usePokretiCrteza } from './Crtez2D'
import { bojaIskoriscenosti, iskoriscenostUToku, tokOpterecenja, TRAJANJE } from './StatikaScena'
import { dovoljno, udeoTekst } from './sigurnost'

const zarez = (v) => v.toFixed(1).replace('.', ',')
const VRSTE = { gornji: 'Gornji pojas', donji: 'Donji pojas', ispuna: 'Ispuna', streha: 'Binderić strehe', stub: 'Stubovi', stubStrehe: 'Stub strehe', kalkanski: 'Kalkanski stub', kosnik: 'Kosnici' }

/**
 * Jedan ram (binder i njegovi stubovi) iz podataka za animaciju: najopterećeniji među ramovima koji imaju oba stuba.
 * delovi: [{ e, grupa, H, u: [G, S, puno], udeo: [0, S, puno], tacke: [{ z, y, d: [[z, y] za G, S, W] }] }], sve u metrima, bez uveličanja.
 */
export function getRam(rez, prikaz) {
  const { model } = rez
  const { stapovi, stubovi, strane, X } = model
  const uRamu = (st, i) => st.okvir === i && VRSTE[st.grupa]
  const najU = X.map((_, i) => stapovi.reduce((b, st, e) => (uRamu(st, i) ? Math.max(b, prikaz.uPuno[e]) : b), 0))
  const saStubovima = X.map((_, i) => i).filter((i) => strane.every((s) => stubovi.some((q) => q.i === i && q.strana === s.id && q.grupa === 'stub')))
  const broj = (saStubovima.length ? saStubovima : X.map((_, i) => i)).reduce((b, i) => (najU[i] > najU[b] + 1e-6 ? i : b))

  const ravan = (v) => [v[2], v[1]]
  const poStapu = new Map()
  for (const d of prikaz.delovi) {
    const st = stapovi[d.e]
    if (!uRamu(st, broj)) continue
    const tacka = (p, pomeraji) => ({ z: p[2], y: p[1], d: pomeraji.map(ravan) })
    if (!poStapu.has(d.e)) {
      poStapu.set(d.e, { e: d.e, grupa: st.grupa, H: st.presek.H, u: [prikaz.uPocetno[d.e], rez.uSamoSneg[d.e], prikaz.uPuno[d.e]], udeo: [0, rez.udeoSamoSneg[d.e], prikaz.udeoPuno[d.e]], tacke: [tacka(d.a, d.da)] })
    }
    poStapu.get(d.e).tacke.push(tacka(d.b, d.db))
  }
  const delovi = [...poStapu.values()]
  const sve = delovi.flatMap((d) => d.tacke)
  const grupe = Object.keys(VRSTE).filter((g) => delovi.some((d) => d.grupa === g))
  const vrhStuba = (z) => delovi.filter((d) => d.grupa === 'stub').flatMap((d) => d.tacke).filter((t) => Math.abs(t.z - z) < 1e-6).reduce((b, t) => (!b || t.y > b.y ? t : b), null)
  return {
    broj, ukupno: X.length, delovi, grupe,
    krov: prikaz.krov.map((red) => ({ z: red[broj].z, y: red[broj].y, d: red[broj].d.map(ravan) })),
    strelice: prikaz.strelice.filter((s) => Math.abs(s.p[0] - X[broj]) < 0.02).map((s) => ({ z: s.p[2], y: s.p[1], f: ravan(s.f) })),
    vrhovi: strane.map((s) => vrhStuba(s.z)).filter(Boolean),
    osloniciZ: strane.map((s) => s.z),
    donji: delovi.filter((d) => d.grupa === 'donji').flatMap((d) => d.tacke),
    iznadPojasa: model.mere.H / 2 + model.purlinH,
    debljinaSnega: (0.8 * model.sk) / 2.5, // slegnut sneg, 2,5 kN/m³
    maxPomeraj: Math.max(1e-5, ...sve.map((t) => Math.hypot(t.d[0][0] + t.d[1][0] + t.d[2][0], t.d[0][1] + t.d[1][1] + t.d[2][1]))),
    mere: { zMin: Math.min(...sve.map((t) => t.z)), zMax: Math.max(...sve.map((t) => t.z)), yMax: Math.max(...sve.map((t) => t.y)) + model.purlinH },
  }
}

/** Desno na slici je −z, kao na crtežu bindera. zum: { k, x, y }; t je mesto u animaciji; bezSpiska: bez brojeva i natpisa, za snimak. */
export function nacrtajRam(ctx, w, h, ram, { font, rezim, t, uvecanje, zum = { k: 1, x: 0, y: 0 }, dole = 0, gore = 0, uputstvo = null, bezSpiska = false }) {
  const { sneg: kS, vetar } = tokOpterecenja(rezim, t)
  const kW = Math.max(0, vetar)
  const { zMin, zMax, yMax } = ram.mere
  const pismo = Math.max(11, Math.min(w / 30, h / 19, 13 * Math.max(1, w / 420)))
  // Mesto za sneg, strelice i pomeranje rama
  const sneg = rezim === 'vetar' ? 0 : ram.debljinaSnega
  const uStranu = rezim === 'sneg' ? pismo * 1.5 : pismo * 4
  const [vrh, dno] = [gore + pismo * (rezim === 'sneg' ? 1 : 3.4), dole + pismo * 1.9]
  const osnovna = Math.min((w - 2 * uStranu) / (zMax - zMin), (h - vrh - dno) / (yMax + sneg))
  const s = osnovna * zum.k
  const tlo = vrh + ((h - vrh - dno) + (yMax + sneg) * osnovna) / 2
  const sredina = (zMin + zMax) / 2
  const X = (z) => w / 2 + zum.x - (z - sredina) * s
  const Y = (y) => (tlo - h / 2) * zum.k + h / 2 + zum.y - y * s
  const pomak = (d, k) => d[0][k] + kS * d[1][k] + kW * d[2][k]
  const px = (q) => [X(q.z + uvecanje * pomak(q.d, 0)), Y(q.y + uvecanje * pomak(q.d, 1))]
  const put = (tacke) => { ctx.beginPath(); tacke.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))) }
  const u = (d) => iskoriscenostUToku(rezim, kS, vetar, ...d.u)
  const udeo = (d) => iskoriscenostUToku(rezim, kS, vetar, ...d.udeo)
  const boja = new THREE.Color()
  const bojaZa = (v) => `#${bojaIskoriscenosti(v, boja).getHexString()}`

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#d9d9d5'
  ctx.fillRect(0, Y(0), w, Math.max(3, 0.12 * s))

  // Sneg na krovu
  if (sneg * kS > 0.004) {
    const donja = ram.krov.map((q) => px(q)).map(([x, y]) => [x, y - ram.iznadPojasa * s])
    const gornja = donja.map(([x, y]) => [x, y - sneg * kS * s])
    put([...donja, ...gornja.reverse()])
    ctx.closePath()
    ctx.fillStyle = '#dce8f4'
    ctx.fill()
    ctx.strokeStyle = '#8ea9c6'
    ctx.lineWidth = Math.max(1, pismo / 12)
    ctx.stroke()
  }

  // Položaj bez opterećenja
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#a9a9a4'
  ctx.lineWidth = Math.max(1, pismo / 12)
  ctx.setLineDash([pismo * 0.35, pismo * 0.3])
  for (const d of ram.delovi) { put(d.tacke.map((q) => [X(q.z), Y(q.y)])); ctx.stroke() }
  ctx.setLineDash([])

  // Savijen ram u bojama; najopterećeniji delovi se crtaju poslednji
  const najmanje = Math.max(2.5, pismo / 4)
  for (const [d, v] of ram.delovi.map((q) => [q, u(q)]).sort((a, b) => a[1] - b[1])) {
    put(d.tacke.map(px))
    ctx.lineWidth = Math.max(najmanje * (d.grupa === 'ispuna' ? 0.8 : 1.3), d.H * s)
    ctx.strokeStyle = bojaZa(v)
    ctx.stroke()
  }

  // Sile vetra
  if (kW > 0.04 && ram.strelice.length) {
    const jacina = ram.strelice.map((q) => Math.hypot(...q.f))
    const maxF = Math.max(...jacina)
    const vrhStrelice = pismo * 0.5
    ctx.strokeStyle = '#1d4ed8'
    ctx.fillStyle = '#1d4ed8'
    ctx.lineWidth = Math.max(1.2, pismo / 8)
    ram.strelice.forEach((q, i) => {
      if (jacina[i] < 0.12 * maxF) return
      const L = pismo * (1 + (2.2 * jacina[i]) / maxF) * kW
      const [ex, ey] = [-q.f[0] / jacina[i], -q.f[1] / jacina[i]]
      const odKonstrukcije = Math.abs(q.f[1]) > 0.5 * jacina[i] ? q.f[1] > 0 : q.z * q.f[0] > 0
      const razmak = pismo * 0.55 + (Math.abs(q.f[1]) > 0.5 * jacina[i] && !odKonstrukcije ? (ram.iznadPojasa + sneg * kS) * s : 0)
      const [x0, y0] = [X(q.z), Y(q.y)]
      const [x1, y1] = odKonstrukcije ? [x0 + ex * razmak, y0 + ey * razmak] : [x0 - ex * (L + razmak), y0 - ey * (L + razmak)]
      const [x2, y2] = [x1 + ex * L, y1 + ey * L]
      put([[x1, y1], [x2 - ex * vrhStrelice, y2 - ey * vrhStrelice]])
      ctx.stroke()
      const g = vrhStrelice * 0.55
      put([[x2, y2], [x2 - ex * vrhStrelice - ey * g, y2 - ey * vrhStrelice + ex * g], [x2 - ex * vrhStrelice + ey * g, y2 - ey * vrhStrelice - ex * g]])
      ctx.fill()
    })
  }

  ctx.textBaseline = 'middle'
  if (zum.k >= 1.6) {
    // Uvećano: iskorišćena snaga na svakoj cevi
    ctx.font = `600 ${pismo}px ${font}`
    ctx.textAlign = 'center'
    for (const d of ram.delovi) {
      const [a, b] = [px(d.tacke[0]), px(d.tacke[d.tacke.length - 1])]
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < pismo * 3.6) continue
      const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      const v = udeo(d)
      const tekst = udeoTekst(v, d.udeo[2])
      const sir = ctx.measureText(tekst).width + pismo * 0.6
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(x - sir / 2, y - pismo * 0.7, sir, pismo * 1.4)
      ctx.fillStyle = dovoljno(v) ? '#000000' : '#b91c1c'
      ctx.fillText(tekst, x, y + pismo * 0.05)
    }
  } else if (!bezSpiska) {
    // Ispod bindera: koliko je popunjen svaki deo, i koliko se stvarno pomera
    const [p, q] = ram.osloniciZ.map((z) => ({ z, v: ram.donji.reduce((b, k) => (Math.abs(k.z - z) < Math.abs(b.z - z) ? k : b)) }))
    const spust = Math.max(0, ...ram.donji.filter((k) => k.z > p.z && k.z < q.z).map((k) => {
      const f = (k.z - p.z) / (q.z - p.z)
      return pomak(p.v.d, 1) * (1 - f) + pomak(q.v.d, 1) * f - pomak(k.d, 1)
    }))
    const uStranuCm = Math.max(0, ...ram.vrhovi.map((k) => Math.abs(pomak(k.d, 0))))
    const redovi = [
      ...ram.grupe.map((g) => {
        const cevi = ram.delovi.filter((d) => d.grupa === g)
        const v = Math.max(...cevi.map(udeo))
        return { boja: bojaZa(Math.max(...cevi.map(u))), tekst: VRSTE[g], broj: udeoTekst(v, Math.max(...cevi.map((d) => d.udeo[2]))), jako: !dovoljno(v) }
      }),
      { tekst: 'Sredina se spušta', broj: `${zarez(spust * 100)} cm` },
      { tekst: 'Vrh stuba u stranu', broj: `${zarez(uStranuCm * 100)} cm` },
    ]
    const najnizi = Math.max(...ram.donji.map((k) => px(k)[1]))
    const prostor = Y(0) - najnizi - pismo * 1.2
    const slovo = Math.min(pismo, prostor / (redovi.length * 1.35))
    if (slovo >= 8.5) {
      const red = Math.min(slovo * 1.55, prostor / redovi.length)
      ctx.font = `500 ${slovo}px ${font}`
      const sirTeksta = Math.max(...redovi.map((r) => ctx.measureText(r.tekst).width))
      const sirina = slovo * 1.3 + sirTeksta + slovo * 4.6
      const xl = w / 2 + zum.x - sirina / 2
      let y = najnizi + pismo * 0.8 + (prostor - red * redovi.length) / 2 + red / 2
      for (const r of redovi) {
        if (r.boja) { ctx.fillStyle = r.boja; ctx.fillRect(xl, y - slovo * 0.4, slovo * 0.8, slovo * 0.8) }
        ctx.fillStyle = '#000000'
        ctx.textAlign = 'left'
        ctx.font = `500 ${slovo}px ${font}`
        ctx.fillText(r.tekst, xl + slovo * 1.3, y)
        ctx.textAlign = 'right'
        ctx.font = `700 ${slovo}px ${font}`
        ctx.fillStyle = r.jako ? '#b91c1c' : '#000000'
        ctx.fillText(r.broj, xl + sirina, y)
        y += red
      }
    }
  }

  ctx.fillStyle = '#51514d'
  ctx.font = `400 ${pismo}px ${font}`
  const ispod = Y(0) + Math.max(3, 0.12 * s) + pismo * 0.9
  if (zum.k < 1.6 && !bezSpiska) {
    ctx.textAlign = uputstvo ? 'left' : 'center'
    ctx.fillText(`Binder ${ram.broj + 1} od ${ram.ukupno}, najopterećeniji`, uputstvo ? 12 : w / 2, ispod)
  }
  if (uputstvo) { ctx.textAlign = 'right'; ctx.fillText(uputstvo, w - 12, zum.k < 1.6 ? ispod : 16) }
}

/** Animacija jednog rama preko cele scene. Vodi vreme umesto 3D scene, koja tada nije na ekranu. */
export default function StatikaCrtez2D({ ram, rezim, uvecanje, tRef, pustenoRef, onTik, dole = 60 }) {
  const platno = useRef(null)
  const zum = useRef({ k: 1, x: 0, y: 0 })
  const crtajRef = useRef(() => {})
  usePokretiCrteza(platno, zum, crtajRef)

  useEffect(() => {
    const el = platno.current
    let font = getComputedStyle(el).fontFamily
    document.fonts?.ready.then(() => { font = getComputedStyle(el).fontFamily })
    const ctx = el.getContext('2d')
    const crtaj = () => {
      const { clientWidth: w, clientHeight: h } = el
      const r = Math.min(3, window.devicePixelRatio || 1)
      if (el.width !== Math.round(w * r) || el.height !== Math.round(h * r)) { el.width = Math.round(w * r); el.height = Math.round(h * r) }
      ctx.setTransform(r, 0, 0, r, 0, 0)
      nacrtajRam(ctx, w, h, ram, {
        font, rezim, t: tRef.current, uvecanje, zum: zum.current, dole, uputstvo: zum.current.k > 1 ? 'Dodirni za ceo ram' : 'Dodirni da uveličaš',
      })
    }
    crtajRef.current = crtaj
    let kadar
    let pre = null
    let zadnjiTik = 0
    const korak = (sada) => {
      const dt = pre == null ? 0 : Math.min(0.1, (sada - pre) / 1000)
      pre = sada
      if (pustenoRef.current) {
        tRef.current += dt / TRAJANJE[rezim]
        if (tRef.current >= 1) tRef.current = 0
      }
      crtaj()
      if (sada - zadnjiTik > 60) {
        zadnjiTik = sada
        const { sneg, vetar } = tokOpterecenja(rezim, tRef.current)
        onTik?.(tRef.current, sneg, vetar)
      }
      kadar = requestAnimationFrame(korak)
    }
    kadar = requestAnimationFrame(korak)
    return () => cancelAnimationFrame(kadar)
  }, [ram, rezim, uvecanje, tRef, pustenoRef, onTik, dole])

  return <canvas ref={platno} role="img" aria-label="Kako se binder i stubovi savijaju pod opterećenjem. Dodir uvećava." className="absolute inset-0 z-[21] h-full w-full cursor-zoom-in touch-none bg-white" />
}
