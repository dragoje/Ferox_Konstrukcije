'use client'

import { useEffect, useRef } from 'react'

const zarez = (v, d = 2) => String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ',')

/**
 * Ravan crtež jednog bindera na stubovima, gledano sa čela hale. Isto se crta na ekranu i na kopiranoj slici.
 * crtez: { stubovi: [{ z, profil, visina }], delovi: [{ tacke: [[z, y]], boja }], roznjace: [[[z, y]]], width, zaKotu, legenda }
 * Desno na slici je −z, kao u 3D pogledu sa čela. prikaz: { k, x, y } uvećanje i pomeraj u pikselima.
 */
export function nacrtajBinder(ctx, w, h, crtez, { font, prikaz = { k: 1, x: 0, y: 0 }, dole = 0, gore = 0, uputstvo = null }) {
  const { stubovi, delovi, roznjace, height, kote, legenda, boje } = crtez
  const sve = [...delovi.flatMap((d) => d.tacke), ...roznjace.flat()]
  const zMin = Math.min(...sve.map((t) => t[0]))
  const zMax = Math.max(...sve.map((t) => t[0]))
  const yMax = height + Math.max(...sve.map((t) => t[1]))
  const pismo = Math.max(10.5, Math.min(w / 30, h / 19, 13 * Math.max(1, w / 420)))
  const visinaLevo = kote.visine.some((v) => v.naPozitivnoj)
  const [ivicaD, ivicaL] = [pismo * 4.3, visinaLevo ? pismo * 4.3 : pismo * 1.6]
  const [ivicaGore, ivicaDole] = [ gore + pismo * 2.2, dole + pismo * 2.9]
  const osnovna = Math.min((w - ivicaD - ivicaL) / (zMax - zMin), (h - ivicaGore - ivicaDole) / yMax)
  const s = osnovna * prikaz.k
  const sredina = (zMin + zMax) / 2
  const dno = ivicaGore + ((h - ivicaGore - ivicaDole) + yMax * osnovna) / 2
  const cx = w / 2 + ((ivicaL - ivicaD) / 2) * prikaz.k + prikaz.x
  const X = (z) => cx - (z - sredina) * s
  const Y = (y) => (dno - h / 2) * prikaz.k + h / 2 + prikaz.y - y * s
  // Tanke cevi se na malom ekranu podebljaju svojom bojom, da se svaki štap vidi; kad je mesta dovoljno, razdvaja ih bela ivica
  const poligon = (tacke, boja, pomak = height, debelo = 1) => {
    const najmanje = Math.min(4, pismo / 6.5)
    ctx.beginPath()
    tacke.forEach(([z, y], i) => (i ? ctx.lineTo(X(z), Y(y + pomak)) : ctx.moveTo(X(z), Y(y + pomak))))
    ctx.closePath()
    ctx.fillStyle = boja
    ctx.fill()
    const fali = najmanje - debelo * s
    ctx.lineWidth = fali > 0 ? fali : Math.max(0.5, w / 1400)
    ctx.strokeStyle = fali > 0 ? boja : '#ffffff'
    ctx.stroke()
  }

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  // Pod
  ctx.fillStyle = '#d9d9d5'
  ctx.fillRect(0, Y(0), w, Math.max(3, 0.12 * s))

  for (const { z, profil, visina } of stubovi) {
    const [a, b] = [z - profil / 2, z + profil / 2]
    poligon([[a, 0], [b, 0], [b, visina], [a, visina]], boje.stub, 0)
    poligon([[a - 0.05, 0], [b + 0.05, 0], [b + 0.05, 0.012], [a - 0.05, 0.012]], boje.stub, 0)
  }
  for (const d of delovi) poligon(d.tacke, d.boja, height, d.debljina)
  for (const r of roznjace) poligon(r, boje.roznjaca, height, 0.04)

  // Kote: linija sa kosim crticama i natpis na beloj podlozi
  const debljina = Math.max(1, pismo / 11)
  ctx.font = `600 ${pismo}px ${font}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const natpis = (tekst, x, y) => {
    const sir = ctx.measureText(tekst).width + pismo * 0.7
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x - sir / 2, y - pismo * 0.72, sir, pismo * 1.44)
    ctx.fillStyle = '#000000'
    ctx.fillText(tekst, x, y + pismo * 0.04)
  }
  const linija = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke() }
  const c = pismo * 0.38
  const kota = (x1, y1, x2, y2, tekst) => {
    ctx.strokeStyle = '#51514d'
    ctx.lineWidth = debljina
    linija(x1, y1, x2, y2)
    for (const [x, y] of [[x1, y1], [x2, y2]]) linija(x - c, y + c, x + c, y - c)
    natpis(tekst, (x1 + x2) / 2, (y1 + y2) / 2)
  }
  const odmak = pismo * 2.3
  kota(X(kote.sirina[0]), Y(0) + pismo * 1.75, X(kote.sirina[1]), Y(0) + pismo * 1.75, `${zarez(Math.abs(kote.sirina[1] - kote.sirina[0]))} m`)
  for (const [a, b] of kote.strehe || []) kota(X(a), Y(0) + pismo * 1.75, X(b), Y(0) + pismo * 1.75, `${zarez(Math.abs(b - a))} m`)
  for (const { visina, naPozitivnoj, z: zStuba } of kote.visine) {
    const x = zStuba != null ? X(zStuba) + (naPozitivnoj ? -1 : 1) * odmak : naPozitivnoj ? X(zMax) - odmak : X(zMin) + odmak
    kota(x, Y(0), x, Y(visina), `${zarez(visina)} m`)
  }
  // Visina samog bindera, sa crticama do gornje i donje ivice
  const { z, od, do: doY, tekst } = kote.binder
  const [xb, y1, y2] = [X(z), Y(height + od), Y(height + doY)]
  ctx.fillStyle = '#861016'
  ctx.strokeStyle = '#861016'
  ctx.lineWidth = debljina
  if (prikaz.k > 1.6) {
    linija(xb, y1, xb, y2)
    for (const y of [y1, y2]) linija(xb - c, y + c, xb + c, y - c)
  }
  ctx.fillText(tekst, xb, y2 - pismo * 1.15)
  if (kote.kraj) {
    // Leva ivica krova: natpis iznad, a crta sa merom tek kad se uveća
    const [xk, k1, k2] = [Math.min(X(kote.kraj.z), X(-kote.kraj.z)), Y(height + kote.kraj.od), Y(height + kote.kraj.do)]
    if (prikaz.k > 1.6) {
      const xm = xk - pismo * 0.8
      linija(xm, k1, xm, k2)
      for (const y of [k1, k2]) linija(xm - c, y + c, xm + c, y - c)
    }
    ctx.textAlign = 'left'
    ctx.fillText(kote.kraj.tekst, xk - pismo * 0.4, k2 - pismo * 1.7 * Math.min(prikaz.k, 1.4))
    ctx.textAlign = 'center'
  }

  // Spisak profila u praznom prostoru ispod bindera
  const red = pismo * 1.5
  const prostor = Y(0) - Y(kote.svetla)
  if (prikaz.k < 1.3 && prostor > red * (legenda.length + 0.6)) {
    ctx.textAlign = 'left'
    const sirina = Math.max(...legenda.map((l) => ctx.measureText(l.tekst).width)) + pismo * 1.3
    const xl = (kote.strehe?.length ? X(0) : cx) - sirina / 2
    let y = Y(0) - prostor / 2 - ((legenda.length - 1) * red) / 2
    // Uvučen stub ume da prođe baš tuda, pa spisak dobija belu podlogu
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(xl - pismo * 0.6, y - red * 0.7, sirina + pismo * 1.2, red * (legenda.length + 0.4))
    for (const l of legenda) {
      ctx.fillStyle = l.boja
      ctx.fillRect(xl, y - pismo * 0.4, pismo * 0.8, pismo * 0.8)
      ctx.fillStyle = '#000000'
      ctx.font = `500 ${pismo}px ${font}`
      ctx.fillText(l.tekst, xl + pismo * 1.3, y + pismo * 0.04)
      y += red
    }
  }
  if (uputstvo) {
    ctx.textAlign = 'right'
    ctx.font = `400 ${pismo}px ${font}`
    ctx.fillStyle = '#686864'
    ctx.fillText(uputstvo, w - 12, 16)
  }
}

/** Dodir uvećava na tom mestu, prevlačenje pomera, dva prsta uvećavaju, ponovni dodir vraća. stanje: ref sa { k, x, y } */
export function usePokretiCrteza(platno, stanje, crtajRef) {
  useEffect(() => {
    const el = platno.current
    const prsti = new Map()
    let pocetak = null
    let pomereno = false
    const uvecaj = (k, px, py, osnova = stanje.current) => {
      const { clientWidth: w, clientHeight: h } = el
      const novo = Math.min(12, Math.max(1, k))
      const f = novo / osnova.k
      stanje.current = novo === 1 ? { k: 1, x: 0, y: 0 } : { k: novo, x: (px - w / 2) * (1 - f) + osnova.x * f, y: (py - h / 2) * (1 - f) + osnova.y * f }
      crtajRef.current()
    }
    const mesto = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
    const razmak = () => { const [a, b] = [...prsti.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) }
    const zapamti = () => { pocetak = { ...stanje.current, prsti: new Map(prsti), d: prsti.size === 2 ? razmak() : 0 } }
    const dole1 = (e) => { el.setPointerCapture(e.pointerId); if (!prsti.size) pomereno = false; prsti.set(e.pointerId, mesto(e)); zapamti() }
    const pomeri = (e) => {
      if (!prsti.has(e.pointerId)) return
      prsti.set(e.pointerId, mesto(e))
      if (prsti.size === 2) {
        const [a, b] = [...prsti.values()]
        pomereno = true
        uvecaj(pocetak.k * (razmak() / Math.max(1, pocetak.d)), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, pocetak)
        return
      }
      const p0 = pocetak.prsti.get(e.pointerId)
      const p = prsti.get(e.pointerId)
      const [dx, dy] = [p[0] - p0[0], p[1] - p0[1]]
      if (Math.hypot(dx, dy) > 6) pomereno = true
      if (stanje.current.k > 1 && pomereno) { stanje.current = { k: pocetak.k, x: pocetak.x + dx, y: pocetak.y + dy }; crtajRef.current() }
    }
    const gore = (e) => {
      if (!prsti.has(e.pointerId)) return
      const p = prsti.get(e.pointerId)
      prsti.delete(e.pointerId)
      if (prsti.size) zapamti()
      else if (!pomereno && e.type === 'pointerup') {
        // Dodirnuto mesto dolazi na sredinu
        const { clientWidth: w, clientHeight: h } = el
        const k = 3.2
        stanje.current = stanje.current.k > 1 ? { k: 1, x: 0, y: 0 } : { k, x: (w / 2 - p[0]) * k, y: (h - 60) / 2 - h / 2 + (h / 2 - p[1]) * k }
        crtajRef.current()
      }
    }
    const tocak = (e) => { e.preventDefault(); uvecaj(stanje.current.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15), ...mesto(e)) }
    el.addEventListener('pointerdown', dole1)
    el.addEventListener('pointermove', pomeri)
    el.addEventListener('pointerup', gore)
    el.addEventListener('pointercancel', gore)
    el.addEventListener('wheel', tocak, { passive: false })
    return () => {
      el.removeEventListener('pointerdown', dole1)
      el.removeEventListener('pointermove', pomeri)
      el.removeEventListener('pointerup', gore)
      el.removeEventListener('pointercancel', gore)
      el.removeEventListener('wheel', tocak)
    }
  }, [platno, stanje, crtajRef])
}

/** Crtež preko cele scene */
export default function Crtez2D({ crtez, dole = 60 }) {
  const platno = useRef(null)
  const stanje = useRef({ k: 1, x: 0, y: 0 })
  const crtajRef = useRef(() => {})

  useEffect(() => {
    const el = platno.current
    crtajRef.current = () => {
      const { clientWidth: w, clientHeight: h } = el
      const r = Math.min(3, window.devicePixelRatio || 1)
      el.width = w * r
      el.height = h * r
      const ctx = el.getContext('2d')
      ctx.scale(r, r)
      nacrtajBinder(ctx, w, h, crtez, { font: getComputedStyle(el).fontFamily, prikaz: stanje.current, dole, gore: 10, uputstvo: stanje.current.k > 1 ? 'Dodirni za ceo ram' : 'Dodirni da uveličaš' })
    }
    crtajRef.current()
    document.fonts?.ready.then(() => crtajRef.current())
    const ro = new ResizeObserver(() => crtajRef.current())
    ro.observe(el)
    return () => ro.disconnect()
  }, [crtez, dole])

  usePokretiCrteza(platno, stanje, crtajRef)

  return <canvas ref={platno} role="img" aria-label="Crtež bindera sa čela hale. Dodir uvećava." className="absolute inset-0 z-[21] h-full w-full cursor-zoom-in touch-none bg-white" />
}
