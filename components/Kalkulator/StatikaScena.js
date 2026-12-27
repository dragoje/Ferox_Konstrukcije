'use client'

import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'

/** Boja po iskorišćenosti: od zelene do žute je u granicama propisa (rezerva je već uračunata), a crveno je samo ono što ne prolazi */
const SKALA = [[0, '#2f9e62'], [0.6, '#66ad4b'], [0.85, '#a9bd3c'], [1.0, '#e3bf1f'], [1.0001, '#dc2626'], [1.6, '#7f1d1d']]
  .map(([v, c]) => [v, new THREE.Color(c)])
export function bojaIskoriscenosti(u, cilj = new THREE.Color()) {
  for (let i = 0; i < SKALA.length - 1; i++) {
    const [[a, ca], [b, cb]] = [SKALA[i], SKALA[i + 1]]
    if (u <= b) return cilj.copy(ca).lerp(cb, Math.max(0, (u - a) / (b - a)))
  }
  return cilj.copy(SKALA[SKALA.length - 1][1])
}

const meko = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x) }

/** Tok animacije: t ∈ [0, 1] → udeo snega i vetra (vetar u udarima) */
export function tokOpterecenja(rezim, t) {
  const udar = (x) => 0.86 + 0.14 * Math.sin(x * 60)
  const spusti = 1 - meko((t - 0.93) / 0.07)
  if (rezim === 'sneg') return { sneg: meko(t / 0.6) * spusti, vetar: 0, pada: t > 0.01 && t < 0.6 }
  if (rezim === 'vetar') return { sneg: 0, vetar: meko(t / 0.4) * (t < 0.4 || t > 0.86 ? 1 : udar(t)) * spusti, pada: false }
  return { sneg: meko(t / 0.4) * spusti, vetar: meko((t - 0.45) / 0.25) * (t < 0.7 || t > 0.86 ? 1 : udar(t)) * spusti, pada: t > 0.01 && t < 0.4 }
}
/** Iskorišćenost štapa u toku animacije: u0 bez opterećenja, uSneg pod samim snegom, puno pod celim opterećenjem */
export function iskoriscenostUToku(rezim, kS, kW, u0, uSneg, puno) {
  if (rezim === 'sneg') return u0 + kS * (puno - u0)
  if (rezim === 'vetar') return u0 + kW * (puno - u0)
  return (u0 + kS * (uSneg - u0)) * (1 - kW) + kW * puno
}
export const TRAJANJE = { sneg: 9, vetar: 9, oba: 13 }
export const PUNO_OPTERECENJE = 0.88 // mesto na traci gde je opterećenje puno

const VEKTOR = { 'z+': [0, 0, 1], 'z-': [0, 0, -1], 'x+': [1, 0, 0], 'x-': [-1, 0, 0] }

export default function StatikaScena({ rez, prikaz, rezim, uvecanje, tRef, pustenoRef, onTik, y0 }) {
  const { model } = rez
  const { cfg } = model
  const greda = useRef(null)
  const sneg = useRef(null)
  const strelice = useRef(null)
  const vrhovi = useRef(null)
  const struje = useRef(null)
  const pahulje = useRef(null)
  const uSneg = rez.uSamoSneg
  const n = prikaz.delovi.length

  const pre = useMemo(() => prikaz.delovi.map((d) => {
    const st = model.stapovi[d.e]
    const [, ey] = rez.resenje.ose[d.e]
    return { ey: new THREE.Vector3(...ey), H: st.presek.H, B: st.presek.B }
  }), [prikaz, model, rez])

  // Nedeformisan položaj, tanke sive linije
  const senkaGeometrija = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const p = new Float32Array(n * 6)
    prikaz.delovi.forEach((d, i) => p.set([d.a[0], d.a[1] + y0, d.a[2], d.b[0], d.b[1] + y0, d.b[2]], 6 * i))
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    return g
  }, [prikaz, n, y0])

  // Sneg: mreža rožnjače × binderi, gornja i donja površina
  const snegMreza = useMemo(() => {
    const K = prikaz.krov.length
    const M = prikaz.krov[0].length
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(K * M * 2 * 3), 3))
    const idx = []
    const v = (k, m, gore) => (k * M + m) * 2 + (gore ? 1 : 0)
    const cet = (a, b, c, d) => idx.push(a, b, c, a, c, d)
    for (let k = 0; k < K - 1; k++) for (let m = 0; m < M - 1; m++) cet(v(k, m, 1), v(k + 1, m, 1), v(k + 1, m + 1, 1), v(k, m + 1, 1))
    for (let k = 0; k < K - 1; k++) for (const m of [0, M - 1]) cet(v(k, m, 0), v(k + 1, m, 0), v(k + 1, m, 1), v(k, m, 1))
    for (let m = 0; m < M - 1; m++) for (const k of [0, K - 1]) cet(v(k, m, 0), v(k, m + 1, 0), v(k, m + 1, 1), v(k, m, 1))
    g.setIndex(idx)
    return g
  }, [prikaz])

  const odabrane = useMemo(() => {
    const maxF = Math.max(1e-9, ...prikaz.strelice.map((s) => Math.hypot(...s.f)))
    const vazne = prikaz.strelice.filter((s) => Math.hypot(...s.f) > 0.12 * maxF)
    const korak = Math.max(1, Math.ceil(vazne.length / 220))
    return vazne.filter((_, i) => i % korak === 0).map((s) => {
      const F = Math.hypot(...s.f)
      const smer = new THREE.Vector3(...s.f).divideScalar(F)
      // Strelica pritiska završava na konstrukciji, a sisanja počinje od nje
      const odKonstrukcije = Math.abs(s.f[1]) > 0.5 * F ? s.f[1] > 0 : s.p[0] * s.f[0] + s.p[2] * s.f[2] > 0
      return { p: new THREE.Vector3(s.p[0], s.p[1] + y0, s.p[2]), smer, duzina: 0.35 + (1.1 * F) / maxF, odKonstrukcije, q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), smer) }
    })
  }, [prikaz, y0])

  const okvir = useMemo(() => ({
    X: cfg.length / 2 + 4, Z: cfg.width / 2 + 4, Y: cfg.height + model.mere.vrh + 4,
  }), [cfg, model])
  const nasumicno = useMemo(() => Array.from({ length: 500 }, () => [Math.random(), Math.random(), Math.random(), 0.6 + 0.8 * Math.random()]), [])
  const pahuljeGeometrija = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nasumicno.length * 3), 3))
    return g
  }, [nasumicno])

  const radno = useMemo(() => ({
    M: new THREE.Matrix4(), a: new THREE.Vector3(), b: new THREE.Vector3(), ex: new THREE.Vector3(), ey: new THREE.Vector3(), ez: new THREE.Vector3(),
    c: new THREE.Color(), s: new THREE.Vector3(), nula: new THREE.Matrix4().makeScale(0, 0, 0), vreme: 0, zadnjiTik: 0,
  }), [])

  useEffect(() => { radno.zadnjiTik = 0 }, [prikaz, radno])

  useFrame((_, dt) => {
    const w = radno
    const korak = Math.min(dt, 0.1)
    w.vreme += korak
    if (pustenoRef.current) {
      tRef.current += korak / TRAJANJE[rezim]
      if (tRef.current >= 1) tRef.current = 0
    }
    const { sneg: kS, vetar: kW, pada } = tokOpterecenja(rezim, tRef.current)
    const mesh = greda.current
    if (!mesh) return
    const zbir = (d, k) => uvecanje * (d[0][k] + kS * d[1][k] + kW * d[2][k])
    for (let i = 0; i < n; i++) {
      const d = prikaz.delovi[i]
      const g = pre[i]
      w.a.set(d.a[0] + zbir(d.da, 0), d.a[1] + zbir(d.da, 1) + y0, d.a[2] + zbir(d.da, 2))
      w.b.set(d.b[0] + zbir(d.db, 0), d.b[1] + zbir(d.db, 1) + y0, d.b[2] + zbir(d.db, 2))
      w.ex.subVectors(w.b, w.a)
      const L = w.ex.length()
      w.ex.divideScalar(L)
      w.ey.copy(g.ey).addScaledVector(w.ex, -g.ey.dot(w.ex)).normalize()
      w.ez.crossVectors(w.ex, w.ey)
      w.M.makeBasis(w.ex.multiplyScalar(L * 1.01), w.ey.multiplyScalar(g.H), w.ez.multiplyScalar(g.B))
      w.M.setPosition((w.a.x + w.b.x) / 2, (w.a.y + w.b.y) / 2, (w.a.z + w.b.z) / 2)
      mesh.setMatrixAt(i, w.M)
      const u = iskoriscenostUToku(rezim, kS, kW, prikaz.uPocetno[d.e], uSneg[d.e], prikaz.uPuno[d.e])
      mesh.setColorAt(i, bojaIskoriscenosti(u, w.c))
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true

    // Sneg: debljina sloja za sneg zapreminske težine 2,5 kN/m³
    if (sneg.current) {
      const debljina = ((0.8 * model.sk) / 2.5) * kS
      sneg.current.visible = rezim !== 'vetar' && debljina > 0.004
      if (sneg.current.visible) {
        const p = snegMreza.attributes.position
        const K = prikaz.krov.length
        const iznad = model.mere.H / 2 + model.purlinH + 0.02
        const Mx = prikaz.krov[0].length
        prikaz.krov.forEach((red, k) => red.forEach((t, m) => {
          const x = t.x + zbir(t.d, 0) + (m === 0 ? -0.1 : m === Mx - 1 ? 0.1 : 0)
          const y = t.y + zbir(t.d, 1) + y0 + iznad
          const z = t.z + zbir(t.d, 2) + (k === 0 ? -0.05 : k === K - 1 ? 0.05 : 0)
          const o = (k * Mx + m) * 2
          p.setXYZ(o, x, y, z)
          p.setXYZ(o + 1, x, y + debljina, z)
        }))
        p.needsUpdate = true
        snegMreza.computeVertexNormals()
        snegMreza.computeBoundingSphere()
      }
    }

    // Pahulje
    if (pahulje.current) {
      pahulje.current.visible = pada
      if (pada) {
        const p = pahuljeGeometrija.attributes.position
        nasumicno.forEach(([a, b, c, v], i) => {
          const y = 1 - ((c + w.vreme * 0.16 * v) % 1)
          p.setXYZ(i, (a - 0.5) * 2 * okvir.X + 0.3 * Math.sin(w.vreme * v + i), y0 + y * (okvir.Y + 3), (b - 0.5) * 2 * okvir.Z)
        })
        p.needsUpdate = true
      }
    }

    // Vetar: strelice sila i pramenovi
    if (strelice.current && vrhovi.current) {
      odabrane.forEach((s, i) => {
        const L = s.duzina * Math.abs(kW)
        if (L < 0.05) { strelice.current.setMatrixAt(i, w.nula); vrhovi.current.setMatrixAt(i, w.nula); return }
        w.a.copy(s.p).addScaledVector(s.smer, s.odKonstrukcije ? 0.12 : -L - 0.08)
        w.M.compose(w.b.copy(w.a).addScaledVector(s.smer, (L - 0.16) / 2), s.q, w.s.set(1, Math.max(0.02, L - 0.16), 1))
        strelice.current.setMatrixAt(i, w.M)
        w.M.compose(w.b.copy(w.a).addScaledVector(s.smer, L - 0.08), s.q, w.s.set(1, 1, 1))
        vrhovi.current.setMatrixAt(i, w.M)
      })
      strelice.current.instanceMatrix.needsUpdate = true
      vrhovi.current.instanceMatrix.needsUpdate = true
    }
    if (struje.current && prikaz.smer) {
      const v = VEKTOR[prikaz.smer]
      const duz = v[0] ? okvir.X : okvir.Z
      const poprek = v[0] ? okvir.Z : okvir.X
      const znak = v[0] || v[2]
      for (let i = 0; i < 70; i++) {
        const [a, b, c, brz] = nasumicno[i]
        const s = ((a + w.vreme * 0.22 * brz) % 1) * 2 - 1
        const popreko = (b - 0.5) * 2 * poprek
        const L = 1.6 * brz * Math.max(0, kW)
        if (L < 0.05) { struje.current.setMatrixAt(i, w.nula); continue }
        w.a.set(v[0] ? s * duz * znak * 1.3 : popreko, y0 + 0.4 + c * (okvir.Y - 1), v[0] ? popreko : s * duz * znak * 1.3)
        w.M.makeScale(v[0] ? L : 0.02, 0.02, v[0] ? 0.02 : L)
        w.M.setPosition(w.a)
        struje.current.setMatrixAt(i, w.M)
      }
      struje.current.instanceMatrix.needsUpdate = true
    }

    if (w.vreme - w.zadnjiTik > 0.06) {
      w.zadnjiTik = w.vreme
      onTik?.(tRef.current, kS, kW)
    }
  })

  const kljuc = `${n}-${odabrane.length}`
  return (
    <group key={kljuc}>
      <instancedMesh ref={greda} args={[undefined, undefined, n]} castShadow receiveShadow frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial metalness={0.1} roughness={0.6} />
      </instancedMesh>
      <lineSegments geometry={senkaGeometrija}>
        <lineBasicMaterial color="#64748b" transparent opacity={0.35} />
      </lineSegments>
      <mesh ref={sneg} geometry={snegMreza} castShadow visible={false} frustumCulled={false}>
        <meshStandardMaterial color="#ffffff" emissive="#dfe9f5" emissiveIntensity={0.25} roughness={1} transparent opacity={0.34} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <points ref={pahulje} geometry={pahuljeGeometrija} visible={false} frustumCulled={false}>
        <pointsMaterial color="#8fb3d9" size={0.09} transparent opacity={0.9} />
      </points>
      {odabrane.length > 0 && (
        <>
          <instancedMesh ref={strelice} args={[undefined, undefined, odabrane.length]} frustumCulled={false}>
            <cylinderGeometry args={[0.02, 0.02, 1, 6]} />
            <meshBasicMaterial color="#2563eb" />
          </instancedMesh>
          <instancedMesh ref={vrhovi} args={[undefined, undefined, odabrane.length]} frustumCulled={false}>
            <coneGeometry args={[0.07, 0.18, 8]} />
            <meshBasicMaterial color="#2563eb" />
          </instancedMesh>
          <instancedMesh ref={struje} args={[undefined, undefined, 70]} frustumCulled={false}>
            <boxGeometry args={[1, 1, 1]} />
            <meshBasicMaterial color="#60a5fa" transparent opacity={0.45} />
          </instancedMesh>
        </>
      )}
    </group>
  )
}
