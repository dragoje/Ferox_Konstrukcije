'use client'

import { Fragment, useRef, useState, useCallback, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import * as THREE from 'three'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { OrbitControls, Line, Html, Grid } from '@react-three/drei'
import { getVisineParalelne, TIPOVI_ZATEGA, getResetkaGeometrija, getResetkeDelovi, getVisinaKrova, uvlacenjeStubova, prepustPojasa, prepustKrova, duzinaBinderica, getBrojRoznjacaPrepusta, getSirinaIzmedjuZidova } from '@/lib/kalkulacija'
import Crtez2D, { nacrtajBinder } from './Crtez2D'
import StatikaCrtez2D, { getRam, nacrtajRam } from './StatikaCrtez2D'
import { pripremiSnimak, nacrtajKadarSnimka, vremeKadra } from './statikaVideo'
import StatikaScena, { bojaIskoriscenosti, PUNO_OPTERECENJE } from './StatikaScena'
import { kgNaKrovu } from '@/lib/statika/opterecenja'
import { dovoljno, faktorTekst, najUdeo, udeoTekst } from './sigurnost'
import StatikaEkran from './StatikaEkran'
import { parseProfileM, getBinderMere, getBinderici, PLOCA_BINDERICA, getVisinaNaKraju, getDonjiPojas, getBinderStubPositions, getIspunaBindera, getIspunaParalelne, getMestaRoznjaca, getKomadiRoznjace, opisKomadaRoznjace } from '@/lib/halaGeometrija'
import { Deo, MontazaKontekst, MontazaSat, MontazaKomande, getPlanMontaze, getFazaIndex } from './Montaza'
import { VideoNapredak, VideoGotov } from './VideoMontaze'
import { VIDEO, getMereVidea, napraviVideo } from '@/lib/montazaVideo'

// Paleta: grafit i čelik, rožnjače u prigušenoj crvenoj (boja brenda)
const VIS_COLORS = {
  post: '#334155',        // grafit — stubovi
  anker: '#75859b',       // ploče na stubovima (svetlije, da se vide rupe)
  binderMain: '#3d5a80',  // čelično plava — glavni profili bindera
  binderCross: '#8096ae', // svetliji čelik — vertikale i dijagonale
  purlin: '#a33b2c',      // prigušena crvena — rožnjače
  navoj: '#1f2937',       // navojne šipke i matice
  slab: '#d3d6da',        // beton
  background: '#eef1f5',  // pozadina scene
  dimension: '#475569',   // kotirne linije
  letva: '#5f8f3e',       // zelena — letve za panel ili lim
  oblogaZid: '#f3f4f5',   // panel i lim na zidovima (svetlo siva)
  spojPanela: '#9aa3ab',
  oblogaKrov: '#4b555e',  // krov i opšivke (antracit)
  zatega: '#ea8a0c',      // zatege u krst (ćilibar)
}

const BACKGROUND_TOP = '#f8fafc'
const BACKGROUND_BOTTOM = '#e4e8ee'
const BACKGROUND_GRADIENT = `linear-gradient(180deg, ${BACKGROUND_TOP} 0%, ${BACKGROUND_BOTTOM} 100%)`

const STEEL = { metalness: 0.35, roughness: 0.5 }

const SLAB_THICKNESS = 0.5 // 50 cm betonska ploča
const SLAB_EDGE_INSET = 0.15 // donja ploča stuba viri 5 cm preko spoljne mere hale + 10 cm betona

/*
 * Ploče na stubovima, sve debljine 10 mm. Donja je centrirana na stub, a gornja je spolja u ravni sa njim (višak ide ka unutra).
 *   stub 100: donja 200×200, gornja 180×150;  stub 120: donja 220×220, gornja 220×150
 *   ostali stubovi: + 100 mm (150: donja 250×250, gornja 250×150)
 *   gornja: prva mera je popreko na binder; rupe: gornja Ø18, donja Ø21
 */
const PLOCA_DEBLJINA = 0.01
function getPloceStuba(stub) {
  const donja = stub + 0.1
  return {
    gornja: { a: stub <= 0.1 ? 0.18 : stub + 0.1, b: 0.15, rupa: 0.018 },
    donja: { a: donja, b: donja, rupa: 0.021 },
  }
}

// Pogledi: pravac kamere od centra hale (x = dužina, y = visina, z = širina)
// fov: ugao kamere — ravni pogledi imaju mali ugao, pa izgledaju kao tehnički crtež
const VIEWS = {
  iso: { label: '3D', dir: [0.78, 0.62, 1], fov: 30 },
  front: { label: '2D binder', dir: [1, 0.04, 0], fov: 12 },
  side: { label: 'Bočno', dir: [0, 0.04, 1], fov: 12 },
  top: { label: 'Odozgo', dir: [0, 1, 0.001], fov: 12 },
}

function SteelMaterial({ color }) {
  return <meshStandardMaterial color={color} {...STEEL} />
}

// Prizma: ravan presek zadat tačkama [z, y], debljine `debljina` po dužini hale (osa x)
function napraviPrizmu(tacke, debljina) {
  const oblik = new THREE.Shape(tacke.map(([z, y]) => new THREE.Vector2(z, y)))
  const g = new THREE.ExtrudeGeometry(oblik, { depth: debljina, bevelEnabled: false })
  g.translate(0, 0, -debljina / 2)
  g.rotateY(-Math.PI / 2)
  return g
}

// Vodoravna ploča a (po dužini hale) × b, u odnosu na osu stuba; rupe su [x, z]
function napraviPlocu({ a, b, rupa }, [dx, dz], rupe) {
  const oblik = new THREE.Shape()
  // Posle rotacije u ravan poda osa y oblika postaje −z
  oblik.moveTo(dx - a / 2, -dz - b / 2)
  oblik.lineTo(dx + a / 2, -dz - b / 2)
  oblik.lineTo(dx + a / 2, -dz + b / 2)
  oblik.lineTo(dx - a / 2, -dz + b / 2)
  oblik.closePath()
  for (const [x, z] of rupe) {
    const krug = new THREE.Path()
    krug.absarc(x, -z, rupa / 2, 0, Math.PI * 2, true)
    oblik.holes.push(krug)
  }
  const g = new THREE.ExtrudeGeometry(oblik, { depth: PLOCA_DEBLJINA, bevelEnabled: false, curveSegments: 10 })
  g.translate(0, 0, -PLOCA_DEBLJINA / 2)
  g.rotateX(-Math.PI / 2)
  return g
}

/**
 * unutraX i unutraZ su smer unutrašnjosti hale u koji je ploča uvučena (−1, 0 ili 1; 0 = centrirana na stub).
 * Gornja ploča na čelu hale (prvi i poslednji binder) ima samo 2 rupe, sa unutrašnje strane; ostale 4, po dve sa svake strane stuba.
 */
function getPloca(mere, stub, unutraX = 0, unutraZ = 0) {
  const { a, b } = mere
  const dx = (unutraX * (a - stub)) / 2
  const dz = (unutraZ * (b - stub)) / 2
  const odIvice = 0.03
  const xs = unutraX ? [(unutraX * a) / 2] : [-(stub + a) / 4, (stub + a) / 4]
  const rupe = xs.flatMap((x) => [-1, 1].map((k) => [x, dz + k * (b / 2 - odIvice)]))
  return napraviPlocu(mere, [dx, dz], rupe)
}

// Rupe donje ploče [x, z] od ose stuba; tu su i navojne šipke anker ploče
function getRupeDonjePloce(stub) {
  const { a, b } = getPloceStuba(stub).donja
  return [-1, 1].flatMap((i) => [-1, 1].map((k) => [(i * (stub + a)) / 4, k * (b / 2 - 0.03)]))
}

/*
 * Anker ploča: iste mere kao donja ploča stuba, utopljena u beton do gornje ivice, sa 4 navojne šipke M18.
 * Šipke idu 30 cm u beton, a gore prolaze kroz donju ploču stuba i matice. `position` je tačka na betonu.
 */
const ANKER = { dubina: 0.3, iznad: 0.045, precnik: 0.018, matica: 0.027, visinaMatice: 0.015 }
function AnkerPloca({ position, size }) {
  const { a, b } = getPloceStuba(size).donja
  const duzina = ANKER.dubina + ANKER.iznad
  return (
    <group position={position}>
      {/* 3 mm iznad betona, da se vidi i pre stuba */}
      <mesh position={[0, 0.003 - PLOCA_DEBLJINA / 2, 0]} receiveShadow>
        <boxGeometry args={[a, PLOCA_DEBLJINA, b]} />
        <SteelMaterial color={VIS_COLORS.anker} />
      </mesh>
      {getRupeDonjePloce(size).map(([x, z]) => (
        <mesh key={`${x}|${z}`} position={[x, ANKER.iznad - duzina / 2, z]}>
          <cylinderGeometry args={[ANKER.precnik / 2, ANKER.precnik / 2, duzina, 10]} />
          <SteelMaterial color={VIS_COLORS.navoj} />
        </mesh>
      ))}
    </group>
  )
}

// Stub sa pločama; `position` je tačka na podu, a `height` cela visina sa obe ploče
function Post({ position, height, size, sizeZ = size, unutraX = 0, unutraZ = 0, matice = false }) {
  const [gornja, donja] = useMemo(() => {
    const ploce = getPloceStuba(size)
    return [
      getPloca(ploce.gornja, size, unutraX, unutraZ),
      getPloca(ploce.donja, size),
    ]
  }, [size, unutraX, unutraZ])
  return (
    <group position={position}>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[size, height - 2 * PLOCA_DEBLJINA, sizeZ]} />
        <SteelMaterial color={VIS_COLORS.post} />
      </mesh>
      <mesh geometry={donja} position={[0, PLOCA_DEBLJINA / 2, 0]} castShadow receiveShadow>
        <SteelMaterial color={VIS_COLORS.anker} />
      </mesh>
      <mesh geometry={gornja} position={[0, height - PLOCA_DEBLJINA / 2, 0]} castShadow receiveShadow>
        <SteelMaterial color={VIS_COLORS.anker} />
      </mesh>
      {matice && getRupeDonjePloce(size).map(([x, z]) => (
        <mesh key={`${x}|${z}`} position={[x, PLOCA_DEBLJINA + ANKER.visinaMatice / 2, z]}>
          <cylinderGeometry args={[ANKER.matica / Math.sqrt(3), ANKER.matica / Math.sqrt(3), ANKER.visinaMatice, 6]} />
          <SteelMaterial color={VIS_COLORS.navoj} />
        </mesh>
      ))}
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

// Zatega od tačke A do tačke B: okrugla šipka, ili kvadratna cev stranice `kvadrat`
function RodFromTo({ from, to, radius = 0.018, kvadrat = 0, color }) {
  const direction = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2])
  const length = direction.length()
  if (length === 0) return null

  const midpoint = new THREE.Vector3((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2)
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())

  return (
    <mesh position={midpoint} quaternion={quaternion} castShadow>
      {kvadrat ? <boxGeometry args={[kvadrat, length, kvadrat]} /> : <cylinderGeometry args={[radius, radius, length, 8]} />}
      <SteelMaterial color={color} />
    </mesh>
  )
}

// prepust: { napred, pozadi } u metrima, koliko gornji pojas prelazi preko kraja bindera (streha)
const getBinderDelovi = (...arg) => getBinderTacke(...arg).map((d) => ({ ...d, geometrija: napraviPrizmu(d.tacke, d.sirina) }))

function getBinderTacke(mere, padKrova, profili, stubPositions, prepust = { napred: 0, pozadi: 0 }, paralelno = null) {
  const { H, Hd, W, a, ugao, smer, donjaIvica } = mere
  const glavni = (tacke) => ({ tacke, sirina: W, boja: VIS_COLORS.binderMain })
  if (mere.paralelna) {
    const { donjeDno, vrhDonjeg, gornjaIvica } = mere
    const traka = (z1, z2, dole, gore) => [[z1, dole(z1)], [z2, dole(z2)], [z2, gore(z2)], [z1, gore(z1)]]
    const [w] = parseProfileM(profili?.[1]?.tip, [40, 40])
    const delovi = [
      glavni(traka(...(paralelno.donji || [-a, a]), donjeDno, vrhDonjeg)),
      glavni(traka(-a - prepust.pozadi, a + prepust.napred, donjaIvica, gornjaIvica)),
      ...(paralelno.vertikale || paralelno.kraj).map((z) => glavni(traka(z - H / 2, z + H / 2, vrhDonjeg, donjaIvica))),
    ]
    // Dijagonale od čvora do čvora po osama pojaseva, odsečene uz njih
    for (const { zd, zg } of getIspunaParalelne(mere, paralelno.width, paralelno.brojRoznjaca, paralelno.kraj, paralelno.oslonci).dijagonale) {
      const [p, q] = [[zd, mere.osaDonja(zd)], [zg, mere.osa(zg)]]
      const [dz, dy] = [q[0] - p[0], q[1] - p[1]]
      const L = Math.hypot(dz, dy)
      const presek = (pomak, ivica) => { // tačka ivice štapa na (kosoj) ivici pojasa
        const [z0, y0] = [p[0] - (dy / L) * pomak, p[1] + (dz / L) * pomak]
        const t = (ivica(z0) - y0) / (dy - dz * Math.tan(ugao))
        return [z0 + t * dz, y0 + t * dy]
      }
      delovi.push({
        tacke: [presek(w / 2, vrhDonjeg), presek(-w / 2, vrhDonjeg), presek(-w / 2, donjaIvica), presek(w / 2, donjaIvica)],
        sirina: w,
        boja: VIS_COLORS.binderCross,
      })
    }
    return delovi
  }
  const delovi = [glavni([[-a, 0], [a, 0], [a, Hd], [-a, Hd]])]

  // Gornji pojas od strehe do vrha
  const pojas = (streha, vrh) => {
    const nz = -Math.sign(vrh - streha) * Math.sin(ugao) * H
    const ny = Math.cos(ugao) * H
    const y1 = donjaIvica(streha)
    const y2 = donjaIvica(vrh)
    delovi.push(glavni([[streha, y1], [vrh, y2], [vrh + nz, y2 + ny], [streha + nz, y1 + ny]]))
  }
  if (padKrova === 1) {
    pojas(-a - prepust.pozadi, a + prepust.napred)
    delovi.push(glavni([[a - H, Hd], [a, Hd], [a, donjaIvica(a)], [a - H, donjaIvica(a - H)]]))
  } else {
    pojas(-a - prepust.pozadi, 0)
    pojas(a + prepust.napred, 0)
    // Stubići na krajevima
    if (mere.visinaKraja > 0) for (const s of [-1, 1]) delovi.push(glavni([[s * (a - H), Hd], [s * a, Hd], [s * a, donjaIvica(a)], [s * (a - H), donjaIvica(a - H)]]))
  }

  const [w] = parseProfileM(profili?.[1]?.tip, [40, 40])
  if (!profili?.[1] || !stubPositions?.length) return delovi
  const ispuna = (tacke) => delovi.push({ tacke, sirina: w, boja: VIS_COLORS.binderCross })

  const { vertikale, dijagonale } = getIspunaBindera(mere, padKrova, stubPositions, w)
  for (const { z, glavna } of vertikale) {
    if (glavna) continue // nacrtana uz pojaseve
    const [l, d] = [z - w / 2, z + w / 2]
    ispuna([[l, Hd], [d, Hd], [d, donjaIvica(d)], ...(l < 0 && d > 0 && padKrova === 2 ? [[0, donjaIvica(0)]] : []), [l, donjaIvica(l)]])
  }

  // Dijagonale: od dna niže vertikale do vrha sledeće više, rez uz pojaseve
  for (const { z1, z2 } of dijagonale) {
    const [dz, dy] = [z2 - z1, donjaIvica(z2) - Hd]
    const L = Math.hypot(dz, dy)
    const nagib = Math.tan(ugao) * smer((z1 + z2) / 2)
    const ivica = (pomak) => {
      const [z0, y0] = [z1 - (dy / L) * pomak, Hd + (dz / L) * pomak]
      const dole = (Hd - y0) / dy
      const gore = (donjaIvica(z2) + nagib * (z0 - z2) - y0) / (dy - nagib * dz)
      return [[z0 + dole * dz, y0 + dole * dy], [z0 + gore * dz, y0 + gore * dy]]
    }
    const [b1, t1] = ivica(w / 2)
    const [b2, t2] = ivica(-w / 2)
    ispuna([b1, b2, t2, t1])
  }
  return delovi
}

/** Binderić strehe u istim merama kao binder: { tacke: [[z, y]], sirina, boja }, y od vrha stuba hale */
function getTackeBinderica({ b, znak }, profilStuba) {
  const T = (tacke) => tacke.map(([t, y]) => [b.z(t), y])
  const glavni = (tacke, sirina = b.W) => ({ tacke: T(tacke), sirina, boja: VIS_COLORS.binderMain })
  const { Hp, w, duzina: D, donjaIvica: gore, vrhDonjeg: dole } = b
  const delovi = [
    glavni([[0, gore(0)], [D, gore(D)], [D, b.gornjaIvica(D)], [0, b.gornjaIvica(0)]]),
    glavni([[0, b.dno(0)], [D, b.dno(D)], [D, dole(D)], [0, dole(0)]]),
    glavni([[0, dole(0)], [Hp, dole(Hp)], [Hp, gore(Hp)], [0, gore(0)]], b.Wp),
  ]
  const ispuna = (tacke) => delovi.push({ tacke: T(tacke), sirina: w, boja: VIS_COLORS.binderCross })
  for (const { t, glavna } of b.vertikale) if (!glavna) ispuna([[t - w / 2, dole(t - w / 2)], [t + w / 2, dole(t + w / 2)], [t + w / 2, gore(t + w / 2)], [t - w / 2, gore(t - w / 2)]])
  for (const { t1, t2 } of b.dijagonale) {
    const [p, q] = [[t1, dole(t1)], [t2, gore(t2)]]
    const [dt, dy] = [q[0] - p[0], q[1] - p[1]]
    const L = Math.hypot(dt, dy)
    const presek = (pomak, ivica) => { // tačka ivice štapa na (kosoj) ivici pojasa
      const [t0, y0] = [p[0] - (dy / L) * pomak, p[1] + (dt / L) * pomak]
      const nagib = (ivica(1) - ivica(0))
      const k = (ivica(t0) - y0) / (dy - nagib * dt)
      return [t0 + k * dt, y0 + k * dy]
    }
    ispuna([presek(w / 2, dole), presek(-w / 2, dole), presek(-w / 2, gore), presek(w / 2, gore)])
  }
  // Ploče kojima se šrafi za stub hale ili za čelo bindera
  const { visina, debljina, sirina, odVrha } = PLOCA_BINDERICA
  const yGore = b.goreNaCelu ? b.osa(0) - (visina - b.H) / 2 : profilStuba.vrh - odVrha
  for (const y of [yGore, b.osaDonja(0) + (visina - b.H) / 2].slice(0, b.brojPloca)) {
    delovi.push({ tacke: T([[-debljina, y - visina / 2], [debljina, y - visina / 2], [debljina, y + visina / 2], [-debljina, y + visina / 2]]), sirina, boja: VIS_COLORS.anker })
  }
  return delovi
}

function Binder({ position, delovi }) {
  return (
    <group position={position}>
      {delovi.map(({ geometrija, boja }, i) => (
        <mesh key={i} geometry={geometrija} castShadow receiveShadow>
          <SteelMaterial color={boja} />
        </mesh>
      ))}
    </group>
  )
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

// Jedan komad rožnjače; između dva komada ostaje trag spoja od 6 mm
function RoofPurlin({ position, length, rotation, profileHeight, profileWidth }) {
  return (
    <mesh position={position} rotation={rotation} castShadow receiveShadow>
      <boxGeometry args={[length - 0.006, profileHeight, profileWidth]} />
      <SteelMaterial color={VIS_COLORS.purlin} />
    </mesh>
  )
}

// Zatege u krst iz getZategeRaspored: na dužim stranama u osi stubova, na kalkanima sa unutrašnje strane (spolja su letve),
// na krovu u ravni gornjeg pojasa bindera. `ose` prevodi mere duž zida u položaj osa stubova.
function Zatege({ raspored, tip, ose, height, padKrova, binder, unutraKalkan }) {
  if (!raspored) return null
  const y0 = SLAB_THICKNESS
  const profil = TIPOVI_ZATEGA[tip]?.tip
  const kvadrat = profil ? parseProfileM(profil, [40, 40])[0] : 0
  const krstovi = [] // [A, B, C, D, odakle dolazi pri montaži]: zatege A–C i B–D

  for (const zid of raspored.zidovi) {
    for (const p of zid.polja.filter((x) => x.izabrano)) {
      const tacka = zid.kalkan
        ? (t, y) => [(zid.id === 'kraj' ? 1 : -1) * unutraKalkan, y0 + y, ose.z(t)]
        : (t, y) => [ose.x(t), y0 + y, zid.id === 'napred' ? ose.zNapred : ose.zPozadi]
      krstovi.push([tacka(p.od, zid.yDole), tacka(p.do, zid.yDole), tacka(p.do, p.yGoreDo), tacka(p.od, p.yGore), zid.kalkan ? [zid.id === 'kraj' ? 1.5 : -1.5, 0, 0] : [0, 0, zid.id === 'napred' ? 1.5 : -1.5]])
    }
  }

  const krajKrova = binder.a - 0.05 // krovne zatege idu preko celog bindera, i kad su stubovi uvučeni
  const naKrovu = (z) => [y0 + height + binder.osa(z), z]
  const ravni = padKrova === 1
    ? [(t) => naKrovu(-krajKrova + t * 2 * krajKrova)]
    : [(t) => naKrovu(-krajKrova * (1 - t)), (t) => naKrovu(krajKrova * (1 - t))]
  const { delovaNagiba } = raspored.krov
  for (const p of raspored.krov.polja.filter((x) => x.izabrano)) {
    const [x1, x2] = [ose.x(p.od), ose.x(p.do)]
    for (const ravan of ravni) {
      for (let j = 0; j < delovaNagiba; j++) {
        const a = ravan(j / delovaNagiba)
        const b = ravan((j + 1) / delovaNagiba)
        krstovi.push([[x1, ...a], [x2, ...a], [x2, ...b], [x1, ...b], [0, 1.5, 0]])
      }
    }
  }

  return (
    <group>
      {krstovi.map(([a, b, c, d, pomak], i) => (
        <Deo key={i} faza="zatega" red={i / Math.max(1, krstovi.length - 1)} pomak={pomak}>
          <RodFromTo from={a} to={c} kvadrat={kvadrat} color={VIS_COLORS.zatega} />
          <RodFromTo from={b} to={d} kvadrat={kvadrat} color={VIS_COLORS.zatega} />
        </Deo>
      ))}
    </group>
  )
}

// Letve po segmentima iz getLetveRaspored (t duž zida, y od ploče), profil na kant.
// Duže strane: spolja preko stubova. Kalkani: između stubova, spoljnom ivicom u ravni sa njima.
function Letve({ raspored, tip, length, ose, poluStub }) {
  if (!raspored) return null
  const [dubina, visina] = parseProfileM(tip, [60, 40])
  return (
    <group>
      {raspored.zidovi.flatMap((zid, zi) =>
        zid.segmenti.map((s, i) => {
          const naPocetku = s.t1 < 1e-6
          const naKraju = s.t2 > zid.duzina - 1e-6
          const y = SLAB_THICKNESS + Math.max(visina / 2, s.y)
          let pozicija
          let dimenzije
          if (zid.kalkan) {
            const z1 = ose.z(s.t1) + (naPocetku ? poluStub.pozadi : poluStub.kalkan)
            const z2 = ose.z(s.t2) - (naKraju ? poluStub.napred : poluStub.kalkan)
            const x = length / 2 - dubina / 2
            pozicija = [zid.id === 'kraj' ? x : -x, y, (z1 + z2) / 2]
            dimenzije = [dubina, visina, z2 - z1]
          } else {
            const x1 = naPocetku ? -length / 2 : ose.x(s.t1)
            const x2 = naKraju ? length / 2 : ose.x(s.t2)
            const [osa, znak] = zid.id === 'napred' ? [ose.zNapred, 1] : [ose.zPozadi, -1]
            pozicija = [(x1 + x2) / 2, y, osa + znak * (poluStub[zid.id] + dubina / 2)]
            dimenzije = [x2 - x1, visina, dubina]
          }
          return (
            <Deo
              key={`${zid.id}-${i}`}
              faza="letva"
              red={(zi + i / zid.segmenti.length) / raspored.zidovi.length}
              pomak={zid.kalkan ? [Math.sign(pozicija[0]) * 1.5, 0, 0] : [0, 0, Math.sign(pozicija[2]) * 1.5]}
            >
              <mesh position={pozicija} castShadow receiveShadow>
                <boxGeometry args={dimenzije} />
                <SteelMaterial color={VIS_COLORS.letva} />
              </mesh>
            </Deo>
          )
        })
      )}
    </group>
  )
}

/*
 * Obloga: samo prikaz, ne ulazi u cenu.
 * Profil je niz tačaka [pomak, dubina] jednog rebra koji se ponavlja na `korak` metara; `spojevi` je širina table panela.
 */
const OBLOGA_PRIKAZ = {
  panel: {
    label: 'Panel',
    zid: { debljina: 0.05, korak: 1, oblik: [], spojevi: 1 },
    krov: { debljina: 0.05, korak: 1 / 3, oblik: [[-0.045, 0], [-0.02, 0.035], [0.02, 0.035], [0.045, 0]] },
  },
  lim: {
    label: 'Lim',
    zid: { debljina: 0.003, korak: 0.25, oblik: [[-0.06, 0], [-0.035, 0.02], [0.035, 0.02], [0.06, 0]] },
    krov: { debljina: 0.003, korak: 0.25, oblik: [[-0.06, 0], [-0.03, 0.035], [0.03, 0.035], [0.06, 0]] },
  },
}

/**
 * Tabla obloge sa rebrima. t ide popreko na rebra, v duž njih (dno(t) → vrh(t)), d je dubina od konstrukcije ka spolja;
 * uTacku(t, v, d) to prevodi u [x, y, z] scene. `prelomi` su dodatna mesta na kojima ivica menja pravac (sleme).
 */
function napraviOblogu({ t1, t2, dno, vrh, profil, uTacku, prelomi = [] }) {
  const { debljina, korak, oblik } = profil
  const tacke = [[t1, null], [t2, null], ...prelomi.map((t) => [t, null])]
  for (let k = Math.floor(t1 / korak); k <= Math.ceil(t2 / korak); k++) {
    for (const [pomak, dubina] of oblik) tacke.push([k * korak + pomak, dubina])
  }
  const rebro = (t) => {
    const u = t - Math.round(t / korak) * korak
    for (let i = 0; i < oblik.length - 1; i++) {
      const [[a, da], [b, db]] = [oblik[i], oblik[i + 1]]
      if (u >= a && u <= b) return da + ((u - a) / (b - a)) * (db - da)
    }
    return 0
  }
  const niz = tacke
    .filter(([t]) => t >= t1 - 1e-9 && t <= t2 + 1e-9)
    .sort((a, b) => a[0] - b[0])
    .filter(([t], i, sve) => i === 0 || t - sve[i - 1][0] > 1e-6)
    .map(([t, d]) => ({ t, d: debljina + (d ?? rebro(t)), dole: dno(t), gore: Math.max(dno(t), vrh(t)) }))

  const pozicije = []
  const cetvorougao = (a, b, c, d) => pozicije.push(...a, ...b, ...c, ...a, ...c, ...d)
  for (let i = 0; i < niz.length - 1; i++) {
    const [p, q] = [niz[i], niz[i + 1]]
    const P = (x, v, d) => uTacku(x.t, v, d)
    cetvorougao(P(p, p.dole, p.d), P(q, q.dole, q.d), P(q, q.gore, q.d), P(p, p.gore, p.d)) // spolja
    cetvorougao(P(p, p.dole, 0), P(q, q.dole, 0), P(q, q.gore, 0), P(p, p.gore, 0)) // iznutra
    cetvorougao(P(p, p.gore, 0), P(q, q.gore, 0), P(q, q.gore, q.d), P(p, p.gore, p.d))
    cetvorougao(P(p, p.dole, 0), P(q, q.dole, 0), P(q, q.dole, q.d), P(p, p.dole, p.d))
  }
  for (const x of [niz[0], niz[niz.length - 1]]) {
    cetvorougao(uTacku(x.t, x.dole, 0), uTacku(x.t, x.dole, x.d), uTacku(x.t, x.gore, x.d), uTacku(x.t, x.gore, 0))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pozicije, 3))
  g.computeVertexNormals()
  return g
}

/**
 * Pokrivena hala: krov uvek ceo, a zidovi prema poljima izabranim kod letvi (bez letvi su otvoreni).
 * poTablama: za animaciju montaže zidovi i krov se dele na table od 1 m (svaki deo nosi fazu, red i pomak za <Deo>).
 * Otvoreno polje ostaje otvoreno do vrha stuba; iznad njega je obloga ako je na tom zidu bar jedno polje zatvoreno.
 */
function getOblogaDelovi({ vrsta, letve, letvaTip, ose, poluStub, length, height, padKrova, binder, purlinH, prepustNapred, prepustPozadi, poTablama = false, visineZida = {} }) {
  const { zid: profilZida, krov: profilKrova } = OBLOGA_PRIKAZ[vrsta]
  const y0 = SLAB_THICKNESS
  const [dubinaLetve] = parseProfileM(letvaTip, [60, 40])
  const cos = Math.cos(binder.ugao)
  const sin = Math.sin(binder.ugao)
  const krovDole = (z) => height + binder.gornjaIvica(z) + purlinH / cos // donja strana krova, od poda
  const delovi = []
  const dodaj = (boja, geometrija, faza = 'krov', red = 1, pomak = [0, 2.5, 0]) => delovi.push({ boja, geometrija, faza, red, pomak })

  const zidovi = Object.fromEntries((letve?.zidovi || []).map((z) => [z.id, z]))
  const zatvoren = (id) => (zidovi[id]?.brojIzabranih || 0) > 0
  // Unutrašnja strana obloge na dužim stranama
  const lice = {
    napred: ose.zNapred + poluStub.napred + (zatvoren('napred') ? dubinaLetve : 0),
    pozadi: ose.zPozadi - poluStub.pozadi - (zatvoren('pozadi') ? dubinaLetve : 0),
  }
  const cela = length / 2 + profilZida.debljina

  // Vrh otvora u zidu: do pojasa bindera, koji je uz paralelnu rešetku kos
  const vrhOtvora = (zid) => (!binder.paralelna ? () => height
    : zid.kalkan ? (z) => height + binder.donjeDno(z) : () => visineZida[zid.id])
  const zatvoreni = Object.values(zidovi).filter((z) => zatvoren(z.id))
  zatvoreni.forEach((zid, zi) => {
    const znak = zid.id === 'napred' || zid.id === 'kraj' ? 1 : -1
    const granica = (t) => {
      const naPocetku = t < 1e-6
      const naKraju = t > zid.duzina - 1e-6
      if (zid.kalkan) return naPocetku ? lice.pozadi : naKraju ? lice.napred : ose.z(t)
      return naPocetku ? -cela : naKraju ? cela : ose.x(t)
    }
    const vrh = zid.kalkan ? (z) => krovDole(z) : () => krovDole(lice[zid.id])
    const uTacku = zid.kalkan
      ? (z, y, d) => [znak * (length / 2 + d), y0 + y, z]
      : (x, y, d) => [x, y0 + y, lice[zid.id] + znak * d]
    // Spojevi panela: table se ređaju od ugla celom dužinom zida, bez obzira na stubove
    const [pocetak, kraj] = [granica(0), granica(zid.duzina)]
    const tabla = profilZida.spojevi || 1
    const zatvorenoU = (t) => zid.polja.find((p) => t <= granica(p.do) + 1e-6)?.izabrano
    // Mali višak (debljina letvi i panela na uglovima) deli se na oba kraja, da uz ugao ne ostane uska traka
    const visak = (kraj - pocetak) % tabla
    const pomak = visak < 0.3 ? visak / 2 : 0
    const spojevi = []
    for (let t = pocetak + pomak + tabla; t < kraj - pomak - 0.13; t += tabla) spojevi.push(t)
    const red = (t) => (zi + ((t - pocetak) / (kraj - pocetak)) * 0.95) / zatvoreni.length
    const spolja = zid.kalkan ? [znak * 2, 0, 0] : [0, 0, znak * 2]
    for (const p of zid.polja) {
      const [od, doKraja] = [granica(p.od), granica(p.do)]
      const ivice = [od, ...(poTablama ? spojevi.filter((t) => t > od + 0.01 && t < doKraja - 0.01) : []), doKraja]
      ivice.slice(1).forEach((t2, k) => {
        const t1 = ivice[k]
        dodaj(VIS_COLORS.oblogaZid, napraviOblogu({
          t1, t2, vrh, uTacku, profil: profilZida,
          dno: p.izabrano ? () => 0 : vrhOtvora(zid),
          prelomi: zid.kalkan && padKrova === 2 && t1 < 0 && t2 > 0 ? [0] : [],
        }), 'zid', red(t1), spolja)
      })
    }
    if (!profilZida.spojevi) return
    for (const t of spojevi) {
      const doPoda = zatvorenoU(t - 0.02) && zatvorenoU(t + 0.02)
      dodaj(VIS_COLORS.spojPanela, napraviOblogu({
        t1: t - 0.02, t2: t + 0.02, vrh, uTacku, dno: doPoda ? () => 0 : vrhOtvora(zid),
        profil: { debljina: profilZida.debljina + 0.004, korak: 1000, oblik: [] },
      }), 'zid', red(t), spolja)
    }
  })

  // Krov prelazi zidove i pojaseve za 5 cm
  const krajNapred = Math.max(binder.a + prepustNapred, zatvoren('napred') ? lice.napred + profilZida.debljina : 0) + 0.05
  const krajPozadi = -Math.max(binder.a + prepustPozadi, zatvoren('pozadi') ? -lice.pozadi + profilZida.debljina : 0) - 0.05
  const krajX = length / 2 + profilZida.debljina + 0.03
  const ravni = padKrova === 1 ? [[krajPozadi, krajNapred, 1]] : [[krajPozadi, 0, 1], [0, krajNapred, -1]]
  const visinaTalasa = profilKrova.debljina + 0.035
  ravni.forEach(([z1, z2, smer], ri) => {
    const uTacku = (x, z, d) => [x, y0 + krovDole(z) + d * cos, z - smer * sin * d]
    const table = poTablama ? Math.max(1, Math.round(2 * krajX)) : 1
    for (let k = 0; k < table; k++) {
      const [t1, t2] = [k, k + 1].map((j) => -krajX + (j * 2 * krajX) / table)
      dodaj(VIS_COLORS.oblogaKrov, napraviOblogu({ t1, t2, dno: () => z1, vrh: () => z2, profil: profilKrova, uTacku }), 'krov', (ri + (0.9 * k) / table) / ravni.length)
    }
    // Bočne opšivke po kosini
    for (const kraj of [-1, 1]) {
      const [xa, xb] = kraj < 0 ? [-krajX - 0.01, -krajX + 0.1] : [krajX - 0.1, krajX + 0.01]
      dodaj(VIS_COLORS.oblogaKrov, napraviOblogu({
        t1: xa, t2: xb, dno: () => z1, vrh: () => z2, profil: { debljina: visinaTalasa + 0.1, korak: 10, oblik: [] },
        uTacku: (x, z, d) => uTacku(x, z, d - 0.09),
      }))
    }
  })
  if (padKrova === 2) {
    // Slemenjak
    for (const smer of [1, -1]) {
      dodaj(VIS_COLORS.oblogaKrov, napraviOblogu({
        t1: -krajX - 0.01, t2: krajX + 0.01, dno: () => (smer > 0 ? -0.2 : 0), vrh: () => (smer > 0 ? 0.015 : 0.2),
        profil: { debljina: 0.004, korak: 1000, oblik: [] },
        uTacku: (x, z, d) => [x, y0 + height + binder.gornjaIvica(0) - (Math.abs(z) * sin) / cos + purlinH / cos + (visinaTalasa + d) * cos, z - smer * sin * (visinaTalasa + d)],
      }))
    }
  }

  // Ugaone opšivke tamo gde se sastaju dva zatvorena zida
  const sirina = 0.12
  for (const [kalkan, znakX] of [['pocetak', -1], ['kraj', 1]]) {
    for (const [bocni, znakZ] of [['pozadi', -1], ['napred', 1]]) {
      const kPolja = zidovi[kalkan]?.polja
      const bPolja = zidovi[bocni]?.polja
      if (!kPolja || !bPolja) continue
      const kZatvoreno = kPolja[znakZ < 0 ? 0 : kPolja.length - 1].izabrano
      const bZatvoreno = bPolja[znakX < 0 ? 0 : bPolja.length - 1].izabrano
      if (!kZatvoreno || !bZatvoreno) continue
      const rebro = Math.max(0, ...profilZida.oblik.map(([, d]) => d))
      const spolja = profilZida.debljina + rebro + 0.004
      const visina = krovDole(lice[bocni])
      const g = new THREE.BoxGeometry(sirina, visina, sirina)
      g.translate(
        znakX * (length / 2 + spolja - sirina / 2),
        y0 + visina / 2,
        lice[bocni] + znakZ * (spolja - sirina / 2)
      )
      dodaj(VIS_COLORS.oblogaKrov, g, 'zid', 1, [znakX, 0, znakZ])
    }
  }
  return delovi
}

function Obloga(props) {
  const { vrsta, letve, letvaTip, ose, poluStub, length, height, padKrova, binder, purlinH, prepustNapred, prepustPozadi, poTablama } = props
  const kljuc = JSON.stringify([
    vrsta, letvaTip, poluStub, length, height, padKrova, binder.a, binder.H, binder.paralelna, binder.donjaIvica(0), purlinH, prepustNapred, prepustPozadi, ose.zNapred, ose.zPozadi, poTablama, props.visineZida,
    letve?.zidovi.map((z) => z.polja.map((p) => [p.kljuc, p.izabrano])),
  ])
  const delovi = useMemo(() => getOblogaDelovi(props), [kljuc]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      {delovi.map(({ boja, geometrija, faza, red, pomak }, i) => (
        <Deo key={i} faza={faza} red={red} pomak={pomak}>
          <mesh geometry={geometrija} castShadow receiveShadow>
            <meshStandardMaterial color={boja} emissive={boja} emissiveIntensity={0.12} metalness={0} roughness={0.8} side={THREE.DoubleSide} />
          </mesh>
        </Deo>
      ))}
    </group>
  )
}

// Betonska ploča, donja ivica na y=0; providna kad se u njoj vide anker ploče
function Beton({ length, width, providan = false }) {
  return (
    <mesh position={[0, SLAB_THICKNESS / 2, 0]} receiveShadow>
      <boxGeometry args={[length + 2 * SLAB_EDGE_INSET, SLAB_THICKNESS, width + 2 * SLAB_EDGE_INSET]} />
      <meshStandardMaterial key={String(providan)} color={VIS_COLORS.slab} roughness={0.95} metalness={0} transparent={providan} opacity={providan ? 0.62 : 1} />
    </mesh>
  )
}

// Natpis FEROX KONSTRUKCIJE iz logoa (bez rešetke iznad), kao ispisan bojom po podu; čita se sa prednje strane
const NATPIS = { odReda: 272, odnos: 797 / 272 } // redovi slike logo-providan.png (797 × 544)
let natpisTekstura = null
function useNatpisTekstura() {
  const [tekstura, setTekstura] = useState(natpisTekstura)
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    let otkazano = false
    if (!natpisTekstura) {
      ucitajLogo().then((logo) => {
        if (!logo) return
        if (!natpisTekstura) {
          const platno = document.createElement('canvas')
          platno.width = 2048
          platno.height = Math.round(2048 / NATPIS.odnos)
          platno.getContext('2d').drawImage(logo, 0, NATPIS.odReda, 797, 272, 0, 0, platno.width, platno.height)
          natpisTekstura = new THREE.CanvasTexture(platno)
          natpisTekstura.colorSpace = THREE.SRGBColorSpace
          natpisTekstura.anisotropy = gl.capabilities.getMaxAnisotropy()
        }
        if (!otkazano) setTekstura(natpisTekstura)
      })
    }
    return () => { otkazano = true }
  }, [gl])
  return tekstura
}

function NatpisNaPodu({ position, sirina }) {
  const tekstura = useNatpisTekstura()
  if (!tekstura) return null
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} receiveShadow renderOrder={2}>
      <planeGeometry args={[sirina, sirina / NATPIS.odnos]} />
      <meshStandardMaterial map={tekstura} transparent opacity={0.55} roughness={1} metalness={0} depthWrite={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </mesh>
  )
}

// Ulaz za getBinderDelovi/getBinderTacke; saNapred i saPozadi: da li na toj strani stoji stub
function argBindera({ width, padKrova, binderProfili, brojRoznjacaPoBinderu, streha, binder, saStrane, napred, pozadi, saNapred, saPozadi }) {
  const oslonci = [napred, pozadi].filter((st) => uvlacenjeStubova(streha, st.id) > 0).map((st) => st.z)
  const vertikale = getBinderStubPositions(width, brojRoznjacaPoBinderu, padKrova).filter((z) => oslonci.every((o) => Math.abs(o - z) > 0.2))
  let paralelno = null
  if (binder.paralelna) {
    const kraj = [uvlacenjeStubova(streha, 'pozadi') ? -(binder.a - 0.05) : pozadi.z, uvlacenjeStubova(streha, 'napred') ? binder.a - 0.05 : napred.z]
    paralelno = { width, brojRoznjaca: brojRoznjacaPoBinderu, oslonci, kraj }
    if (saStrane) {
      const uzNosac = 0.05 + binder.H // pola nosača + pola vertikale
      const [p, n] = [saPozadi ? pozadi.z + pozadi.profil / 2 : pozadi.z + uzNosac, saNapred ? napred.z - napred.profil / 2 : napred.z - uzNosac]
      paralelno.donji = [saPozadi ? p : p - binder.H / 2, saNapred ? n : n + binder.H / 2]
      paralelno.vertikale = [...(saPozadi ? [] : [p]), ...(saNapred ? [] : [n])]
    }
  }
  return [binder, padKrova, binderProfili, [...vertikale, ...oslonci], { napred: prepustPojasa(streha, 'napred'), pozadi: prepustPojasa(streha, 'pozadi') }, paralelno]
}

/** Glavni stubovi na dve duže strane. Dimenzije hale su spoljne, pa su ose stubova uvučene za pola profila. */
function getStrane({ width, height, streha, binder, saStrane, imaResetke, resetkeStrane, stubTip, stubTipResetke, stubTipVisi }) {
  const mera = (tip) => parseProfileM(tip || stubTip, [100, 100])[0]
  return [
    { id: 'napred', znak: 1, resetke: imaResetke },
    { id: 'pozadi', znak: -1, resetke: imaResetke && resetkeStrane >= 2 },
  ].map((st) => {
    const profil = mera(st.resetke ? stubTipResetke : binder.paralelna && st.id === 'napred' ? stubTipVisi : stubTip)
    const z = st.znak * (width / 2 - uvlacenjeStubova(streha, st.id) - profil / 2)
    // Rešetka zakačena sa strane: stub ide do gornjeg pojasa
    return { ...st, profil, z, visina: height + (saStrane ? binder.donjaIvica(z - profil / 2) : binder.donjeDno(z - profil / 2)) }
  })
}

/** Podaci za ravan crtež jednog rama (vidi Crtez2D), iz istih mera kao 3D model */
function getCrtez({
  width, height, padKrova, brojRoznjacaPoBinderu, binderProfili, stubTip, roznjacaTip, resetkeStrane, resetkeOse, stubTipResetke, streha, binderVisinaCm, binderKrajCm = 0, binderSaStrane, stubTipVisi,
}) {
  const binder = getBinderMere(width, padKrova, binderProfili, binderVisinaCm ? binderVisinaCm / 100 : null, uvlacenjeStubova(streha, 'pozadi'), binderKrajCm / 100)
  const saStrane = binder.paralelna && binderSaStrane
  const imaResetke = resetkeStrane > 0 && resetkeOse?.length > 1
  const strane = getStrane({ width, height, streha, binder, saStrane, imaResetke, resetkeStrane, stubTip, stubTipResetke, stubTipVisi })
  const [napred, pozadi] = strane
  const delovi = getBinderTacke(...argBindera({ width, padKrova, binderProfili, brojRoznjacaPoBinderu, streha, binder, saStrane, napred, pozadi, saNapred: true, saPozadi: true }))
  const [purlinH, purlinW] = parseProfileM(roznjacaTip, [60, 40])
  const binderici = getBinderici({ mere: binder, streha, purlinW, saStrane })
  for (const d of binderici) delovi.push(...getTackeBinderica(d, { vrh: (d.znak > 0 ? napred : pozadi).visina - height }))
  const [profilStrehe] = parseProfileM(streha?.stub?.tip, [100, 100])
  const roznjace = getMestaRoznjaca({
    mere: binder, width, broj: brojRoznjacaPoBinderu, padKrova, purlinW, prepustNapred: prepustKrova(streha, 'napred'), prepustPozadi: prepustKrova(streha, 'pozadi'), brojNaPrepustu: getBrojRoznjacaPrepusta,
  }).map(({ z, smer }) => {
    const n = smer * binder.ugao
    const [c, s] = [Math.cos(n), Math.sin(n)]
    return [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([i, j]) => [z + (i * purlinW * c) / 2 - j * purlinH * s, binder.gornjaIvica(z) + (i * purlinW * s) / 2 + j * purlinH * c])
  })
  const naziv = (p) => `${p.tip.replace('x', '×')}×${parseFloat(p.debljina).toFixed(1).replace('.', ',')}`
  const visaSvetla = height + binder.donjeDno(napred.z - napred.profil / 2)
  const vrhBindera = padKrova === 2 ? 0 : binder.a
  return {
    height, roznjace,
    delovi: delovi.map((d) => ({ tacke: d.tacke, boja: d.boja, debljina: d.boja === VIS_COLORS.binderMain ? binder.H : d.sirina })),
    stubovi: [
      ...strane.map(({ z, profil, visina }) => ({ z, profil, visina })),
      ...(streha?.stub ? binderici.map(({ b, tKraj, visinaStuba }) => ({ z: b.z(tKraj), profil: profilStrehe, visina: height + visinaStuba })) : []),
    ],
    boje: { stub: VIS_COLORS.post, roznjaca: VIS_COLORS.purlin },
    kote: {
      sirina: [-width / 2, width / 2],
      svetla: height + 0.55 * binder.donjeDno(0), // koliko ima mesta za spisak profila
      visine: [
        { visina: height, naPozitivnoj: false, ...(binderici.some((d) => d.znak < 0) ? { z: pozadi.z } : {}) },
        ...(binder.paralelna ? [{ visina: visaSvetla, naPozitivnoj: true, ...(binderici.some((d) => d.znak > 0) ? { z: napred.z } : {}) }] : []),
        ...binderici.filter(({ b }) => b.duzina >= 2).map(({ znak, visinaIspod }) => ({ visina: height + visinaIspod, naPozitivnoj: znak > 0 })),
      ],
      strehe: binderici.map(({ b }) => [b.z(0), b.z(b.duzina)]),
      binder: binder.paralelna
        ? { z: 0, od: binder.donjeDno(0), do: binder.gornjaIvica(0) + purlinH, tekst: `rešetka ${binderVisinaCm} cm` }
        : { z: padKrova === 2 ? 0 : vrhBindera - width * 0.12, od: 0, do: binder.gornjaIvica(padKrova === 2 ? 0 : vrhBindera - width * 0.12) + purlinH, tekst: `binder ${Math.round(binder.vrh * 100)} cm` },
      kraj: binder.visinaKraja > 0 ? { z: binder.a, od: 0, do: binder.gornjaIvica(binder.a), tekst: `${getVisinaNaKraju(binder)} cm` } : null,
    },
    legenda: [
      { tekst: `Stub ${stubTip.replace('x', '×')}${binder.paralelna && stubTipVisi && stubTipVisi !== stubTip ? `, viši ${stubTipVisi.replace('x', '×')}` : ''}`, boja: VIS_COLORS.post },
      ...(getDonjiPojas(binderProfili) === binderProfili[0]
        ? [binderProfili[0] && { tekst: `Pojasevi ${naziv(binderProfili[0])}`, boja: VIS_COLORS.binderMain }]
        : [{ tekst: `Gornji pojas ${naziv(binderProfili[0])}`, boja: VIS_COLORS.binderMain }, { tekst: `Donji pojas ${naziv(getDonjiPojas(binderProfili))}`, boja: VIS_COLORS.binderMain }]),
      binderProfili[1] && { tekst: `Ispuna ${naziv(binderProfili[1])}`, boja: VIS_COLORS.binderCross },
      binderici.length > 0 && { tekst: `Binderić ${naziv(streha.profili[0])}`, boja: VIS_COLORS.binderMain },
      streha?.stub && { tekst: `Stub strehe ${naziv(streha.stub)}`, boja: VIS_COLORS.post },
      { tekst: `Rožnjače ${roznjacaTip.replace('x', '×')}×2,8, ${roznjace.length} kom`, boja: VIS_COLORS.purlin },
    ].filter(Boolean),
  }
}

function ShedStructure({
  length, width, height, padKrova, brojBindera, brojRoznjacaPoBinderu, binderProfili, stubTip, roznjacaTip,
  resetkeStrane = 0, resetkeOse = null, resetkaProfili = null, resetkaVisinaCm = 50, stubTipResetke = null,
  zatege = null, zategaTip = 'fi16', kalkanskihPocetak = 0, kalkanskihKraj = 0, stubTipKalkan = null, letve = null, letvaTip = null, streha = null, oblogaPrikaz = null,
  ankerPloce = false, montaza = null, binderVisinaCm = null, binderKrajCm = 0, binderSaStrane = false, stubTipVisi = null,
}) {
  const slabTopY = SLAB_THICKNESS

  const [stubSize] = parseProfileM(stubTip, [100, 100])
  const [stubSizeR] = parseProfileM(stubTipResetke || stubTip, [100, 100])
  const [stubSizeV] = parseProfileM(stubTipVisi || stubTip, [100, 100])
  const binder = getBinderMere(width, padKrova, binderProfili, binderVisinaCm ? binderVisinaCm / 100 : null, uvlacenjeStubova(streha, 'pozadi'), binderKrajCm / 100)
  const saStrane = binder.paralelna && binderSaStrane
  const [stubSizeK, stubSizeKZ] = parseProfileM(stubTipKalkan || stubTip, [100, 100])
  const [purlinH, purlinW] = parseProfileM(roznjacaTip, [60, 40])

  // Rešetke: strana +z (bliža kameri) za jednu stranu, obe strane za dve
  const imaResetke = resetkeStrane > 0 && Array.isArray(resetkeOse) && resetkeOse.length > 1
  const strane = getStrane({ width, height, streha, binder, saStrane, imaResetke, resetkeStrane, stubTip, stubTipResetke, stubTipVisi })
  const [napred, pozadi] = strane
  const sirinaZidova = getSirinaIzmedjuZidova(width, streha)
  const xOsa1 = -(length - stubSize) / 2
  const ose = {
    x: (t) => xOsa1 + (t / length) * (length - stubSize),
    z: (t) => pozadi.z + (t / sirinaZidova) * (napred.z - pozadi.z),
    zNapred: napred.z,
    zPozadi: pozadi.z,
  }

  const poluStub = { napred: napred.profil / 2, pozadi: pozadi.profil / 2, kalkan: stubSizeKZ / 2 }

  const count = Math.max(0, brojBindera)
  const axisX = Array.from({ length: count }, (_, i) => (count > 1 ? ose.x((i * length) / (count - 1)) : 0))

  const profiliKljuc = (binderProfili || []).map((p) => p.tip).join('|')
  const prepustNapred = prepustKrova(streha, 'napred')
  const prepustPozadi = prepustKrova(streha, 'pozadi')
  const binderici = useMemo(
    () => getBinderici({ mere: binder, streha, purlinW, saStrane }).map((d) => ({
      ...d, delovi: getTackeBinderica(d, { vrh: (d.znak > 0 ? napred : pozadi).visina - height }).map((q) => ({ ...q, geometrija: napraviPrizmu(q.tacke, q.sirina) })),
    })),
    [JSON.stringify(streha), width, height, padKrova, (binderProfili || []).map((p) => p.tip).join('|'), binderVisinaCm, binderKrajCm, saStrane, stubTip, stubTipVisi, roznjacaTip] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const [stubStrehe] = parseProfileM(streha?.stub?.tip, [100, 100])
  // Uvučen stub drži binder unutar raspona, pa iznad njega mora da stoji vertikala
  const osloniciBindera = [napred, pozadi].filter((st) => uvlacenjeStubova(streha, st.id) > 0).map((st) => st.z)
  const osloniciKljuc = osloniciBindera.join('|')
  // Dve vrste bindera uz rešetku zakačenu sa strane: na osi sa stubom donji pojas staje na licu stuba, a gde ga nema
  // (binder leži na rešetkastom nosaču) završava krajnjom vertikalom tik uz nosač.
  const napraviBinder = (saNapred, saPozadi) => getBinderDelovi(...argBindera({
    width, padKrova, binderProfili, brojRoznjacaPoBinderu, streha, binder, saStrane, napred, pozadi, saNapred, saPozadi,
  }))
  const [binderDelovi, binderNaNosacu] = useMemo(
    () => [napraviBinder(true, true), saStrane && imaResetke ? napraviBinder(false, resetkeStrane < 2) : null],
    [streha?.tip, binderVisinaCm, binderKrajCm, saStrane, imaResetke, resetkeStrane, stubSize, stubSizeV, stubSizeR, width, padKrova, profiliKljuc, brojRoznjacaPoBinderu, osloniciKljuc, prepustNapred, prepustPozadi] // eslint-disable-line react-hooks/exhaustive-deps
  )

  // Rožnjače leže celom širinom na gornjem pojasu i nagnute su kao krov; krajnje ne prelaze ivicu bindera
  const naKrovu = (z, smer) => {
    const nagib = smer * binder.ugao
    return {
      position: [
        0,
        slabTopY + height + binder.gornjaIvica(z) + (purlinH / 2) * Math.cos(nagib),
        z - (purlinH / 2) * Math.sin(nagib),
      ],
      rotation: [-nagib, 0, 0],
    }
  }
  const roofPurlins = getMestaRoznjaca({
    mere: binder, width, broj: brojRoznjacaPoBinderu, padKrova, purlinW, prepustNapred, prepustPozadi, brojNaPrepustu: getBrojRoznjacaPrepusta,
  }).sort((p, q) => p.z - q.z).map(({ z, smer }) => naKrovu(z, smer))
  const komadi = getKomadiRoznjace(length)

  // Svi stubovi, i kalkanski (ispod donjeg pojasa bindera, spolja poravnati sa ugaonim)
  const stubovi = [
    ...axisX.flatMap((x, i) => strane.filter((st) => !st.resetke || resetkeOse.includes(i)).map((st) => ({
      kljuc: `${st.id}-${i}`, position: [x, slabTopY, st.z], size: st.profil, visina: st.visina,
      unutraX: i === 0 ? 1 : i === count - 1 ? -1 : 0, unutraZ: -st.znak,
    }))),
    ...[[-1, kalkanskihPocetak], [1, kalkanskihKraj]].flatMap(([znak, broj]) => Array.from({ length: broj }, (_, k) => {
      const z = ose.z(((k + 1) * sirinaZidova) / (broj + 1))
      return {
        kljuc: `kalkan-${znak}-${k}`, position: [znak * (length / 2 - stubSizeK / 2), slabTopY, z],
        size: stubSizeK, sizeZ: stubSizeKZ, unutraX: -znak, unutraZ: 0, visina: height + binder.donjeDno(z - stubSizeKZ / 2),
      }
    })),
  ].sort((p, q) => p.position[0] - q.position[0] || p.position[2] - q.position[2])
  const redStuba = (i) => i / Math.max(1, stubovi.length - 1)

  return (
    <MontazaKontekst.Provider value={montaza}>
      <Beton length={length} width={width} providan={ankerPloce} />
      <NatpisNaPodu position={[0, slabTopY + 0.004, 0]} sirina={Math.min(length * 0.78, width * 0.62 * NATPIS.odnos)} />

      {ankerPloce && stubovi.map((st, i) => (
        <Deo key={`anker-${st.kljuc}`} faza="anker" red={redStuba(i)} pomak={[0, 1.5, 0]}>
          <AnkerPloca position={st.position} size={st.size} />
        </Deo>
      ))}
      {stubovi.map((st, i) => (
        <Deo key={`stub-${st.kljuc}`} faza="stub" red={redStuba(i)} pomak={[0, 2.5, 0]}>
          <Post position={st.position} height={st.visina} size={st.size} sizeZ={st.sizeZ} unutraX={st.unutraX} unutraZ={st.unutraZ} matice={ankerPloce} />
        </Deo>
      ))}

      {axisX.map((x, i) => (
        <Deo key={`osa-${x}`} faza="binder" red={i / Math.max(1, count - 1)} pomak={[0, 3, 0]}>
          {/* Prvi i poslednji binder su u ravni sa spoljnom stranom stubova */}
          <Binder
            position={[x + (i === 0 ? -1 : i === count - 1 ? 1 : 0) * (stubSize - binder.W) / 2, slabTopY + height, 0]}
            delovi={binderNaNosacu && !resetkeOse.includes(i) ? binderNaNosacu : binderDelovi}
          />
        </Deo>
      ))}

      {binderici.flatMap(({ id, b, znak, delovi, tKraj, visinaStuba }, j) => axisX.map((x, i) => {
        const xb = x + (i === 0 ? -1 : i === count - 1 ? 1 : 0) * (stubSize - binder.W) / 2
        return (
          <Deo key={`streha-${id}-${i}`} faza="streha" red={(j * count + i) / Math.max(1, binderici.length * count - 1)} pomak={[0, 0, znak * 3]}>
            <Binder position={[xb, slabTopY + height, 0]} delovi={delovi} />
            {streha.stub && (
              <>
                <Post position={[x, slabTopY, b.z(tKraj)]} height={height + visinaStuba} size={stubStrehe} unutraX={i === 0 ? 1 : i === count - 1 ? -1 : 0} />
                <mesh position={[x, slabTopY / 2, b.z(tKraj)]} receiveShadow>
                  <boxGeometry args={[0.5, slabTopY, 0.5]} />
                  <meshStandardMaterial color={VIS_COLORS.slab} roughness={0.95} metalness={0} />
                </mesh>
              </>
            )}
          </Deo>
        )
      }))}

      {strane.filter((st) => st.resetke).map((st) =>
        getResetkeDelovi(resetkeOse).map(({ a, b }, j, sve) => (
          <Deo key={`resetka-${st.id}-${a}`} faza="resetka" red={j / sve.length} pomak={[0, 2.5, 0]}>
          <Resetka
            xFrom={axisX[a]}
            xTo={axisX[b]}
            z={st.z}
            yTop={slabTopY + st.visina}
            profili={resetkaProfili}
            visinaCm={resetkaVisinaCm}
          />
          </Deo>
        ))
      )}

      <Letve
        raspored={letve}
        tip={letvaTip}
        length={length}
        ose={ose}
        poluStub={poluStub}
      />

      {oblogaPrikaz && (
        <Obloga
          vrsta={oblogaPrikaz}
          letve={letve}
          letvaTip={letvaTip}
          ose={ose}
          poluStub={poluStub}
          length={length}
          height={height}
          padKrova={padKrova}
          binder={binder}
          purlinH={purlinH}
          prepustNapred={prepustNapred}
          prepustPozadi={prepustPozadi}
          poTablama={Boolean(montaza)}
          visineZida={{ napred: napred.visina, pozadi: pozadi.visina }}
        />
      )}

      <Zatege
        raspored={zatege}
        tip={zategaTip}
        ose={ose}
        height={height}
        padKrova={padKrova}
        binder={binder}
        unutraKalkan={length / 2 - Math.max(stubSize, stubSizeK) - 0.02}
      />

      {komadi.flatMap((komad, k) => roofPurlins.map((purlin, idx) => (
        <Deo
          key={`purlin-${k}-${idx}`}
          faza="roznjaca"
          red={(k * roofPurlins.length + idx) / Math.max(1, komadi.length * roofPurlins.length - 1)}
          pomak={[0, 2, 0]}
        >
          <RoofPurlin
            position={[(komad.od + komad.do - length) / 2, purlin.position[1], purlin.position[2]]}
            rotation={purlin.rotation}
            length={komad.do - komad.od}
            profileHeight={purlinH}
            profileWidth={purlinW}
          />
        </Deo>
      )))}
    </MontazaKontekst.Provider>
  )
}

const getDimensionGap = (length, width) => Math.max(0.45, Math.min(length, width) * 0.1)

// Prostor koji kamera mora da obuhvati: hala, ploča i kotirne linije
function getSceneBounds(length, width, height, padKrova, streha, binderVisina = 0) {
  const [prepustN, prepustP] = [prepustKrova(streha, 'napred'), prepustKrova(streha, 'pozadi')]
  const visinaKrova = getVisinaKrova(width + (padKrova === 1 ? prepustN : 0), padKrova) + binderVisina + 0.4 // + pojasevi i rožnjača
  const gap = getDimensionGap(length, width)
  return new THREE.Box3(
    new THREE.Vector3(-length / 2 - SLAB_EDGE_INSET, 0, -width / 2 - Math.max(gap * 0.55 + 0.3, prepustP)),
    new THREE.Vector3(length / 2 + gap + 0.4, SLAB_THICKNESS + height + visinaKrova, width / 2 + Math.max(gap + 0.4, prepustN) + (streha?.tip === 'binder' && prepustN ? gap + 0.4 : 0)),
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

// Logo bez pozadine za kopiranu sliku; ako se ne učita, slika se pravi bez njega
const LOGO_SRC = '/hale/logo-providan.png'
let logoSlika = null
function ucitajLogo() {
  if (!logoSlika) {
    logoSlika = new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => { logoSlika = null; resolve(null) }
      img.src = LOGO_SRC
    })
  }
  return logoSlika
}

// Mali logo u gornjem levom uglu slike; veliki natpis je na betonu, u samoj sceni (NatpisNaPodu)
function drawLogo(ctx, logo, width, height) {
  const siroka = width > height
  const odnos = logo.naturalHeight / logo.naturalWidth
  ctx.save()
  ctx.imageSmoothingQuality = 'high'
  const mali = siroka ? Math.min(width * 0.125, height * 0.2) : width * 0.22
  const ivica = Math.min(width, height) * 0.03
  ctx.drawImage(logo, ivica, ivica, mali, mali * odnos)
  ctx.restore()
}

function DimensionTick({ from, to }) {
  return <Line points={[from, to]} color={VIS_COLORS.dimension} lineWidth={1.5} />
}

// Kotirne linije: D (dužina), Š (širina), V (visina) — sa strane okrenute ka kameri
function DimensionAnnotations({ length, width, height, strehaNapred = 0, strehaPozadi = 0, visinaVise = null, slabTopY, portal, view, labelsRef }) {
  const gap = getDimensionGap(length, width)
  const tick = 0.15

  const xMin = -length / 2
  const xMax = length / 2
  const zMin = -width / 2
  const zMax = width / 2
  const yBase = slabTopY
  const yTop = slabTopY + height

  const dZ = zMax + strehaNapred + gap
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

  // Viša strana uz paralelnu rešetku: kota uz prednji ugao
  const yVise = slabTopY + (visinaVise || 0)
  const vZ2 = zMax + gap * 0.55
  const xV2 = xMin - gap * 0.55
  const showV2 = showV && Boolean(visinaVise)
  const labelV2 = { text: `V = ${visinaVise?.toFixed(2)} m`, position: [xV2, (yBase + yVise) / 2, vZ2] }

  // Binderić strehe: nastavak kote širine
  const strehe = [[zMax, zMax + strehaNapred], [zMin - strehaPozadi, zMin]].filter(([a, b]) => showS && b - a > 0.01)
    .map(([a, b]) => ({ a, b, text: `Streha = ${Math.round((b - a) * 100) / 100} m`, position: [sX, dY, (a + b) / 2] }))

  // Iste kote se crtaju i na kopiranoj slici
  useEffect(() => {
    labelsRef.current = [showD && labelD, showS && labelS, showV && labelV, showV2 && labelV2, ...strehe].filter(Boolean)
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
      {strehe.map(({ a, b, text, position }) => (
        <Fragment key={a}>
          <DimensionTick from={[sX, dY, a]} to={[sX, dY, b]} />
          {[a, b].map((z) => <DimensionTick key={z} from={[sX - tick, dY, z]} to={[sX + tick, dY, z]} />)}
          <DimensionLabel position={position} portal={portal}>{text}</DimensionLabel>
        </Fragment>
      ))}
      {showV && (
        <>
          <DimensionTick from={[vX, yBase, vZ]} to={[vX, yTop, vZ]} />
          <DimensionTick from={[vX - tick, yBase, vZ - tick]} to={[vX + tick, yBase, vZ + tick]} />
          <DimensionTick from={[vX - tick, yTop, vZ - tick]} to={[vX + tick, yTop, vZ + tick]} />
          <DimensionLabel position={labelV.position} portal={portal}>{labelV.text}</DimensionLabel>
        </>
      )}
      {showV2 && (
        <>
          <DimensionTick from={[xV2, yBase, vZ2]} to={[xV2, yVise, vZ2]} />
          <DimensionTick from={[xV2 - tick, yBase, vZ2 - tick]} to={[xV2 + tick, yBase, vZ2 + tick]} />
          <DimensionTick from={[xV2 - tick, yVise, vZ2 - tick]} to={[xV2 + tick, yVise, vZ2 + tick]} />
          <DimensionLabel position={labelV2.position} portal={portal}>{labelV2.text}</DimensionLabel>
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

// Ceo kadar na platnu mera width × height: pozadina, već iscrtana scena, logo, kote i tabla sa dimenzijama
function nacrtajKadar(ctx, { gl, camera, size, natpisi, info, fontFamily, logo }) {
  const { width, height } = size
  const gradient = ctx.createLinearGradient(0, 0, 0, height)
  gradient.addColorStop(0, BACKGROUND_TOP)
  gradient.addColorStop(1, BACKGROUND_BOTTOM)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(gl.domElement, 0, 0, width, height)
  if (logo) drawLogo(ctx, logo, width, height)
  const scale = getLabelScale(width, height)
  natpisi.forEach(({ text, position }) => {
    const [x, y] = projectLabel(new THREE.Vector3(...position), camera, size)
    drawDimensionLabel(ctx, { x, y, text }, scale, fontFamily)
  })
  drawInfoBox(ctx, width, height, scale, fontFamily, info)
}

// Traka ispod slike na videu: naziv koraka, redni broj i crvena linija napretka
function drawTrakaVidea(ctx, { w, slika, traka }, fontFamily, { naziv, desno, udeo }) {
  ctx.fillStyle = '#21211f'
  ctx.fillRect(0, slika, w, traka)
  ctx.fillStyle = '#be2026'
  ctx.fillRect(0, slika, w * udeo, Math.max(4, traka * 0.05))
  const y = slika + traka * 0.53
  const ivica = traka * 0.3
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 ${Math.round(traka * 0.34)}px ${fontFamily}`
  ctx.fillText(naziv, ivica, y)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#c8c8c4'
  ctx.font = `400 ${Math.round(traka * 0.21)}px ${fontFamily}`
  ctx.fillText(desno, w - ivica, y)
}

/** Registruje funkciju koja kadar po kadar snima animaciju montaže; crtanje scene za to vreme vodi ona, a ne pregledač */
function VideoRegistrar({ onVideoReady, labelsRef }) {
  const get = useThree((s) => s.get)
  useEffect(() => {
    onVideoReady(async ({ plan, tRef, info, fontFamily, logo, naNapredak, signal }) => {
      const { gl, camera, size, setFrameloop, advance } = get()
      const mere = getMereVidea(size.width, size.height)
      const platno = document.createElement('canvas')
      platno.width = mere.w
      platno.height = mere.h
      const ctx = platno.getContext('2d', { alpha: false })
      const trajanje = Math.min(VIDEO.najduze, plan.ukupno / VIDEO.ubrzanje)
      const pokret = Math.round(trajanje * VIDEO.fps)
      const prethodniRatio = gl.getPixelRatio()
      setFrameloop('never')
      gl.setPixelRatio(mere.w / size.width)
      let sat = 0
      try {
        return await napraviVideo({
          canvas: platno,
          brojKadrova: pokret + VIDEO.zadrzi * VIDEO.fps,
          signal,
          naNapredak,
          crtaj: (i) => {
            const udeo = Math.min(1, i / (pokret - 1))
            if (i < pokret) {
              tRef.current = udeo * plan.ukupno
              sat += 1 / VIDEO.fps
              advance(sat)
              ctx.setTransform(mere.w / size.width, 0, 0, mere.slika / size.height, 0, 0)
              nacrtajKadar(ctx, { gl, camera, size, natpisi: labelsRef.current, info, fontFamily, logo })
              ctx.setTransform(1, 0, 0, 1, 0, 0)
            }
            const korak = getFazaIndex(plan, tRef.current)
            const kraj = i >= pokret - 5
            drawTrakaVidea(ctx, mere, fontFamily, {
              naziv: kraj ? (plan.poId.krov ? 'Hala je sklopljena' : 'Konstrukcija je sklopljena') : plan.faze[korak].naziv,
              desno: kraj ? '' : `korak ${korak + 1} od ${plan.faze.length}`,
              udeo,
            })
          },
        })
      } finally {
        gl.setPixelRatio(prethodniRatio)
        setFrameloop('always')
      }
    })
  }, [get, onVideoReady, labelsRef])
  return null
}

// Registruje funkciju koja od trenutnog kadra pravi gotovu sliku: pozadina, scena, kote i tabla sa dimenzijama
// Kadar po kadar iz 3D scene, za snimak opterećenja: pocni(širina u px) → kadar() → kraj()
function KadroviRegistrar({ kadroviRef }) {
  const get = useThree((s) => s.get)
  useEffect(() => {
    let sat = 0
    let ratio = 1
    kadroviRef.current = {
      pocni: (sirina) => {
        const { gl, size, setFrameloop } = get()
        ratio = gl.getPixelRatio()
        sat = 0
        setFrameloop('never')
        gl.setPixelRatio(sirina / size.width)
      },
      kadar: () => { sat += 1 / VIDEO.fps; get().advance(sat); return get().gl.domElement },
      kraj: () => { get().gl.setPixelRatio(ratio); get().setFrameloop('always') },
    }
  }, [get, kadroviRef])
  return null
}

function CaptureRegistrar({ onCaptureReady, labelsRef }) {
  const { gl, scene, camera, size } = useThree()

  useEffect(() => {
    onCaptureReady((info, fontFamily, logo) => {
      const { width, height } = size
      const ratio = Math.min(5, Math.max(2, CAPTURE_LONG_SIDE / Math.max(width, height)))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      const ctx = canvas.getContext('2d')
      ctx.scale(canvas.width / width, canvas.height / height)

      const previousRatio = gl.getPixelRatio()
      try {
        gl.setPixelRatio(ratio)
        gl.render(scene, camera)
        nacrtajKadar(ctx, { gl, camera, size, natpisi: labelsRef.current, info, fontFamily, logo })
      } finally {
        gl.setPixelRatio(previousRatio)
        gl.render(scene, camera)
      }

      return canvas.toDataURL('image/png')
    })
  }, [gl, scene, camera, size, onCaptureReady, labelsRef])

  return null
}

const PUNI_NAZIV = { 'z+': 'od nazad', 'z-': 'od napred', 'x+': 'od početka', 'x-': 'od kraja' }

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
  zatege = null, // rezultat getZategeRaspored
  zategaTip = 'fi16', // ključ iz TIPOVI_ZATEGA
  streha = null, // vidi STREHA u lib/kalkulacija
  binderVisinaCm = null, // paralelna rešetka na jednu vodu; null = trougaoni binder
  binderKrajCm = 0, // dve vode: visina bindera na kraju (razmak između pojaseva)
  binderSaStrane = false, // rešetka između stubova, zakačena sa strane
  stubTipVisi = null, // stub na višoj strani uz paralelnu rešetku
  statika = null, // { rez, lib, greska, racuna } iz useStatika; null = nema proračuna
  podesavanja, // opterećenja za statiku, dele se sa karticom za stope
  setPodesavanja,
  zategeInfo, // vidi ZategePoDuzini
  analiza = false,
  setAnaliza,
  varijanteStubova = null,
  rezultatiVarijanti = {},
  statikaKartica,
  setStatikaKartica,
  slikaStanje = null, // stanje kopiranja, kao u onKopija
  akcijeRef = null, // { kopirajSliku, napraviVideo } za dugmad van scene
  onKopija = null, // 'pravim' | 'gotovo' | 'greska' | null
  montaza,
  setMontaza,
  mestoAnalize = null, // DOM elementi u koje idu komande i rezultati, ispod scene
  mestoMontaze = null,
  brojAnkerPloca = 0, // > 0: u betonu su anker ploče
  onCaptureReady,
}) {
  const containerRef = useRef(null)
  const controlsRef = useRef(null)
  const captureFnRef = useRef(null)
  const labelsRef = useRef([])
  const opisSlikeRef = useRef(null)
  const ramRef = useRef(null) // { ram, rezim, uvecanje } dok je na ekranu 2D binder pod opterećenjem
  const tRef = useRef(0) // mesto u animaciji opterećenja
  const [view, setView] = useState('iso')
  const [refitCount, setRefitCount] = useState(0)
  const [oblogaPrikaz, setOblogaPrikaz] = useState(null) // null = samo konstrukcija, inače 'panel' ili 'lim'

  const registerCapture = useCallback((fn) => {
    captureFnRef.current = fn
  }, [])

  const visinaVise = binderVisinaCm
    ? getVisineParalelne({ width, height, streha, profil: parseProfileM((resetkeStrane > 0 ? stubTipResetke : stubTipVisi) || stubTip, [100, 100])[0] }).visaSvetla
    : null
  const dimenzijeTekst = `${length} × ${width} × ${height} m`
  const opisTekst = `D × Š × V · ${padKrova === 1 ? 'jedna voda' : 'dve vode'}`

  // 2D binder: ravan crtež preko scene; u analizi se crta isti ram pod opterećenjem (StatikaCrtez2D), a u montaži ostaje 3D
  const crtezKljuc = JSON.stringify({
    width, height, padKrova, brojRoznjacaPoBinderu, binderProfili, stubTip, roznjacaTip, resetkeStrane, resetkeOse, stubTipResetke, streha, binderVisinaCm, binderKrajCm, binderSaStrane, stubTipVisi,
  })
  const crtez = useMemo(() => (view === 'front' && !analiza && !montaza ? getCrtez(JSON.parse(crtezKljuc)) : null), [view, analiza, montaza, crtezKljuc])

  const captureFullImage = useCallback(async () => {
    if ((crtez || ramRef.current) && containerRef.current) {
      await document.fonts?.ready
      const logo = await ucitajLogo()
      const { fontFamily } = getComputedStyle(containerRef.current)
      const platno = document.createElement('canvas')
      const [w, h] = [1600, 1150]
      platno.width = w
      platno.height = h
      const ctx = platno.getContext('2d')
      if (ramRef.current) nacrtajRam(ctx, w, h, ramRef.current.ram, { ...ramRef.current, font: fontFamily, t: tRef.current, gore: 90, dole: 265 })
      else nacrtajBinder(ctx, w, h, crtez, { font: fontFamily, gore: 90, dole: 215 })
      ctx.scale(4, 4)
      if (logo) drawLogo(ctx, logo, w / 4, h / 4)
      drawInfoBox(ctx, w / 4, h / 4, 0.75, fontFamily, { dimenzije: dimenzijeTekst, opis: opisSlikeRef.current || opisTekst })
      return platno.toDataURL('image/png')
    }
    if (!captureFnRef.current || !containerRef.current) return null
    await document.fonts?.ready
    const logo = await ucitajLogo()
    if (!captureFnRef.current || !containerRef.current) return null
    const { fontFamily } = getComputedStyle(containerRef.current)
    return captureFnRef.current({ dimenzije: dimenzijeTekst, opis: opisSlikeRef.current || opisTekst }, fontFamily, logo)
  }, [dimenzijeTekst, opisTekst, crtez])

  useEffect(() => { ucitajLogo() }, []) // unapred, da kopiranje bude odmah

  useEffect(() => {
    if (!onCaptureReady) return
    onCaptureReady(captureFullImage)
  }, [onCaptureReady, captureFullImage])

  // Slika se predaje kao obećanje, jer Safari dozvoljava kopiranje samo u trenutku dodira
  const handleCopyToClipboard = async () => {
    onKopija?.('pravim')
    try {
      const slika = captureFullImage().then(async (dataUrl) => (await fetch(dataUrl)).blob())
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': slika })])
      onKopija?.('gotovo')
    } catch (err) {
      console.error('Greška pri kopiranju slike:', err)
      onKopija?.('greska')
    }
  }

  const selectView = (key) => {
    setView(key)
    setRefitCount((n) => n + 1)
  }

  const imaResetke = resetkeStrane > 0 && resetkeOse?.length > 1

  // --- Statička analiza ---
  const [rezim, setRezim] = useState('oba') // 'sneg' | 'vetar' | 'oba'
  const [smerVetra, setSmerVetra] = useState('najgori')
  const [uvecanoPrikazano, setUvecanoPrikazano] = useState(true)
  const [pusteno, setPusteno] = useState(true)
  const pustenoRef = useRef(true)
  const klizacRef = useRef(null)
  const stanjeRef = useRef(null)
  pustenoRef.current = pusteno
  const { rez, lib, greska, racuna } = statika || {}
  // Sa čela se vidi samo savijanje popreko, pa 2D prikaz za najgori pravac bira između dva poprečna
  const samoPopreko = view === 'front' && rezim !== 'sneg' && smerVetra === 'najgori'
  const prikaz = useMemo(() => {
    if (!analiza || !rez || !lib) return null
    if (samoPopreko) return ['z+', 'z-'].map((s) => lib.pripremiPrikaz(rez, rezim, s)).reduce((a, b) => (b.maxU > a.maxU ? b : a))
    return lib.pripremiPrikaz(rez, rezim, rezim === 'sneg' || smerVetra === 'najgori' ? null : smerVetra)
  }, [analiza, rez, lib, rezim, smerVetra, samoPopreko])
  const stubPopreko = samoPopreko && prikaz ? prikaz.uPuno.reduce((b, u, e) => (rez.model.stapovi[e].grupa === 'stub' ? Math.max(b, u) : b), 0) : 0
  const uzduzStub = rez && rezim !== 'sneg' ? rez.tabela.find((r) => r.grupa === 'stub')?.[rezim]?.u || 0 : 0
  const prikaziAnalizu = analiza && rez && prikaz
  const ram = useMemo(() => (prikaz && rez && view === 'front' ? getRam(rez, prikaz) : null), [prikaz, rez, view])
  const najveciPomeraj = ram?.maxPomeraj ?? prikaz?.maxPomeraj
  // Najveće pomeranje se crta kao oko 5 % veličine hale
  const uvecanje = prikaz && uvecanoPrikazano
    ? Math.max(1, Math.round((0.05 * Math.min(width, 12)) / Math.max(1e-5, najveciPomeraj)))
    : 1
  const udari = rez && lib ? Math.round(lib.udarKmh(rez.model.qp)) : null
  // Uz teret na kopiranoj slici piše i kolika je rezerva, za celu halu i sve pravce vetra
  const udeoHale = rez ? Math.max(...rez.tabela.map(najUdeo)) : 1
  const natpisAnalize = [
    rezim !== 'vetar' && `sneg ${kgNaKrovu(podesavanja.sk)} kg/m²`,
    rezim !== 'sneg' && `udari vetra ${udari} km/h`,
    dovoljno(udeoHale) && `rezerva ${faktorTekst(udeoHale)} puta`,
  ].filter(Boolean).join(' · ')
  const naTik = useCallback((t, kS, kW) => {
    if (klizacRef.current && document.activeElement !== klizacRef.current) klizacRef.current.value = String(t)
    if (stanjeRef.current) {
      stanjeRef.current.textContent = [
        rezim !== 'vetar' && `Sneg ${Math.round(kS * 100)}%`,
        rezim !== 'sneg' && `${rezim === 'oba' ? 'vetar' : 'Vetar'} ${Math.round(Math.max(0, kW) * 100)}%`,
      ].filter(Boolean).join(', ')
    }
  }, [rezim])
  opisSlikeRef.current = prikaziAnalizu ? natpisAnalize : null
  ramRef.current = prikaziAnalizu && ram ? { ram, rezim, uvecanje } : null
  const najgoriNatpis = useMemo(() => {
    if (!prikaz || !rez) return null
    const d = prikaz.delovi.filter((x) => x.e === prikaz.najgoriStap)
    const s = d[Math.floor(d.length / 2)]
    return {
      text: prikaz.maxU > 1 ? `${lib.GRUPE[prikaz.grupa]}: ispod propisa` : `${lib.GRUPE[prikaz.grupa]} ${udeoTekst(prikaz.udeoPuno[prikaz.najgoriStap])}`,
      position: [0, 1, 2].map((k) => (s.a[k] + s.b[k]) / 2 + (k === 1 ? SLAB_THICKNESS : 0)),
    }
  }, [prikaz, rez, lib])
  useEffect(() => {
    if (prikaziAnalizu) labelsRef.current = najgoriNatpis ? [najgoriNatpis] : []
  })

  // --- Animacija montaže ---
  const [montazaPustena, setMontazaPustena] = useState(true)
  const [korak, setKorak] = useState(0)
  const montazaPustenaRef = useRef(true)
  const montazaT = useRef(0)
  const montazaKlizac = useRef(null)
  montazaPustenaRef.current = montazaPustena
  const redovaRoznjaca = brojRoznjacaPoBinderu + getBrojRoznjacaPrepusta(prepustKrova(streha, 'napred')) + getBrojRoznjacaPrepusta(prepustKrova(streha, 'pozadi'))
  const planUlaz = JSON.stringify({
    ankera: brojAnkerPloca,
    stubova: brojStubova + kalkanskihPocetak + kalkanskihKraj,
    resetki: imaResetke ? getResetkeDelovi(resetkeOse).length * resetkeStrane : 0,
    bindera: brojBindera,
    binderica: brojBindera * (['napred', 'pozadi'].filter((id) => duzinaBinderica(streha, id) > 0).length),
    stubovaStrehe: Boolean(streha?.stub),
    redovaRoznjaca,
    komadaURedu: getKomadiRoznjace(length).length,
    opisKomada: opisKomadaRoznjace(length),
    zatega: zatege?.brojX || 0,
    letvi: letve ? letve.zidovi.reduce((n, z) => n + z.segmenti.length, 0) : 0,
    krov: Boolean(oblogaPrikaz),
    zidovi: Boolean(oblogaPrikaz) && letve?.ukupnoMetara > 0,
  })
  const plan = useMemo(() => getPlanMontaze(JSON.parse(planUlaz)), [planUlaz])
  const montazaVrednost = useMemo(() => (montaza ? { plan, tRef: montazaT } : null), [montaza, plan])
  const naTikMontaze = useCallback((t) => {
    if (montazaKlizac.current && document.activeElement !== montazaKlizac.current) montazaKlizac.current.value = String(t / plan.ukupno)
    setKorak(getFazaIndex(plan, t))
  }, [plan])
  // Pri otvaranju se pušta teret koji je halu najviše opteretio, u pogledu koji ima smisla za savijanje
  useEffect(() => {
    tRef.current = 0
    setPusteno(true)
    if (!analiza) return
    if (view === 'side' || view === 'top') selectView('iso')
    if (rez) setRezim(['oba', 'sneg', 'vetar'].reduce((b, k) => (rez.najgori[k].u > rez.najgori[b].u + 0.005 ? k : b)))
  }, [analiza]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { montazaT.current = 0; setMontazaPustena(true) }, [montaza])
  const fazaMontaze = plan.faze[Math.min(korak, plan.faze.length - 1)]
  if (montaza) opisSlikeRef.current = `Montaža · ${Math.min(korak, plan.faze.length - 1) + 1}. ${fazaMontaze.naziv.toLowerCase()}`

  // --- Video montaže za slanje kupcu ---
  const videoFnRef = useRef(null)
  const kadroviRef = useRef(null)
  const [video, setVideo] = useState({ stanje: 'nema' }) // vrsta: 'montaza' | 'statika'; 'nema' | 'pravi' (napredak) | 'gotov' (blob, ime) | 'greska' (poruka)
  const registrujVideo = useCallback((fn) => { videoFnRef.current = fn }, [])
  const videoKljuc = JSON.stringify([
    planUlaz, length, width, height, padKrova, stubTip, roznjacaTip, binderProfili, resetkeOse, resetkaProfili, resetkaVisinaCm, stubTipResetke,
    stubTipKalkan, stubTipVisi, binderVisinaCm, binderKrajCm, binderSaStrane, kalkanskihPocetak, letve, letvaTip, zatege, zategaTip, streha, oblogaPrikaz,
  ])
  const praviVideo = video.stanje === 'pravi'
  const zapocniVideo = () => {
    setAnaliza(false)
    setMontaza(true)
    setVideo({ stanje: 'pravi', napredak: 0, vrsta: 'montaza' })
  }
  const zapocniVideoStatike = () => { setPusteno(false); setVideo({ stanje: 'pravi', napredak: 0, vrsta: 'statika' }) }
  // Snimak opterećenja: hala iz pogleda koji je na ekranu, a ispod nje šta drži za najgori pravac vetra
  const snimiStatiku = async ({ fontFamily, logo, signal, naNapredak }) => {
    const celo = lib.pripremiPrikaz(rez, rezim, null)
    const snimak = pripremiSnimak({
      rez, puno: celo.uPuno, udeo: celo.udeoPuno, rezim, GRUPE: lib.GRUPE, sneg: kgNaKrovu(podesavanja.sk), vetar: udari,
      naslov: `Hala ${length} × ${width} × ${height} m`.replace(/\./g, ','), mesto: podesavanja.rucno ? 'Teret' : podesavanja.mesto,
    })
    const platno = document.createElement('canvas')
    platno.width = snimak.mere.w
    platno.height = snimak.mere.h
    const ctx = platno.getContext('2d', { alpha: false })
    const crtajSliku = (t) => (c, w, h) => {
      if (ram) { nacrtajRam(c, w, h, ram, { font: fontFamily, rezim, t, uvecanje, bezSpiska: true, gore: 30 }); return }
      const g = c.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, BACKGROUND_TOP)
      g.addColorStop(1, BACKGROUND_BOTTOM)
      c.fillStyle = g
      c.fillRect(0, 0, w, h)
      tRef.current = t
      const slika = kadroviRef.current.kadar()
      const k = Math.max(w / slika.width, h / slika.height)
      c.drawImage(slika, (w - slika.width * k) / 2, (h - slika.height * k) / 2, slika.width * k, slika.height * k)
    }
    const brojKadrova = Math.round((snimak.pokret + snimak.zadrzi) * VIDEO.fps)
    if (!ram) kadroviRef.current.pocni(snimak.mere.w)
    try {
      return await napraviVideo({
        canvas: platno, brojKadrova, signal, naNapredak,
        crtaj: (i) => {
          const t = vremeKadra(snimak, i / VIDEO.fps)
          nacrtajKadarSnimka(ctx, snimak, { t, font: fontFamily, logo, uvecanje, crtajSliku: crtajSliku(t), opisSlike: ram && `Binder ${ram.broj + 1} od ${ram.ukupno}, najopterećeniji` })
        },
      })
    } finally {
      if (!ram) kadroviRef.current.kraj()
    }
  }
  if (akcijeRef) akcijeRef.current = { kopirajSliku: handleCopyToClipboard, napraviVideo: zapocniVideo }
  useEffect(() => { if (praviVideo) setMontazaPustena(false) }, [praviVideo])
  // Kreće tek kad je animacija na sceni; promena hale prekida izradu i briše stari video
  useEffect(() => {
    if (!praviVideo) return undefined
    const prekid = new AbortController()
    const tajmer = setTimeout(async () => {
      try {
        await document.fonts?.ready
        const logo = await ucitajLogo()
        const { fontFamily } = getComputedStyle(containerRef.current)
        const statikaVideo = video.vrsta === 'statika'
        const blob = await (statikaVideo ? snimiStatiku : videoFnRef.current)({
          plan, tRef: montazaT, fontFamily, logo, signal: prekid.signal,
          info: { dimenzije: dimenzijeTekst, opis: opisTekst },
          naNapredak: (napredak) => setVideo((v) => (v.stanje === 'pravi' && Math.floor(napredak * 50) !== Math.floor(v.napredak * 50) ? { ...v, napredak } : v)),
        })
        if (!prekid.signal.aborted) setVideo({ stanje: 'gotov', vrsta: video.vrsta, blob, ime: `Ferox hala ${length}x${width}x${height}${statikaVideo ? ' opterecenje' : ''}.mp4` })
      } catch (err) {
        console.error('Video:', err)
        if (!prekid.signal.aborted) setVideo({ stanje: 'greska', vrsta: video.vrsta, poruka: err.message || 'Video nije uspeo.' })
      }
    }, 900)
    return () => { prekid.abort(); clearTimeout(tajmer) }
  }, [praviVideo]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setVideo({ stanje: 'nema' }) }, [videoKljuc])
  useEffect(() => { setVideo((v) => (v.vrsta === 'statika' ? { stanje: 'nema' } : v)) }, [rez, rezim, smerVetra, view, analiza])
  const videoRezultat = (
    <>
      {video.stanje === 'gotov' && <VideoGotov blob={video.blob} ime={video.ime} onZatvori={() => setVideo({ stanje: 'nema' })} />}
      {video.stanje === 'greska' && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{video.poruka}</p>}
    </>
  )

  const bounds = getSceneBounds(length, width, height, padKrova, streha, (binderVisinaCm || binderKrajCm) / 100)
  const fitKey = `${length}|${width}|${height}|${padKrova}|${binderVisinaCm}|${binderKrajCm}|${prepustKrova(streha, 'napred')}|${prepustKrova(streha, 'pozadi')}|${view}|${refitCount}`
  const izbor = (izabrano) => `min-h-[44px] flex-1 whitespace-nowrap px-1.5 text-sm font-medium ${izabrano ? 'bg-black text-white' : 'text-gray-900'}`
  const obloge = [null, ...Object.keys(OBLOGA_PRIKAZ)]

  return (
    <>
      <div ref={containerRef} className="relative h-full w-full overflow-hidden" style={{ background: 'linear-gradient(180deg, #eeeeec 0%, #d3d3cf 100%)' }}>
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
          <KadroviRegistrar kadroviRef={kadroviRef} />
          <VideoRegistrar onVideoReady={registrujVideo} labelsRef={labelsRef} />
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

          {prikaziAnalizu ? !ram && (
            <>
              <Beton length={length} width={width} />
              <StatikaScena
                rez={rez}
                prikaz={prikaz}
                rezim={rezim}
                uvecanje={uvecanje}
                tRef={tRef}
                pustenoRef={pustenoRef}
                onTik={naTik}
                y0={SLAB_THICKNESS}
              />
              {najgoriNatpis && <DimensionLabel position={najgoriNatpis.position} portal={containerRef}>{najgoriNatpis.text}</DimensionLabel>}
            </>
          ) : (
            <>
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
                zatege={zatege}
                zategaTip={zategaTip}
                kalkanskihPocetak={kalkanskihPocetak}
                kalkanskihKraj={kalkanskihKraj}
                stubTipKalkan={stubTipKalkan}
                letve={letve}
                letvaTip={letvaTip}
                streha={streha}
                binderVisinaCm={binderVisinaCm}
                binderKrajCm={binderKrajCm}
                binderSaStrane={binderSaStrane}
                stubTipVisi={stubTipVisi}
                oblogaPrikaz={oblogaPrikaz}
                ankerPloce={brojAnkerPloca > 0}
                montaza={montazaVrednost}
              />
              {montaza && (
                <MontazaSat plan={plan} tRef={montazaT} pustenoRef={montazaPustenaRef} onTik={naTikMontaze} onKraj={() => setMontazaPustena(false)} />
              )}

              <DimensionAnnotations
                length={length}
                width={width}
                height={height}
                strehaNapred={duzinaBinderica(streha, 'napred')}
                strehaPozadi={duzinaBinderica(streha, 'pozadi')}
                visinaVise={visinaVise}
                slabTopY={SLAB_THICKNESS}
                portal={containerRef}
                view={view}
                labelsRef={labelsRef}
              />
            </>
          )}
        </Canvas>
        {crtez && <Crtez2D crtez={crtez} />}
        {prikaziAnalizu && ram && <StatikaCrtez2D ram={ram} rezim={rezim} uvecanje={uvecanje} tRef={tRef} pustenoRef={pustenoRef} onTik={naTik} />}
        {analiza && (racuna || greska) && (
          <div className="absolute inset-x-0 top-1/2 z-[22] flex -translate-y-1/2 justify-center px-4">
            <p className={`rounded-lg border px-4 py-2 text-sm font-medium shadow-sm ${greska ? 'border-red-200 bg-red-50 text-red-800' : 'border-slate-200 bg-white text-slate-800'}`}>
              {greska ? `Proračun nije uspeo: ${greska}` : 'Računam...'}
            </p>
          </div>
        )}
        {prikaziAnalizu && !ram && (
          <div className="pointer-events-none absolute left-4 top-4 z-[22] text-xs font-medium text-black">
            <div className="flex">
              {[0, 0.25, 0.5, 0.75, 0.95, 1.05, 1.6].map((u) => (
                <span key={u} className="h-2 w-6" style={{ backgroundColor: `#${bojaIskoriscenosti(u).getHexString()}` }} />
              ))}
            </div>
            <div className="relative mt-0.5 h-4"><span>dozvoljeno</span><span className="absolute left-[71.4%]">ispod propisa</span></div>
          </div>
        )}
        {praviVideo && <VideoNapredak napredak={video.napredak} onPrekini={() => setVideo({ stanje: 'nema' })} />}
        {montaza && (
          <p className="absolute left-4 top-4 z-20 bg-white px-3 py-1.5 text-sm font-semibold text-black">
            {Math.min(korak, plan.faze.length - 1) + 1} od {plan.faze.length}: {fazaMontaze.naziv.toLowerCase()}
          </p>
        )}

        {prikaziAnalizu && (
          <button type="button" aria-pressed={uvecanoPrikazano} onClick={() => setUvecanoPrikazano((v) => !v)} className="absolute right-3 top-3 z-[23] min-h-[36px] rounded-md bg-white/90 px-2.5 text-[13px] font-medium text-black ring-1 ring-inset ring-black/10">
            {uvecanoPrikazano ? `Uveličano ${uvecanje}×` : 'Stvarno savijanje'}
          </button>
        )}
        {analiza ? (
          <div className="absolute inset-x-0 bottom-0 z-30 flex items-center gap-2 px-3 pb-3 lg:left-auto lg:right-0 lg:w-[460px]">
            <button type="button" onClick={() => setPusteno((v) => !v)} aria-label={pusteno ? 'Pauza' : 'Pusti'} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-black text-white">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d={pusteno ? 'M3 2h3.500v12H3zM9.500 2H13v12H9.500z' : 'M4 1.800L14 8L4 14.200z'} /></svg>
            </button>
            <div className="flex h-11 min-w-0 flex-1 flex-col justify-center gap-1 rounded-md bg-white/90 px-3 ring-1 ring-inset ring-black/10">
              <span ref={stanjeRef} className="truncate text-[13px] font-medium leading-none tabular-nums text-black" />
              <input
                ref={klizacRef} type="range" min="0" max={PUNO_OPTERECENJE} step="0.005" defaultValue="0" aria-label="Tok opterećenja"
                onChange={(e) => { tRef.current = Number(e.target.value); setPusteno(false) }} onPointerUp={(e) => e.currentTarget.blur()} className="h-3 w-full accent-black"
              />
            </div>
            <div role="group" aria-label="Pogled" className="flex shrink-0 overflow-hidden rounded-md bg-white/90 ring-1 ring-inset ring-black/10">
              {[['iso', '3D'], ['front', '2D']].map(([key, ime]) => (
                <button key={key} type="button" onClick={() => selectView(key)} aria-pressed={view === key} className={`h-11 w-11 text-[15px] font-semibold ${view === key ? 'bg-black text-white' : 'text-black'}`}>{ime}</button>
              ))}
            </div>
          </div>
        ) : (
        <div className="absolute inset-x-0 bottom-0 z-30 flex items-stretch gap-2 px-2 pb-2 lg:left-auto lg:right-0 lg:w-[460px]">
          <div role="group" aria-label="Pogled" className="flex min-w-0 flex-1 overflow-hidden rounded-md bg-white/90 ring-1 ring-inset ring-black/10">
            {Object.entries(VIEWS).map(([key, v]) => (
              <button key={key} type="button" onClick={() => selectView(key)} aria-pressed={view === key} className={izbor(view === key)}>{v.label}</button>
            ))}
          </div>
          {!crtez && (
            <button
              type="button"
              onClick={() => setOblogaPrikaz(obloge[(obloge.indexOf(oblogaPrikaz) + 1) % obloge.length])}
              className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium ${oblogaPrikaz ? 'bg-red-700 text-white' : 'bg-white/90 text-gray-900'}`}
              aria-label={`Obloga na slici: ${oblogaPrikaz ? OBLOGA_PRIKAZ[oblogaPrikaz].label : 'bez obloge'}`}
            >
              {oblogaPrikaz ? OBLOGA_PRIKAZ[oblogaPrikaz].label : 'Bez obloge'}
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2.500 5.500A4.800 4.800 0 0 1 11.500 5M11.800 2.200V5.200H8.800M11.500 8.500A4.800 4.800 0 0 1 2.500 9M2.200 11.800V8.800H5.200" /></svg>
            </button>
          )}
        </div>
        )}
      </div>

      {mestoAnalize && analiza && createPortal(
        <StatikaEkran
          rez={rez} lib={lib} greska={greska} p={podesavanja} setP={setPodesavanja} zategeInfo={zategeInfo} imaLetve={Boolean(letve)}
          visina={height + (rez ? rez.model.mere.vrh + rez.model.purlinH : 0)}
          rezim={rezim} onRezim={(k) => { setRezim(k); tRef.current = 0; setPusteno(true) }}
          smerVetra={smerVetra} onSmer={(v) => { setSmerVetra(v); tRef.current = 0 }} smerovi={PUNI_NAZIV}
          napomenaSlike={prikaziAnalizu && samoPopreko && uzduzStub > stubPopreko + 0.005
            ? `Na 2D slici vetar duva popreko na halu, jer se samo to savijanje vidi sa čela. Kad duva duž hale, stubovi su još opterećeniji: ${Math.round(uzduzStub * 100)}%.` : null}
          kartica={statikaKartica} setKartica={setStatikaKartica} varijante={varijanteStubova} rezultati={rezultatiVarijanti}
          onSlika={handleCopyToClipboard} slikaStanje={slikaStanje} pravimSnimak={praviVideo}
          onSnimak={() => { window.scrollTo({ top: 0 }); zapocniVideoStatike() }}
          snimak={video.vrsta === 'statika' && (video.stanje === 'gotov' || video.stanje === 'greska') ? videoRezultat : null}
        />, mestoAnalize)}

      {mestoMontaze && createPortal(
        <>
          {video.vrsta === 'montaza' && videoRezultat}
          {montaza && !praviVideo && (
            <MontazaKomande plan={plan} korak={korak} pusteno={montazaPustena} setPusteno={setMontazaPustena} tRef={montazaT} klizacRef={montazaKlizac} />
          )}
        </>, mestoMontaze)}
    </>
  )
}
