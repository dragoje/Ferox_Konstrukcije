'use client'

import { useRef, useState, useCallback, useEffect } from 'react'
import * as THREE from 'three'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { OrbitControls, Line, Html, Grid } from '@react-three/drei'
import { getResetkaGeometrija, getVisinaKrova, PAD_KROVA_STEPENI } from '@/lib/kalkulacija'

// Paleta: grafit i čelik, rožnjače u prigušenoj crvenoj (boja brenda)
const VIS_COLORS = {
  post: '#334155',        // grafit — stubovi
  anker: '#1e293b',       // tamne ploče na stubovima
  binderMain: '#3d5a80',  // čelično plava — glavni profili bindera
  binderCross: '#8096ae', // svetliji čelik — vertikale i dijagonale
  purlin: '#a33b2c',      // prigušena crvena — rožnjače
  slab: '#d3d6da',        // beton
  background: '#eef1f5',  // pozadina scene
  dimension: '#475569',   // kotirne linije
  letva: '#5f8f3e',       // zelena — letve za panel ili lim
  kosnik: '#0d9488',      // predlog: košnici (tirkizna)
  zatega: '#ea8a0c',      // predlog: zatege u krstu (ćilibar)
}

const BACKGROUND_TOP = '#f8fafc'
const BACKGROUND_BOTTOM = '#e4e8ee'
const BACKGROUND_GRADIENT = `linear-gradient(180deg, ${BACKGROUND_TOP} 0%, ${BACKGROUND_BOTTOM} 100%)`

const STEEL = { metalness: 0.35, roughness: 0.5 }

const SLAB_THICKNESS = 0.5 // 50 cm betonska ploča
const ANKER_PLATE_SIZE = 0.2 // anker ploča 20×20 cm
const SLAB_OVERHANG_BEYOND_ANKER = 0.1 // 10 cm iza spoljašnje ivice anker ploče
const SLAB_EDGE_INSET = ANKER_PLATE_SIZE / 2 + SLAB_OVERHANG_BEYOND_ANKER

// Pogledi: pravac kamere od centra hale (x = dužina, y = visina, z = širina)
// fov: ugao kamere — ravni pogledi imaju mali ugao, pa izgledaju kao tehnički crtež
const VIEWS = {
  iso: { label: '3D', dir: [0.78, 0.62, 1], fov: 30 },
  front: { label: 'Čeono', dir: [1, 0.04, 0], fov: 12 },
  side: { label: 'Bočno', dir: [0, 0.04, 1], fov: 12 },
  top: { label: 'Odozgo', dir: [0, 1, 0.001], fov: 12 },
}

// "100x100" → [0.1, 0.1] u metrima
function parseProfileM(tip, fallbackMm) {
  const parts = String(tip || '').split('x').map(Number)
  const a = parts[0] > 0 ? parts[0] : fallbackMm[0]
  const b = parts[1] > 0 ? parts[1] : (parts[0] > 0 ? parts[0] : fallbackMm[1])
  return [a / 1000, b / 1000]
}

function SteelMaterial({ color }) {
  return <meshStandardMaterial color={color} {...STEEL} />
}

function Post({ position, height, size }) {
  const plate = size + 0.1
  return (
    <group position={position}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[size, height, size]} />
        <SteelMaterial color={VIS_COLORS.post} />
      </mesh>
      {/* Ploča na dnu i na vrhu stuba */}
      <mesh position={[0, -height / 2 + 0.01, 0]} castShadow receiveShadow>
        <boxGeometry args={[plate, 0.02, plate]} />
        <SteelMaterial color={VIS_COLORS.anker} />
      </mesh>
      <mesh position={[0, height / 2 - 0.01, 0]} castShadow receiveShadow>
        <boxGeometry args={[plate, 0.02, plate]} />
        <SteelMaterial color={VIS_COLORS.anker} />
      </mesh>
    </group>
  )
}

// Greda od tačke A do tačke B
function BeamFromTo({ from, to, size, color }) {
  const direction = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2])
  const length = direction.length()
  if (length === 0) return null

  const midpoint = new THREE.Vector3((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2)
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())

  return (
    <mesh position={midpoint} quaternion={quaternion} castShadow receiveShadow>
      <boxGeometry args={[size, length, size]} />
      <SteelMaterial color={color} />
    </mesh>
  )
}

// Okrugla šipka od tačke A do tačke B (zatege)
function RodFromTo({ from, to, radius = 0.018, color }) {
  const direction = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2])
  const length = direction.length()
  if (length === 0) return null

  const midpoint = new THREE.Vector3((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2)
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())

  return (
    <mesh position={midpoint} quaternion={quaternion} castShadow>
      <cylinderGeometry args={[radius, radius, length, 8]} />
      <SteelMaterial color={color} />
    </mesh>
  )
}

function getRoofGeometry(width, padKrova) {
  const roofPitchDegrees = PAD_KROVA_STEPENI[padKrova]
  const roofPitchAngle = (roofPitchDegrees * Math.PI) / 180
  const roofSlopeRatio = Math.tan(roofPitchAngle)
  const slopeRun = padKrova === 1 ? width : width / 2
  const maxRoofHeight = getVisinaKrova(width, padKrova)
  const slopeLength = Math.sqrt(slopeRun ** 2 + maxRoofHeight ** 2)

  return { roofSlopeRatio, roofPitchAngle, maxRoofHeight, slopeRun, slopeLength }
}

function getStubTopHeight(zPos, width, padKrova, maxRoofHeight) {
  if (padKrova === 1) {
    const distanceFromLeft = zPos - (-width / 2)
    return maxRoofHeight * (distanceFromLeft / width)
  }
  const distanceFromCenter = Math.abs(zPos)
  return maxRoofHeight * (1 - distanceFromCenter / (width / 2))
}

// Dijagonale: gornji čvor višeg polja → donji čvor sledećeg, u pravcu pada krova
function getDiagonalBraces(stubPositions, width, padKrova, maxRoofHeight) {
  const sorted = [...stubPositions].sort((a, b) => a - b)
  const braces = []

  for (let i = 0; i < sorted.length - 1; i++) {
    const zA = sorted[i]
    const zB = sorted[i + 1]
    const midZ = (zA + zB) / 2

    let zTop, zBottom
    if (padKrova === 1 || midZ <= 0) {
      zTop = zB
      zBottom = zA
    } else {
      zTop = zA
      zBottom = zB
    }

    const topY = getStubTopHeight(zTop, width, padKrova, maxRoofHeight)
    if (topY < 0.01) continue

    braces.push({ from: [0, 0, zBottom], to: [0, topY, zTop] })
  }

  return braces
}

// Binder: donji pojas, gornji pojas (jedna ili dve vode), vertikale i dijagonale
function Binder({ position, width, padKrova, maxRoofHeight, profili, stubPositions }) {
  const mainProfile = profili?.[0]
  const crossProfile = profili?.[1]

  const mainSize = mainProfile ? parseFloat(mainProfile.tip.split('x')[0]) / 1000 : 0.08
  const crossSize = crossProfile ? parseFloat(crossProfile.tip.split('x')[0]) / 1000 : 0.04

  const color = VIS_COLORS.binderMain
  const crossColor = VIS_COLORS.binderCross

  const diagonalBraces = crossProfile && stubPositions
    ? getDiagonalBraces(stubPositions, width, padKrova, maxRoofHeight)
    : []

  return (
    <group position={position}>
      {/* Donji pojas */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[mainSize, mainSize, width]} />
        <SteelMaterial color={color} />
      </mesh>

      {padKrova === 1 ? (
        <>
          <mesh position={[0, maxRoofHeight / 2, width / 2]} castShadow receiveShadow>
            <boxGeometry args={[mainSize, maxRoofHeight, mainSize]} />
            <SteelMaterial color={color} />
          </mesh>
          <BeamFromTo from={[0, 0, -width / 2]} to={[0, maxRoofHeight, width / 2]} size={mainSize} color={color} />
          {crossProfile && stubPositions && stubPositions.map((zPos, idx) => {
            const distanceFromLeft = zPos - (-width / 2)
            const topBeamY = maxRoofHeight * (1 - distanceFromLeft / width)
            const supportHeight = maxRoofHeight - topBeamY
            if (supportHeight < 0.01) return null
            return (
              <mesh key={`support-1voda-${idx}`} position={[0, supportHeight / 2, zPos]} castShadow receiveShadow>
                <boxGeometry args={[crossSize, supportHeight, crossSize]} />
                <SteelMaterial color={crossColor} />
              </mesh>
            )
          })}
        </>
      ) : (
        <>
          <BeamFromTo from={[0, 0, -width / 2]} to={[0, maxRoofHeight, 0]} size={mainSize} color={color} />
          <BeamFromTo from={[0, 0, width / 2]} to={[0, maxRoofHeight, 0]} size={mainSize} color={color} />
          {crossProfile && stubPositions && stubPositions.map((zPos, idx) => {
            const distanceFromCenter = Math.abs(zPos)
            const supportHeight = maxRoofHeight * (1 - distanceFromCenter / (width / 2))
            if (supportHeight < 0.01) return null
            return (
              <mesh key={`support-2vode-${idx}`} position={[0, supportHeight / 2, zPos]} castShadow receiveShadow>
                <boxGeometry args={[crossSize, supportHeight, crossSize]} />
                <SteelMaterial color={crossColor} />
              </mesh>
            )
          })}
        </>
      )}

      {diagonalBraces.map((brace, idx) => (
        <BeamFromTo key={`diag-${idx}`} from={brace.from} to={brace.to} size={crossSize} color={crossColor} />
      ))}
    </group>
  )
}

const RIDGE_PURLIN_OFFSET = 0.03 // dve rožnjače priljubljene na slivu (2 vode)

// Pozicije rožnjača popreko širine
function getRoznjacePositions(width, count, padKrova) {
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
function getBinderStubPositions(width, count, padKrova) {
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

// Rešetkasti nosač između dva stuba na dužoj strani: pojasevi, krajnje vertikale i cik-cak ispuna
function Resetka({ xFrom, xTo, z, yTop, profili, visinaCm }) {
  const [chord] = parseProfileM(profili?.[0]?.tip, [80, 60])
  const [web] = parseProfileM(profili?.[1]?.tip, [40, 40])
  const len = xTo - xFrom
  // Ista geometrija kao u proračunu mase (lib/kalkulacija.js)
  const { osovinskaVisina, brojPanela: panels } = getResetkaGeometrija(len, visinaCm, chord)
  const yT = yTop - chord / 2
  const yB = yT - osovinskaVisina
  const pw = len / panels
  const diagonals = Array.from({ length: panels }, (_, i) => {
    const x1 = xFrom + i * pw
    const x2 = x1 + pw
    return i % 2 === 0 ? [[x1, yB, z], [x2, yT, z]] : [[x1, yT, z], [x2, yB, z]]
  })

  return (
    <group>
      <BeamFromTo from={[xFrom, yT, z]} to={[xTo, yT, z]} size={chord} color={VIS_COLORS.binderMain} />
      <BeamFromTo from={[xFrom, yB, z]} to={[xTo, yB, z]} size={chord} color={VIS_COLORS.binderMain} />
      <BeamFromTo from={[xFrom, yB, z]} to={[xFrom, yT, z]} size={web} color={VIS_COLORS.binderCross} />
      <BeamFromTo from={[xTo, yB, z]} to={[xTo, yT, z]} size={web} color={VIS_COLORS.binderCross} />
      {diagonals.map(([a, b], k) => (
        <BeamFromTo key={k} from={a} to={b} size={web} color={VIS_COLORS.binderCross} />
      ))}
    </group>
  )
}

function RoofPurlin({ position, length, rotation, profileHeight, profileWidth }) {
  return (
    <mesh position={position} rotation={rotation} castShadow receiveShadow>
      <boxGeometry args={[length, profileHeight, profileWidth]} />
      <SteelMaterial color={VIS_COLORS.purlin} />
    </mesh>
  )
}

/**
 * Predlog ukrućenja (nije u ceni):
 *  - košnici: na svakom stubu, u ravni bindera, ~45° od stuba do donjeg pojasa bindera
 *  - zatege u krstu (X): krov i obe duže strane u krajnjim poljima, plus srednje polje
 *    tako da između dva polja sa spregom ne ostane više od 5 polja bez njega
 *  - na strani sa rešetkama zidni krst ide ispod rešetke, između stubova na njenim krajevima
 */
function getUkrucenja({ length, width, height, padKrova, brojBindera, resetkeStrane, resetkeOse, resetkaVisinaM, stubSize, stubSizeR, mainSize }) {
  const count = Math.max(0, brojBindera)
  const brojPolja = count - 1
  if (brojPolja < 1) return null
  const spacing = length / brojPolja
  const axisX = Array.from({ length: count }, (_, i) => -length / 2 + i * spacing)
  const y0 = SLAB_THICKNESS
  const yTop = y0 + height
  const { roofPitchAngle, maxRoofHeight, slopeLength } = getRoofGeometry(width, padKrova)

  const srednja = Math.max(0, Math.ceil((brojPolja - 7) / 6))
  const polja = [...new Set([
    0,
    ...Array.from({ length: srednja }, (_, k) => Math.round(((k + 1) * (brojPolja - 1)) / (srednja + 1))),
    brojPolja - 1,
  ])].sort((a, b) => a - b)

  const imaResetke = resetkeStrane > 0 && Array.isArray(resetkeOse) && resetkeOse.length > 1
  const resetkeZ = !imaResetke ? [] : resetkeStrane >= 2 ? [width / 2, -width / 2] : [width / 2]

  const zatege = []
  // Krov: zatege leže na gornjem pojasu bindera, svaka ravan krova podeljena na kvadratna polja
  const lift = (mainSize / 2 + 0.015) / Math.cos(roofPitchAngle)
  const ravni = padKrova === 1
    ? [(t) => [-width / 2 + t * width, yTop + t * maxRoofHeight + lift]]
    : [
        (t) => [-width / 2 + (t * width) / 2, yTop + t * maxRoofHeight + lift],
        (t) => [width / 2 - (t * width) / 2, yTop + t * maxRoofHeight + lift],
      ]
  const deloviNagiba = Math.max(1, Math.round(slopeLength / spacing))
  for (const b of polja) {
    for (const ravan of ravni) {
      for (let j = 0; j < deloviNagiba; j++) {
        const [za, ya] = ravan(j / deloviNagiba)
        const [zb, yb] = ravan((j + 1) / deloviNagiba)
        zatege.push({ from: [axisX[b], ya, za], to: [axisX[b + 1], yb, zb], gde: 'krov' })
        zatege.push({ from: [axisX[b], yb, zb], to: [axisX[b + 1], ya, za], gde: 'krov' })
      }
    }
  }

  // Duži zidovi: krst sa spoljne strane stubova
  const zidniRasponi = []
  for (const z of [width / 2, -width / 2]) {
    const naResetki = resetkeZ.includes(z)
    const zf = z + Math.sign(z) * ((naResetki ? stubSizeR : stubSize) / 2 + 0.015)
    const vrh = naResetki ? yTop - resetkaVisinaM - 0.03 : yTop - 0.05
    const uradjeno = new Set()
    for (const b of polja) {
      let a = b
      let c = b + 1
      if (naResetki) {
        for (let k = 0; k < resetkeOse.length - 1; k++) {
          if (resetkeOse[k] <= b && b < resetkeOse[k + 1]) {
            a = resetkeOse[k]
            c = resetkeOse[k + 1]
          }
        }
      }
      const kljuc = `${a}-${c}`
      if (uradjeno.has(kljuc)) continue
      uradjeno.add(kljuc)
      zidniRasponi.push({ a, c, naResetki })
      zatege.push({ from: [axisX[a], y0 + 0.12, zf], to: [axisX[c], vrh, zf], gde: 'zid' })
      zatege.push({ from: [axisX[a], vrh, zf], to: [axisX[c], y0 + 0.12, zf], gde: 'zid' })
    }
  }

  // Košnici: na svakom stubu, 45°, krak ≈ četvrtina visine (0,6–1 m)
  const krak = Math.min(1, Math.max(0.6, height * 0.25))
  const kosnici = []
  axisX.forEach((x, i) => {
    for (const z of [width / 2, -width / 2]) {
      const naResetki = resetkeZ.includes(z)
      if (naResetki && !resetkeOse.includes(i)) continue
      const size = naResetki ? stubSizeR : stubSize
      const sgn = Math.sign(z)
      kosnici.push({
        from: [x, yTop - krak, z - (sgn * size) / 2],
        to: [x, yTop - mainSize / 2, z - sgn * (size / 2 + krak)],
      })
    }
  })

  const duzina = (e) => Math.hypot(e.to[0] - e.from[0], e.to[1] - e.from[1], e.to[2] - e.from[2])
  return {
    polja,
    zatege,
    kosnici,
    zidniRasponi,
    krak,
    duzinaKosnika: kosnici.length ? duzina(kosnici[0]) : 0,
    brojZategaKrov: zatege.filter((e) => e.gde === 'krov').length,
    brojZategaZid: zatege.filter((e) => e.gde === 'zid').length,
    duzinaZatega: zatege.reduce((sum, e) => sum + duzina(e), 0),
  }
}

function Ukrucenja({ data }) {
  if (!data) return null
  return (
    <group>
      {data.kosnici.map((e, i) => (
        <BeamFromTo key={`kosnik-${i}`} from={e.from} to={e.to} size={0.06} color={VIS_COLORS.kosnik} />
      ))}
      {data.zatege.map((e, i) => (
        <RodFromTo key={`zatega-${i}`} from={e.from} to={e.to} color={VIS_COLORS.zatega} />
      ))}
    </group>
  )
}

// Letve po segmentima iz getLetveRaspored (t duž zida, y od ploče), profil na kant.
// Duže strane: spolja preko stubova. Kalkani: između stubova, spoljnom ivicom u ravni sa njima.
function Letve({ raspored, tip, length, width, poluStub }) {
  if (!raspored) return null
  const [dubina, visina] = parseProfileM(tip, [60, 40])
  return (
    <group>
      {raspored.zidovi.flatMap((zid) =>
        zid.segmenti.map((s, i) => {
          const naPocetku = s.t1 < 1e-6
          const naKraju = s.t2 > zid.duzina - 1e-6
          const y = SLAB_THICKNESS + Math.max(visina / 2, s.y)
          let pozicija
          let dimenzije
          if (zid.kalkan) {
            const t1 = s.t1 + (naPocetku ? poluStub.pozadi : poluStub.kalkan)
            const t2 = s.t2 - (naKraju ? poluStub.napred : poluStub.kalkan)
            const x = length / 2 + poluStub.pozadi - dubina / 2
            pozicija = [zid.id === 'kraj' ? x : -x, y, -width / 2 + (t1 + t2) / 2]
            dimenzije = [dubina, visina, t2 - t1]
          } else {
            const lice = poluStub[zid.id]
            const t1 = naPocetku ? s.t1 - lice : s.t1
            const t2 = naKraju ? s.t2 + lice : s.t2
            const z = width / 2 + lice + dubina / 2
            pozicija = [-length / 2 + (t1 + t2) / 2, y, zid.id === 'napred' ? z : -z]
            dimenzije = [t2 - t1, visina, dubina]
          }
          return (
            <mesh key={`${zid.id}-${i}`} position={pozicija} castShadow receiveShadow>
              <boxGeometry args={dimenzije} />
              <SteelMaterial color={VIS_COLORS.letva} />
            </mesh>
          )
        })
      )}
    </group>
  )
}

function ShedStructure({
  length, width, height, padKrova, brojBindera, brojRoznjacaPoBinderu, binderProfili, stubTip, roznjacaTip,
  resetkeStrane = 0, resetkeOse = null, resetkaProfili = null, resetkaVisinaCm = 50, stubTipResetke = null,
  ukrucenja = null, kalkanskihPocetak = 0, kalkanskihKraj = 0, stubTipKalkan = null, letve = null, letvaTip = null,
}) {
  const { roofPitchAngle, maxRoofHeight } = getRoofGeometry(width, padKrova)
  const slabTopY = SLAB_THICKNESS

  const [stubSize] = parseProfileM(stubTip, [100, 100])
  const [stubSizeR] = parseProfileM(stubTipResetke || stubTip, [100, 100])
  const [stubSizeK] = parseProfileM(stubTipKalkan || stubTip, [100, 100])
  const [purlinH, purlinW] = parseProfileM(roznjacaTip, [60, 40])
  const mainSize = binderProfili?.[0] ? parseFloat(binderProfili[0].tip.split('x')[0]) / 1000 : 0.08

  const count = Math.max(0, brojBindera)
  const spacing = count > 1 ? length / (count - 1) : 0
  const axisX = Array.from({ length: count }, (_, i) => (count > 1 ? -length / 2 + i * spacing : 0))

  // Rešetke: strana +z (bliža kameri) za jednu stranu, obe strane za dve
  const imaResetke = resetkeStrane > 0 && Array.isArray(resetkeOse) && resetkeOse.length > 1
  const resetkeZ = !imaResetke ? [] : resetkeStrane >= 2 ? [width / 2, -width / 2] : [width / 2]
  const resetkeSegmenti = imaResetke ? resetkeOse.slice(1).map((b, j) => [axisX[resetkeOse[j]], axisX[b]]) : []
  const imaStub = (i, z) => !resetkeZ.includes(z) || resetkeOse.includes(i)
  const velicinaStuba = (z) => (resetkeZ.includes(z) ? stubSizeR : stubSize)

  const roznjacePositions = getRoznjacePositions(width, brojRoznjacaPoBinderu, padKrova)
  const stubPositions = getBinderStubPositions(width, brojRoznjacaPoBinderu, padKrova)

  // Rožnjače leže na gornjem pojasu bindera
  const purlinLift = (mainSize / 2 + purlinH / 2) / Math.cos(roofPitchAngle)
  const roofPurlins = roznjacePositions.map((zPos) => {
    if (padKrova === 1) {
      const yOffset = ((zPos + width / 2) / width) * maxRoofHeight
      return { position: [0, slabTopY + height + yOffset + purlinLift, zPos], rotation: [roofPitchAngle, 0, 0] }
    }
    const yOffset = (Math.abs(zPos) / (width / 2)) * maxRoofHeight
    return {
      position: [0, slabTopY + height + maxRoofHeight - yOffset + purlinLift, zPos],
      rotation: [roofPitchAngle * (zPos > 0 ? -1 : 1), 0, 0],
    }
  })

  return (
    <group>
      {/* Betonska ploča — donja ivica na y=0, 10 cm šire od anker ploča sa svake strane */}
      <mesh position={[0, SLAB_THICKNESS / 2, 0]} receiveShadow>
        <boxGeometry args={[length + 2 * SLAB_EDGE_INSET, SLAB_THICKNESS, width + 2 * SLAB_EDGE_INSET]} />
        <meshStandardMaterial color={VIS_COLORS.slab} roughness={0.95} metalness={0} />
      </mesh>

      {axisX.map((x, i) => (
        <group key={`osa-${x}`}>
          {imaStub(i, -width / 2) && <Post position={[x, slabTopY + height / 2, -width / 2]} height={height} size={velicinaStuba(-width / 2)} />}
          {imaStub(i, width / 2) && <Post position={[x, slabTopY + height / 2, width / 2]} height={height} size={velicinaStuba(width / 2)} />}
          <Binder
            position={[x, slabTopY + height, 0]}
            width={width}
            padKrova={padKrova}
            maxRoofHeight={maxRoofHeight}
            profili={binderProfili}
            stubPositions={stubPositions}
          />
        </group>
      ))}

      {resetkeZ.map((z) =>
        resetkeSegmenti.map(([x1, x2], j) => (
          <Resetka key={`resetka-${z}-${j}`} xFrom={x1} xTo={x2} z={z} yTop={slabTopY + height} profili={resetkaProfili} visinaCm={resetkaVisinaCm} />
        ))
      )}

      {/* Kalkanski stubovi: do donje ivice donjeg pojasa bindera */}
      {[[axisX[0], kalkanskihPocetak], [axisX[axisX.length - 1], kalkanskihKraj]].map(([x, broj], strana) =>
        Array.from({ length: broj }, (_, k) => {
          const visinaStuba = height - mainSize / 2
          return (
            <Post
              key={`kalkan-${strana}-${k}`}
              position={[x, slabTopY + visinaStuba / 2, -width / 2 + ((k + 1) * width) / (broj + 1)]}
              height={visinaStuba}
              size={stubSizeK}
            />
          )
        })
      )}

      <Letve
        raspored={letve}
        tip={letvaTip}
        length={length}
        width={width}
        poluStub={{ napred: velicinaStuba(width / 2) / 2, pozadi: velicinaStuba(-width / 2) / 2, kalkan: stubSizeK / 2 }}
      />

      <Ukrucenja data={ukrucenja} />

      {roofPurlins.map((purlin, idx) => (
        <RoofPurlin
          key={`purlin-${idx}`}
          position={purlin.position}
          rotation={purlin.rotation}
          length={length}
          profileHeight={purlinH}
          profileWidth={purlinW}
        />
      ))}
    </group>
  )
}

const getDimensionGap = (length, width) => Math.max(0.45, Math.min(length, width) * 0.1)

// Prostor koji kamera mora da obuhvati: hala, ploča i kotirne linije
function getSceneBounds(length, width, height, padKrova) {
  const { maxRoofHeight } = getRoofGeometry(width, padKrova)
  const gap = getDimensionGap(length, width)
  return new THREE.Box3(
    new THREE.Vector3(-length / 2 - SLAB_EDGE_INSET, 0, -width / 2 - gap * 0.55 - 0.3),
    new THREE.Vector3(length / 2 + gap + 0.4, SLAB_THICKNESS + height + maxRoofHeight + 0.2, width / 2 + gap + 0.4),
  )
}

// Kamera koja ceo prostor drži u kadru: najmanja udaljenost, pa centriranje slike
// (perspektiva pomera bliži deo hale ka dnu kadra, pa se cilj pomera dok slika ne bude u sredini)
function computeFit(camera, bounds, dirArr, fov, margin = 0.84) {
  const cam = camera.clone()
  cam.fov = fov
  cam.updateProjectionMatrix()
  const dir = new THREE.Vector3(...dirArr).normalize()
  const { min, max } = bounds
  const corners = []
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    corners.push(new THREE.Vector3(x, y, z))
  }
  const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius
  const p = new THREE.Vector3()

  const place = (target, d) => {
    cam.position.copy(target).addScaledVector(dir, d)
    cam.lookAt(target)
    cam.updateMatrixWorld()
  }
  const project = (c) => {
    p.copy(c).applyMatrix4(cam.matrixWorldInverse)
    if (p.z > -cam.near) return null
    return p.applyMatrix4(cam.projectionMatrix)
  }
  const fitDistance = (target) => {
    let lo = radius * 0.1
    let hi = radius * 200
    for (let i = 0; i < 40; i++) {
      const d = (lo + hi) / 2
      place(target, d)
      const fits = corners.every((c) => {
        const q = project(c)
        return q && Math.abs(q.x) <= margin && Math.abs(q.y) <= margin
      })
      if (fits) hi = d
      else lo = d
    }
    return hi
  }

  let target = bounds.getCenter(new THREE.Vector3())
  let d = fitDistance(target)
  const tanV = Math.tan(THREE.MathUtils.degToRad(fov) / 2)
  for (let pass = 0; pass < 4; pass++) {
    place(target, d)
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const c of corners) {
      const q = project(c)
      if (!q) continue
      minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x)
      minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y)
    }
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1)
    target = target.clone()
      .addScaledVector(right, ((minX + maxX) / 2) * d * tanV * cam.aspect)
      .addScaledVector(up, ((minY + maxY) / 2) * d * tanV)
    d = fitDistance(target)
  }

  return { position: target.clone().addScaledVector(dir, d), target, fov }
}

// Postavlja kameru tako da je cela hala u kadru; posle promene dimenzija ili pogleda glatko prelazi
function CameraRig({ bounds, viewDir, viewFov, fitKey, controlsRef }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const latest = useRef({ bounds, viewDir, viewFov })
  latest.current = { bounds, viewDir, viewFov }
  const anim = useRef(null)
  const hasFitted = useRef(false)

  useEffect(() => {
    const controls = controlsRef.current
    const goal = computeFit(camera, latest.current.bounds, latest.current.viewDir, latest.current.viewFov)

    if (!hasFitted.current || !controls) {
      camera.fov = goal.fov
      camera.updateProjectionMatrix()
      camera.position.copy(goal.position)
      camera.lookAt(goal.target)
      if (controls) {
        controls.target.copy(goal.target)
        controls.update()
        hasFitted.current = true
      }
      return
    }

    anim.current = {
      t: 0,
      fromTarget: controls.target.clone(),
      toTarget: goal.target,
      fromOffset: camera.position.clone().sub(controls.target),
      toOffset: goal.position.clone().sub(goal.target),
      fromFov: camera.fov,
      toFov: goal.fov,
    }
  }, [fitKey, size.width, size.height, camera, controlsRef])

  // Korisnik je uhvatio kameru — prekini animaciju
  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    const stop = () => { anim.current = null }
    controls.addEventListener('start', stop)
    return () => controls.removeEventListener('start', stop)
  }, [controlsRef])

  useFrame((_, delta) => {
    const a = anim.current
    const controls = controlsRef.current
    if (!a || !controls) return
    a.t = Math.min(1, a.t + delta / 0.7)
    const k = 1 - Math.pow(1 - a.t, 3)
    controls.target.lerpVectors(a.fromTarget, a.toTarget, k)
    const dir = a.fromOffset.clone().normalize().lerp(a.toOffset.clone().normalize(), k).normalize()
    const dist = a.fromOffset.length() + (a.toOffset.length() - a.fromOffset.length()) * k
    camera.position.copy(controls.target).addScaledVector(dir, dist)
    camera.fov = a.fromFov + (a.toFov - a.fromFov) * k
    camera.updateProjectionMatrix()
    controls.update()
    if (a.t >= 1) anim.current = null
  })

  return null
}

const DIMENSION_LABEL_STYLE = {
  color: '#0f172a',
  fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  fontSize: '12px',
  fontWeight: 600,
  lineHeight: '16px',
  fontVariantNumeric: 'tabular-nums',
  background: '#ffffff',
  padding: '3px 8px',
  borderRadius: '6px',
  border: '1px solid #cbd5e1',
  boxShadow: '0 1px 3px rgba(15,23,42,0.12)',
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
  userSelect: 'none',
}

// Na malom prikazu (telefon) natpisi se smanjuju da ne prekriju halu
function getLabelScale(viewWidth, viewHeight) {
  return Math.min(1, Math.max(0.75, Math.min(viewWidth, viewHeight) / 480))
}

// Tačka u sceni → piksel na prikazu, tako da ceo natpis ostane unutar ivica
function projectLabel(worldPosition, camera, size) {
  const v = worldPosition.clone().project(camera)
  const scale = getLabelScale(size.width, size.height)
  const marginX = 42 * scale + 4
  const marginY = 12 * scale + 4
  const x = ((v.x + 1) / 2) * size.width
  const y = ((1 - v.y) / 2) * size.height
  return [
    Math.min(size.width - marginX, Math.max(marginX, x)),
    Math.min(size.height - marginY, Math.max(marginY, y)),
  ]
}

const calculateLabelPosition = (el, camera, size) =>
  projectLabel(new THREE.Vector3().setFromMatrixPosition(el.matrixWorld), camera, size)

function DimensionLabel({ position, children, portal }) {
  const size = useThree((s) => s.size)
  const scale = getLabelScale(size.width, size.height)
  return (
    <Html position={position} center zIndexRange={[20, 0]} portal={portal} calculatePosition={calculateLabelPosition}>
      <div style={{ ...DIMENSION_LABEL_STYLE, transform: `scale(${scale})` }}>{children}</div>
    </Html>
  )
}

function drawBox(ctx, x, y, w, h, radius, borderColor) {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
  ctx.save()
  ctx.shadowColor = 'rgba(15,23,42,0.14)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 2
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.restore()
  ctx.lineWidth = 1
  ctx.strokeStyle = borderColor
  ctx.stroke()
}

// Natpis kote na kopiranoj slici: tekst se centrira po stvarnoj visini slova
function drawDimensionLabel(ctx, { x, y, text }, scale, fontFamily) {
  ctx.font = `600 ${12 * scale}px ${fontFamily}`
  const w = ctx.measureText(text).width + 18 * scale
  const h = 24 * scale
  drawBox(ctx, x - w / 2, y - h / 2, w, h, 6 * scale, '#cbd5e1')
  ctx.fillStyle = '#0f172a'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(text, x, y + ctx.measureText('D').actualBoundingBoxAscent / 2)
}

// Tabla „Dimenzije hale“ u donjem desnom uglu kopirane slike
function drawInfoBox(ctx, viewWidth, viewHeight, scale, fontFamily, { dimenzije, opis }) {
  const rows = [
    { text: 'DIMENZIJE HALE', font: `600 ${10 * scale}px ${fontFamily}`, color: '#64748b', y: 19 },
    { text: dimenzije, font: `600 ${16 * scale}px ${fontFamily}`, color: '#0f172a', y: 39 },
    { text: opis, font: `400 ${11 * scale}px ${fontFamily}`, color: '#64748b', y: 56 },
  ]
  const textWidth = Math.max(...rows.map((row) => {
    ctx.font = row.font
    return ctx.measureText(row.text).width
  }))
  const w = textWidth + 24 * scale
  const h = 67 * scale
  const x = viewWidth - w - 12
  const y = viewHeight - h - 12
  drawBox(ctx, x, y, w, h, 8 * scale, '#e2e8f0')
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  rows.forEach((row) => {
    ctx.font = row.font
    ctx.fillStyle = row.color
    ctx.fillText(row.text, x + 12 * scale, y + row.y * scale)
  })
}

function DimensionTick({ from, to }) {
  return <Line points={[from, to]} color={VIS_COLORS.dimension} lineWidth={1.5} />
}

// Kotirne linije: D (dužina), Š (širina), V (visina) — sa strane okrenute ka kameri
function DimensionAnnotations({ length, width, height, slabTopY, portal, view, labelsRef }) {
  const gap = getDimensionGap(length, width)
  const tick = 0.15

  const xMin = -length / 2
  const xMax = length / 2
  const zMin = -width / 2
  const zMax = width / 2
  const yBase = slabTopY
  const yTop = slabTopY + height

  const dZ = zMax + gap
  const dY = yBase + 0.05
  const sX = xMax + gap
  const vX = xMax + gap * 0.55
  const vZ = zMin - gap * 0.55

  // U ravnim pogledima kota koja gleda ka kameri bi se preklapala sa ostalima
  const showD = view !== 'front'
  const showS = view !== 'side'
  const showV = view !== 'top'

  const labelD = { text: `D = ${length} m`, position: [(xMin + xMax) / 2, dY, dZ] }
  const labelS = { text: `Š = ${width} m`, position: [sX, dY, (zMin + zMax) / 2] }
  const labelV = { text: `V = ${height} m`, position: [vX, (yBase + yTop) / 2, vZ] }

  // Iste kote se crtaju i na kopiranoj slici
  useEffect(() => {
    labelsRef.current = [showD && labelD, showS && labelS, showV && labelV].filter(Boolean)
  })

  return (
    <group>
      {showD && (
        <>
          <DimensionTick from={[xMin, dY, dZ]} to={[xMax, dY, dZ]} />
          <DimensionTick from={[xMin, dY, dZ - tick]} to={[xMin, dY, dZ + tick]} />
          <DimensionTick from={[xMax, dY, dZ - tick]} to={[xMax, dY, dZ + tick]} />
          <DimensionLabel position={labelD.position} portal={portal}>{labelD.text}</DimensionLabel>
        </>
      )}
      {showS && (
        <>
          <DimensionTick from={[sX, dY, zMin]} to={[sX, dY, zMax]} />
          <DimensionTick from={[sX - tick, dY, zMin]} to={[sX + tick, dY, zMin]} />
          <DimensionTick from={[sX - tick, dY, zMax]} to={[sX + tick, dY, zMax]} />
          <DimensionLabel position={labelS.position} portal={portal}>{labelS.text}</DimensionLabel>
        </>
      )}
      {showV && (
        <>
          <DimensionTick from={[vX, yBase, vZ]} to={[vX, yTop, vZ]} />
          <DimensionTick from={[vX - tick, yBase, vZ - tick]} to={[vX + tick, yBase, vZ + tick]} />
          <DimensionTick from={[vX - tick, yTop, vZ - tick]} to={[vX + tick, yTop, vZ + tick]} />
          <DimensionLabel position={labelV.position} portal={portal}>{labelV.text}</DimensionLabel>
        </>
      )}
    </group>
  )
}

function Lights({ length, width, height }) {
  const span = Math.max(length, width)
  const s = span / 2 + height + 3
  const lightPos = [span * 0.3 + 5, span * 1.3 + 16, width * 0.6 + span * 0.2 + 5]
  const far = Math.hypot(...lightPos) + s * 2

  return (
    <>
      <hemisphereLight args={['#ffffff', '#c7ced8', 1.6]} />
      <directionalLight
        castShadow
        position={lightPos}
        intensity={1.8}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      >
        <orthographicCamera key={`${s}-${far}`} attach="shadow-camera" args={[-s, s, s, -s, 0.5, far]} />
      </directionalLight>
      <directionalLight position={[-lightPos[0], lightPos[1] * 0.6, -lightPos[2]]} intensity={0.6} />
    </>
  )
}

// Tlo: mreža od 1 m (deblje linije na 5 m) i senka
function Ground({ length, width }) {
  const span = Math.max(length, width)
  return (
    <>
      <Grid
        position={[0, 0.001, 0]}
        infiniteGrid
        cellSize={1}
        cellThickness={0.6}
        cellColor="#d5dbe3"
        sectionSize={5}
        sectionThickness={1}
        sectionColor="#b9c2ce"
        fadeDistance={span * 3 + 40}
        fadeStrength={1.5}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <planeGeometry args={[span * 6 + 60, span * 6 + 60]} />
        <shadowMaterial opacity={0.12} />
      </mesh>
    </>
  )
}

const CAPTURE_LONG_SIDE = 1600 // px; slika je oštra i kad se kopira sa telefona

// Registruje funkciju koja od trenutnog kadra pravi gotovu sliku: pozadina, scena, kote i tabla sa dimenzijama
function CaptureRegistrar({ onCaptureReady, labelsRef }) {
  const { gl, scene, camera, size } = useThree()

  useEffect(() => {
    onCaptureReady((info, fontFamily) => {
      const { width, height } = size
      const ratio = Math.min(5, Math.max(2, CAPTURE_LONG_SIDE / Math.max(width, height)))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      const ctx = canvas.getContext('2d')
      ctx.scale(canvas.width / width, canvas.height / height)

      const gradient = ctx.createLinearGradient(0, 0, 0, height)
      gradient.addColorStop(0, BACKGROUND_TOP)
      gradient.addColorStop(1, BACKGROUND_BOTTOM)
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, width, height)

      const previousRatio = gl.getPixelRatio()
      try {
        gl.setPixelRatio(ratio)
        gl.render(scene, camera)
        ctx.drawImage(gl.domElement, 0, 0, width, height)
      } finally {
        gl.setPixelRatio(previousRatio)
        gl.render(scene, camera)
      }

      const scale = getLabelScale(width, height)
      labelsRef.current.forEach(({ text, position }) => {
        const [x, y] = projectLabel(new THREE.Vector3(...position), camera, size)
        drawDimensionLabel(ctx, { x, y, text }, scale, fontFamily)
      })
      drawInfoBox(ctx, width, height, scale, fontFamily, info)

      return canvas.toDataURL('image/png')
    })
  }, [gl, scene, camera, size, onCaptureReady, labelsRef])

  return null
}

function LegendItem({ color, children }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
      {children}
    </span>
  )
}

export default function Shed3DVisualization({
  length,
  width,
  height,
  padKrova,
  brojBindera,
  brojStubova,
  brojRoznjacaPoBinderu,
  ukupanBrojRoznjaca,
  binderProfili = [],
  stubTip = '100x100',
  roznjacaTip = '60x40',
  resetkeStrane = 0,
  resetkeOse = null,
  resetkaProfili = null,
  resetkaVisinaCm = 50,
  stubTipResetke = null,
  kalkanskihPocetak = 0,
  kalkanskihKraj = 0,
  stubTipKalkan = null,
  letve = null, // rezultat getLetveRaspored
  letvaTip = null,
  onCaptureReady,
}) {
  const containerRef = useRef(null)
  const controlsRef = useRef(null)
  const captureFnRef = useRef(null)
  const labelsRef = useRef([])
  const [copyFeedback, setCopyFeedback] = useState(false)
  const [isCopying, setIsCopying] = useState(false)
  const [view, setView] = useState('iso')
  const [refitCount, setRefitCount] = useState(0)
  const [prikaziUkrucenja, setPrikaziUkrucenja] = useState(false)

  const registerCapture = useCallback((fn) => {
    captureFnRef.current = fn
  }, [])

  const dimenzijeTekst = `${length} × ${width} × ${height} m`
  const opisTekst = `D × Š × V · ${padKrova === 1 ? 'jedna voda' : 'dve vode'}`

  const captureFullImage = useCallback(async () => {
    if (!captureFnRef.current || !containerRef.current) return null
    await document.fonts?.ready
    const { fontFamily } = getComputedStyle(containerRef.current)
    return captureFnRef.current({ dimenzije: dimenzijeTekst, opis: opisTekst }, fontFamily)
  }, [dimenzijeTekst, opisTekst])

  useEffect(() => {
    if (!onCaptureReady) return
    onCaptureReady(captureFullImage)
  }, [onCaptureReady, captureFullImage])

  const handleCopyToClipboard = async () => {
    try {
      setIsCopying(true)
      const dataUrl = await captureFullImage()
      if (!dataUrl) return

      const blob = await (await fetch(dataUrl)).blob()
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])

      setCopyFeedback(true)
      setTimeout(() => setCopyFeedback(false), 2500)
    } catch (err) {
      console.error('Greška pri kopiranju slike:', err)
    } finally {
      setIsCopying(false)
    }
  }

  const selectView = (key) => {
    setView(key)
    setRefitCount((n) => n + 1)
  }

  const imaResetke = resetkeStrane > 0 && resetkeOse?.length > 1
  const ukrucenja = prikaziUkrucenja
    ? getUkrucenja({
        length,
        width,
        height,
        padKrova,
        brojBindera,
        resetkeStrane: imaResetke ? resetkeStrane : 0,
        resetkeOse,
        resetkaVisinaM: resetkaVisinaCm / 100,
        stubSize: parseProfileM(stubTip, [100, 100])[0],
        stubSizeR: parseProfileM(stubTipResetke || stubTip, [100, 100])[0],
        mainSize: binderProfili?.[0] ? parseFloat(binderProfili[0].tip.split('x')[0]) / 1000 : 0.08,
      })
    : null
  const formatMetar = (v) => v.toFixed(2).replace('.', ',')
  const listaSaI = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} i ${items[items.length - 1]}`)
  const opisPolja = ukrucenja ? listaSaI(ukrucenja.polja.map((b) => `${b + 1} (ose ${b + 1}–${b + 2})`)) : ''
  const rasponiUzResetke = ukrucenja
    ? [...new Set(ukrucenja.zidniRasponi.filter((r) => r.naResetki).map((r) => `${r.a + 1}–${r.c + 1}`))]
    : []

  const bounds = getSceneBounds(length, width, height, padKrova)
  const fitKey = `${length}|${width}|${height}|${padKrova}|${view}|${refitCount}`
  const toolbarButton = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-60 sm:text-sm'

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Pogled" className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
          {Object.entries(VIEWS).map(([key, v]) => (
            <button
              key={key}
              type="button"
              onClick={() => selectView(key)}
              aria-pressed={view === key}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                view === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => selectView(view)} className={toolbarButton} title="Vrati celu halu u kadar">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4" />
            </svg>
            Centriraj
          </button>
          <button type="button" onClick={handleCopyToClipboard} disabled={isCopying} className={toolbarButton}>
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
            <span className="whitespace-nowrap">
              {copyFeedback ? 'Kopirano!' : isCopying ? 'Kopiranje...' : 'Kopiraj sliku'}
            </span>
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative h-[380px] w-full overflow-hidden rounded-lg border border-slate-200 sm:h-[560px]"
        style={{ background: BACKGROUND_GRADIENT }}
      >
        <Canvas
          className="!absolute inset-0"
          shadows
          dpr={[1, 2]}
          gl={{ antialias: true, preserveDrawingBuffer: true, alpha: true }}
          camera={{ fov: 30, near: 0.2, far: 4000, position: [20, 14, 24] }}
          onCreated={({ gl }) => {
            gl.setClearColor(0x000000, 0)
          }}
        >
          <CaptureRegistrar onCaptureReady={registerCapture} labelsRef={labelsRef} />
          <Lights length={length} width={width} height={height} />
          <Ground length={length} width={width} />

          <OrbitControls
            ref={controlsRef}
            makeDefault
            enableDamping
            dampingFactor={0.1}
            minDistance={1}
            maxDistance={3000}
            maxPolarAngle={Math.PI / 2 - 0.02}
            zoomSpeed={1.1}
          />
          <CameraRig bounds={bounds} viewDir={VIEWS[view].dir} viewFov={VIEWS[view].fov} fitKey={fitKey} controlsRef={controlsRef} />

          <ShedStructure
            length={length}
            width={width}
            height={height}
            padKrova={padKrova}
            brojBindera={brojBindera}
            brojRoznjacaPoBinderu={brojRoznjacaPoBinderu}
            binderProfili={binderProfili}
            stubTip={stubTip}
            roznjacaTip={roznjacaTip}
            resetkeStrane={resetkeStrane}
            resetkeOse={resetkeOse}
            resetkaProfili={resetkaProfili}
            resetkaVisinaCm={resetkaVisinaCm}
            stubTipResetke={stubTipResetke}
            ukrucenja={ukrucenja}
            kalkanskihPocetak={kalkanskihPocetak}
            kalkanskihKraj={kalkanskihKraj}
            stubTipKalkan={stubTipKalkan}
            letve={letve}
            letvaTip={letvaTip}
          />

          <DimensionAnnotations
            length={length}
            width={width}
            height={height}
            slabTopY={SLAB_THICKNESS}
            portal={containerRef}
            view={view}
            labelsRef={labelsRef}
          />
        </Canvas>

        {/* Legenda — ne ulazi u kopiranu sliku */}
        <div
          className="absolute left-3 top-3 z-20 flex max-w-[calc(100%-1.5rem)] flex-wrap gap-x-3 gap-y-1 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-[11px] text-slate-700 shadow-sm"
        >
          <LegendItem color={VIS_COLORS.post}>Stubovi {brojStubova}</LegendItem>
          <LegendItem color={VIS_COLORS.binderMain}>Binderi {brojBindera}</LegendItem>
          <LegendItem color={VIS_COLORS.purlin}>Rožnjače {brojRoznjacaPoBinderu}/b · {ukupanBrojRoznjaca} m</LegendItem>
          {imaResetke && (
            <LegendItem color={VIS_COLORS.binderCross}>Rešetke {(resetkeOse.length - 1) * resetkeStrane}</LegendItem>
          )}
          {kalkanskihPocetak + kalkanskihKraj > 0 && (
            <LegendItem color={VIS_COLORS.post}>Kalkanski {kalkanskihPocetak + kalkanskihKraj}</LegendItem>
          )}
          {letve?.ukupnoMetara > 0 && (
            <LegendItem color={VIS_COLORS.letva}>Letve {letve.ukupnoMetara} m</LegendItem>
          )}
          {ukrucenja && (
            <>
              <LegendItem color={VIS_COLORS.kosnik}>Košnici {ukrucenja.kosnici.length}</LegendItem>
              <LegendItem color={VIS_COLORS.zatega}>Zatege {ukrucenja.zatege.length}</LegendItem>
            </>
          )}
        </div>

        {/* Uputstvo — ne ulazi u kopiranu sliku */}
        <p className="pointer-events-none absolute bottom-3 left-3 z-10 hidden text-[11px] text-slate-500 sm:block">
          Prevuci za rotaciju · točkić za zum · desni klik za pomeranje
        </p>

        {/* Dimenzije hale — na kopiranoj slici ih crta drawInfoBox */}
        <div className="absolute bottom-3 right-3 z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Dimenzije hale</p>
          <p className="text-sm font-semibold tabular-nums text-slate-900 sm:text-base">
            {dimenzijeTekst}
          </p>
          <p className="text-[11px] text-slate-500">{opisTekst}</p>
        </div>
      </div>

      {/* Predlog ukrućenja: uključi / isključi */}
      <div className="mt-3">
        <button
          type="button"
          role="switch"
          aria-checked={prikaziUkrucenja}
          onClick={() => setPrikaziUkrucenja((v) => !v)}
          className="inline-flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-sm transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
        >
          <span
            aria-hidden
            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${prikaziUkrucenja ? 'bg-slate-900' : 'bg-slate-300'}`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${prikaziUkrucenja ? 'translate-x-[18px]' : 'translate-x-0.5'}`}
            />
          </span>
          Predlog košnika i zatega
        </button>

        {ukrucenja && (
          <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 sm:p-4">
            <p className="font-semibold text-slate-900">
              Predlog ukrućenja <span className="text-xs font-normal text-slate-500">· orijentaciono, nije uračunato u cenu</span>
            </p>
            <ul className="mt-2 space-y-1.5">
              <li className="flex gap-2">
                <span aria-hidden className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: VIS_COLORS.kosnik }} />
                <span>
                  <strong className="font-semibold">Košnici ({ukrucenja.kosnici.length} kom):</strong> na svakom stubu, u ravni bindera, pod 45°:{' '}
                  {formatMetar(ukrucenja.krak)} m niz stub i {formatMetar(ukrucenja.krak)} m po donjem pojasu bindera (dužina ≈ {formatMetar(ukrucenja.duzinaKosnika)} m).
                </span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: VIS_COLORS.zatega }} />
                <span>
                  <strong className="font-semibold">Zatege u krst ({ukrucenja.zatege.length} kom, ≈ {Math.ceil(ukrucenja.duzinaZatega)} m):</strong>{' '}
                  u krovu ({ukrucenja.brojZategaKrov} kom) i na oba duža zida ({ukrucenja.brojZategaZid} kom), u {ukrucenja.polja.length > 1 ? 'poljima' : 'polju'} {opisPolja}.
                  {rasponiUzResetke.length > 0 && <> Na strani sa rešetkama krst ide ispod rešetke, između stubova na osama {listaSaI(rasponiUzResetke)}.</>}
                  {ukrucenja.polja.length > 2 && (
                    <> Hala je duga, pa je krst dodat i u {ukrucenja.polja.length > 3 ? 'srednjim poljima' : 'srednjem polju'} (najviše 5 polja zaredom bez krsta).</>
                  )}
                </span>
              </li>
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
