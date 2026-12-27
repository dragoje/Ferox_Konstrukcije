'use client'

import { useEffect, useState } from 'react'
import { getLetveRaspored } from '@/lib/kalkulacija'
import { psiSnega } from '@/lib/statika/opterecenja'
import { najUdeo } from './sigurnost'

const pokreni = (lib, ulaz, p) => lib.izracunajStatiku({
  ...ulaz,
  letve: p.zidovi === 'zatvorena' ? getLetveRaspored({ ...ulaz, brojRedova: 3, izmene: {} }) : ulaz.letve,
  sk: p.sk, vb: p.vb, psiS: psiSnega(p), teren: p.teren, zagradjenost: p.puno ? 1 : 0, kosnici: p.kosnici,
})
const opterecenja = (p) => { const { sk, vb, teren, zidovi, puno, kosnici } = p; return { sk, vb, psiS: psiSnega(p), teren, zidovi, puno, kosnici } }

/** Statika hale; biblioteka se učitava tek kad zatreba. odlaganje: koliko se čeka da se unos smiri (ms) */
export function useStatika(ulaz, podesavanja, odlaganje) {
  const [stanje, setStanje] = useState({ rez: null, lib: null, greska: null, racuna: false })
  const kljuc = ulaz ? JSON.stringify([ulaz, opterecenja(podesavanja)]) : null
  useEffect(() => {
    if (!kljuc) { setStanje({ rez: null, lib: null, greska: null, racuna: false }); return undefined }
    let otkazano = false
    setStanje((s) => ({ ...s, racuna: true, greska: null }))
    const tajmer = setTimeout(async () => {
      try {
        const lib = await import('@/lib/statika')
        if (otkazano) return
        const rez = pokreni(lib, ulaz, podesavanja)
        if (!otkazano) setStanje({ rez, lib, greska: null, racuna: false })
      } catch (err) {
        console.error('Statika:', err)
        if (!otkazano) setStanje({ rez: null, lib: null, greska: err.message || 'Proračun nije uspeo', racuna: false })
      }
    }, odlaganje)
    return () => { otkazano = true; clearTimeout(tajmer) }
  }, [kljuc]) // eslint-disable-line react-hooks/exhaustive-deps
  return stanje
}

/**
 * Isti proračun za više varijanti ({ kljuc, kandidati: [{ ulaz }] }), jedna po jedna da se ekran ne zaledi.
 * Kod više kandidata uzima se prvi koji prolazi, a ako nijedan ne prolazi, poslednji. Vraća { [kljuc]: { u, udeo, pomak, izbor } }; u obuhvata
 * glavne stubove, kod varijante sa zategama i kalkanske stubove, a kod vrsta 'binder' i 'roznjaca' samo njih.
 */
export function useVarijante(varijante, podesavanja, lib) {
  const [stanje, setStanje] = useState({ za: null, rez: {} })
  const kljuc = lib && varijante ? JSON.stringify([varijante.map((v) => [v.kljuc, v.kandidati.map((k) => k.ulaz)]), opterecenja(podesavanja)]) : null
  useEffect(() => {
    if (!kljuc) return undefined
    let tajmer
    const rez = {}
    const sledeca = (i, k) => {
      if (i >= varijante.length) return
      const { kljuc: ime, kandidati, zatege, vrsta } = varijante[i]
      let gotovo = true
      try {
        const r = pokreni(lib, kandidati[k].ulaz, podesavanja)
        const grupe = vrsta === 'binder' ? ['gornji', 'donji', 'ispuna'] : vrsta === 'roznjaca' ? ['roznjaca'] : zatege ? ['stub', 'kalkanski', 'zatega'] : ['stub']
        const delovi = r.tabela.filter((t) => grupe.includes(t.grupa))
        const u = Math.max(0, ...delovi.flatMap((t) => ['sneg', 'vetar', 'oba'].map((x) => t[x]?.u || 0)))
        gotovo = u <= 1 || k === kandidati.length - 1
        if (gotovo) rez[ime] = { u, udeo: Math.max(0, ...delovi.map(najUdeo)), pomak: r.ugibi[vrsta].mm, izbor: k }
      } catch (err) {
        console.error('Varijanta:', err)
        rez[ime] = null
      }
      if (gotovo) setStanje({ za: kljuc, rez: { ...rez } })
      tajmer = setTimeout(() => (gotovo ? sledeca(i + 1, 0) : sledeca(i, k + 1)), 20)
    }
    tajmer = setTimeout(() => sledeca(0, 0), 250)
    return () => clearTimeout(tajmer)
  }, [kljuc]) // eslint-disable-line react-hooks/exhaustive-deps
  return stanje.za === kljuc ? stanje.rez : {}
}
