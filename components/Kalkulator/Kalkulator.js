'use client'

import { Fragment, useState, useEffect, useRef, useLayoutEffect } from 'react'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import jsPDF from 'jspdf'
import BetonskeStope from './BetonskeStope'
import DodatakNosivost from './DodatakNosivost'
import { preporuciTemelje } from '@/lib/statika/temelji'
import { TRAZENI_FAKTOR, kgNaKrovu } from '@/lib/statika/opterecenja'
import { ZategePoDuzini, POCETNA_PODESAVANJA } from './StatikaPanel'
import { dovoljno, faktorTekst, najUdeo } from './sigurnost'
import { useNosivost, useStatika, useVarijante } from './useStatika'
import Shed3DVisualization from './Shed3DVisualization'
import StuboviPlanView from './StuboviPlanView'
import PoljaZidova from './PoljaZidova'
import RasporedResetki from './RasporedResetki'
import { OptionButtons, Stepper } from './ui'
import { Presek, IzborKrova, Mere, Red, RedVeza, IzborProfila, Napomena, Grupa, DonjaTraka } from './novi'
import {
  STUBOVI_PO_DUZINI,
  STUBOVI_KALKAN_MANJI,
  PROFILI_BINDERICA,
  BINDERI_PO_SIRINI,
  BINDERI_PARALELNI,
  POJAS_NA_VRHU_STUBA,
  ROZNJACE,
  RESETKE,
  RESETKA_VISINA,
  ANKER_PLOCA_CENA,
  ANKER_PLOCA_OPIS,
  ANKER_SRAFO_CENA,
  formatAnkerSrafOpis,
} from '@/data/konstrukcijaData'
import {
  izracunajKonstrukciju,
  getStubLengthFromShedHeight,
  getBinderSaDodatkom,
  getWidthCategory,
  getStubZaDuzinu,
  getStuboviZaDuzinu,
  getVisineParalelne,
  getSuggestedStubIndex,
  getSuggestedTipRoznjace,
  getSuggestedBrojBindera,
  getResetkeOpcije,
  getResetkeRaspored,
  getRucniRaspored,
  getSuggestedStubUzResetkeIndex,
  getSuggestedBrojKalkanskih,
  getSuggestedStubKalkanIndex,
  getLetveRaspored,
  getZategeRaspored,
  getZategePoDuzini,
  TIPOVI_ZATEGA,
  getSuggestedBrojRedova,
  getSuggestedTipLetve,
  OBLOGE,
  izdrziVetar,
  PAD_KROVA_STEPENI,
  MAX_RASPON_LETVE,
  ODMAK_LETVI,
  STREHA,
  getSirinaIzmedjuZidova,
  duzinaBinderica,
  izdrziPrepust,
} from '@/lib/kalkulacija'
import { addProjekat } from '@/lib/projektiStorage'
import { getDonjiPojas, getBinderMere, getBinderici, parseProfileM, getBinderSaKrajem, getVisinaNaKraju, KRAJ_BINDERA } from '@/lib/halaGeometrija'

const DEFAULT_CENA_PO_KG = 1.65
const DEFAULT_CENA_MATERIJALA_PO_KG = 0.94 // 111 din/kg, 30. decembar 2026
const DEFAULT_CENA_LETVI_PO_KG = 1.45
const DEFAULT_CENA_ZATEGA_PO_KG = 1.4
const MAPS_LINK = 'https://maps.app.goo.gl/4Gc6WEnsANG1E5Ya7'

// Broj sa zarezom kao separatorom hiljada (4,000.00)
const formatPrice = (value) => value.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const formatKg = (value) => Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')

const VALID_HEIGHTS = Array.from({ length: 8 }, (_, i) => 2.5 + i * 0.5)

const formatDimenzije = (l, w, h) => `${l}x${w}x${h}`

const danasISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const scrollToSection = (sectionId) => {
  document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// Na telefonu numerička tastatura nema "x": tačka, zarez, razmak, * i × između brojeva postaju "x".
// Dužina i širina su celi brojevi, pa tek posle drugog "x" tačka ili zarez znači decimalu visine (12.6.4.5 → 12x6x4.5).
const normalizujDimenzije = (raw) => {
  let out = ''
  let separatora = 0
  let posleSeparatora = false
  for (const ch of raw) {
    if (/\d/.test(ch)) {
      out += ch
      posleSeparatora = false
    } else if ((ch === '.' || ch === ',') && separatora >= 2) {
      if (!posleSeparatora && !out.slice(out.lastIndexOf('x') + 1).includes('.')) out += '.'
    } else if (/[xX×*.,\s]/.test(ch)) {
      if (!posleSeparatora && out.length > 0 && separatora < 2) {
        out += 'x'
        separatora += 1
        posleSeparatora = true
      }
    } else {
      out += ch // ostali znaci ostaju, da bi se prikazala greška
    }
  }
  return out
}

const parseDimenzije = (input) => {
  const trimmed = input.trim()
  if (!trimmed) return { error: 'Unesite dimenzije' }

  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)$/i)
  if (!match) return { error: 'Format: dužina x širina x visina (npr. 20x6x3)' }

  const length = parseFloat(match[1])
  const width = parseFloat(match[2])
  const height = parseFloat(match[3])

  if (length < 1 || length > 100 || !Number.isInteger(length)) {
    return { error: 'Dužina mora biti ceo broj od 1 do 100 m' }
  }
  if (width < 5 || width > 18 || !Number.isInteger(width)) {
    return { error: 'Širina mora biti ceo broj od 5 do 18 m' }
  }
  if (!VALID_HEIGHTS.includes(height)) {
    return { error: 'Visina mora biti od 2.5 do 6 m (koraci 0.5)' }
  }

  return { length, width, height }
}

const profilTekst = (st) => (st ? `${st.tip.replace('x', ' × ')} × ${parseFloat(st.debljina).toFixed(1).replace('.', ',')}` : 'nema')
const PLOCA_SPOJA_MM = 10 // ploče na vrhu stuba i na binderu su uvek iste debljine
// Otporni moment cevi, za poređenje stubova
const otpor = ({ tip, debljina }) => {
  const [h, b] = tip.split('x').map(Number)
  const t = 2 * parseFloat(debljina)
  return (h ** 3 * b - (h - t) ** 3 * (b - t)) / (6 * h)
}
// Prvi jači stub koji bi po otpornom momentu trebalo da bude dovoljan (udeo snage raste sa momentom); null = nema jačeg
const jaciStub = (lista, i, udeo, moze = () => true) => {
  const jaci = lista.map((st, k) => ({ k, w: otpor(st) })).filter(({ k, w }) => k > i && w > otpor(lista[i]) && moze(k))
  return (jaci.find(({ w }) => w >= 0.85 * otpor(lista[i]) * udeo * TRAZENI_FAKTOR) || jaci[jaci.length - 1])?.k ?? null
}
const profilOpis = (p) => `${p.tip}×${p.debljina}`
const formatM = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(2))

// "3 × 8 m" ili "2 × 8 m + 1 × 4 m" (dužine sa jedne strane × broj strana)
// Srpska množina uz broj: 1 stub, 2–4 stuba, 5+ stubova (11–14 kao 5+)
const sBrojem = (n, [jedan, dvaDoCetiri, pet]) => {
  const d = n % 10
  const s = n % 100
  if (d === 1 && s !== 11) return `${n} ${jedan}`
  if (d >= 2 && d <= 4 && (s < 12 || s > 14)) return `${n} ${dvaDoCetiri}`
  return `${n} ${pet}`
}

const opisResetki = (duzine, strane) => {
  const grupe = new Map()
  for (const d of duzine) {
    const key = formatM(Math.round(d * 100) / 100)
    grupe.set(key, (grupe.get(key) || 0) + strane)
  }
  return [...grupe.entries()].map(([d, n]) => `${n} × ${d} m`).join(' + ')
}

// Otvorena polja za ponudu: "prednja strana polje 2 i 3, kalkan na kraju cela strana"
const opisOtvorenihPolja = (zidovi) =>
  zidovi
    .filter((z) => z.brojIzabranih < z.polja.length)
    .map((z) => {
      const naziv = z.naziv.toLowerCase()
      if (z.brojIzabranih === 0) return `${naziv} (cela)`.replace('kalkan na početku (cela)', 'kalkan na početku (ceo)').replace('kalkan na kraju (cela)', 'kalkan na kraju (ceo)')
      const brojevi = z.polja.map((p, i) => (p.izabrano ? null : i + 1)).filter(Boolean)
      return `${naziv} (polje ${brojevi.join(', ')})`
    })
    .join(', ')

export default function Kalkulator() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const [isAdmin, setIsAdmin] = useState(false)
  const [isLoaded, setIsLoaded] = useState(false)
  const capture3DRef = useRef(null)

  const [showKreirajModal, setShowKreirajModal] = useState(false)
  const [kreirajNaziv, setKreirajNaziv] = useState('')
  const [kreirajRok, setKreirajRok] = useState('')
  const [kreirajDatumPocetka, setKreirajDatumPocetka] = useState(danasISO)
  const [kreirajMobil, setKreirajMobil] = useState('')
  const [kreirajNapomena, setKreirajNapomena] = useState('')

  useEffect(() => {
    const adminParam = searchParams.get('admin')
    if (adminParam === 'dzoni') {
      setIsAdmin(true)
      localStorage.setItem('kalkulator_admin', 'true')
    } else {
      setIsAdmin(localStorage.getItem('kalkulator_admin') === 'true')
    }
    setIsLoaded(true)
  }, [searchParams])

  useEffect(() => {
    if (isLoaded && !isAdmin) {
      router.push('/')
    }
  }, [isAdmin, isLoaded, router])

  // --- Parametri hale ---
  const [width, setWidth] = useState(10)
  const [length, setLength] = useState(20)
  const [height, setHeight] = useState(4)
  const [padKrova, setPadKrova] = useState(2)
  const [pricePerKg, setPricePerKg] = useState(DEFAULT_CENA_PO_KG)
  const [cenaMaterijalaPoKg, setCenaMaterijalaPoKg] = useState(DEFAULT_CENA_MATERIJALA_PO_KG)
  const [projectName, setProjectName] = useState('')
  const [copiedNotification, setCopiedNotification] = useState(false)
  const [dimenzijeInput, setDimenzijeInput] = useState('')
  const [dimenzijeError, setDimenzijeError] = useState(null)
  const [dimenzijeConfirmed, setDimenzijeConfirmed] = useState(false)

  // --- Izbor profila ---
  const [selectedStubIndex, setSelectedStubIndex] = useState(0)
  const [binderNivo, setBinderNivo] = useState(0) // indeks varijante: 0 = standardna nosivost
  const [brojBindera, setBrojBindera] = useState(null) // null = predložena vrednost
  const [tipRoznjace, setTipRoznjace] = useState('60x40')
  const [ankerisanje, setAnkerisanje] = useState('bez') // 'bez' | 'sraf' | 'ploca'
  const [ukljuciOtpad, setUkljuciOtpad] = useState(true) // otpad stubova 4,5 i 5 m po nabavnoj ceni
  const [resetkeStrane, setResetkeStrane] = useState(0) // 0 = bez rešetki, 1 ili 2 duže strane
  const [brojResetkiPoStrani, setBrojResetkiPoStrani] = useState(null) // null = najkraće rešetke
  const [resetkeRucneOse, setResetkeRucneOse] = useState(null) // ručno: ose na kojima stoji stub; null = jednake rešetke
  const [resetkaVisina, setResetkaVisina] = useState(RESETKA_VISINA.podrazumevana) // cm
  const [resetkaNivo, setResetkaNivo] = useState(0)
  const [stubUzResetkeIndex, setStubUzResetkeIndex] = useState(null) // null = predlog (jedan jači od glavnog)

  // --- Kalkanski stubovi i letve za oblogu ---
  const [kalkani, setKalkani] = useState('bez') // 'bez' | 'pocetak' | 'kraj' | 'oba'
  const [brojKalkanskihPoStrani, setBrojKalkanskihPoStrani] = useState(null) // null = predlog
  const [stubKalkanIndex, setStubKalkanIndex] = useState(null) // null = predlog
  const [obloga, setObloga] = useState('bez') // 'bez' | 'panel' | 'lim'
  const [brojRedovaLetvi, setBrojRedovaLetvi] = useState(null) // null = predlog
  const [odmakLetvi, setOdmakLetvi] = useState(ODMAK_LETVI.podrazumevan) // cm
  const [cenaZategaPoKg, setCenaZategaPoKg] = useState(DEFAULT_CENA_ZATEGA_PO_KG)
  const [cenaLetviPoKg, setCenaLetviPoKg] = useState(DEFAULT_CENA_LETVI_PO_KG)
  const [tipLetve, setTipLetve] = useState(null) // null = predlog
  const [izmenePolja, setIzmenePolja] = useState({}) // ključ polja → zatvoreno (true/false)

  const [letveUCeni, setLetveUCeni] = useState(false)

  const [strehaStrane, setStrehaStrane] = useState('bez') // 'bez' | 'napred' | 'pozadi' | 'obe'
  const [strehaTip, setStrehaTip] = useState('uvuceni') // 'uvuceni' | 'pojas' | 'binder'
  const [strehaCm, setStrehaCm] = useState({ uvuceni: STREHA.uvuceni.podrazumevana, pojas: STREHA.pojas.podrazumevana, binder: STREHA.binder.podrazumevana })
  const [strehaNaStubovima, setStrehaNaStubovima] = useState(false) // binderić: red stubova na kraju strehe
  const [bindericIndex, setBindericIndex] = useState(0) // iz PROFILI_BINDERICA
  const [stubStreheIndex, setStubStreheIndex] = useState(null) // null = predlog
  const [imaZatege, setImaZatege] = useState(false)
  const [binderKraj, setBinderKraj] = useState(null) // dve vode: visina bindera na kraju u cm; null = predlog po širini
  const [binderTip, setBinderTip] = useState(null) // jedna voda: 'trougao' | 'paralelna'; null = po širini
  const [vezaBindera, setVezaBindera] = useState('strana') // paralelna rešetka: 'strana' (između stubova) | 'vrh' (na stubovima)
  const [stubVisiIndex, setStubVisiIndex] = useState(null) // viša strana uz paralelnu rešetku; null = predlog
  const [zategaTip, setZategaTip] = useState('fi16') // ključ iz TIPOVI_ZATEGA
  const [izmeneZatega, setIzmeneZatega] = useState({}) // ključ polja → X (true/false)

  // --- Statika i betonske stope ---
  const [podesavanjaStatike, setPodesavanjaStatike] = useState(POCETNA_PODESAVANJA)
  const [otvoren, setOtvoren] = useState(null) // koji je red u spisku otvoren
  // Statika je poseban ekran preko kalkulatora; dugme „nazad“ na telefonu ga zatvara
  const [analiza, setAnaliza] = useState(false)
  const [statikaKartica, setStatikaKartica] = useState('rezultat')
  const podesavanjaPanel = useRef(null)
  const skrol = useRef([0, 0])
  const otvoriStatiku = (kartica = 'rezultat') => {
    skrol.current = [window.scrollY, podesavanjaPanel.current?.scrollTop || 0]
    try { window.history.pushState({ ...window.history.state, statika: true }, '') } catch { /* bez istorije radi samo dugme na ekranu */ }
    setStatikaKartica(kartica)
    setAnaliza(true)
  }
  const zatvoriStatiku = () => { if (window.history.state?.statika) window.history.back(); else setAnaliza(false) }
  useEffect(() => {
    // Posle osvežavanja strane kreće se od kalkulatora, pa stara oznaka ne sme da ostane
    if (window.history.state?.statika) window.history.replaceState({ ...window.history.state, statika: false }, '')
    const nazad = () => setAnaliza(Boolean(window.history.state?.statika))
    window.addEventListener('popstate', nazad)
    return () => window.removeEventListener('popstate', nazad)
  }, [])
  const bilaAnaliza = useRef(false)
  useLayoutEffect(() => {
    if (analiza) {
      window.scrollTo(0, 0)
      // Iz betonskih stopa se dolazi pravo na izbor mesta
      if (statikaKartica === 'teret') requestAnimationFrame(() => document.getElementById('statika-teret')?.scrollIntoView({ block: 'start' }))
    } else if (bilaAnaliza.current) {
      window.scrollTo(0, skrol.current[0])
      if (podesavanjaPanel.current) podesavanjaPanel.current.scrollTop = skrol.current[1]
    }
    bilaAnaliza.current = analiza
  }, [analiza]) // eslint-disable-line react-hooks/exhaustive-deps -- samo pri otvaranju i zatvaranju
  const [montaza, setMontaza] = useState(false)
  const setMontazaIOtvori = (v) => { setMontaza(v); if (v) setOtvoren('montaza') }
  const [mestoAnalize, setMestoAnalize] = useState(null)
  const [mestoMontaze, setMestoMontaze] = useState(null)
  const akcijeRef = useRef(null)
  const [slikaStanje, setSlikaStanje] = useState(null)
  const slikaTajmer = useRef(null)
  const prijaviSliku = (stanje) => {
    setSlikaStanje(stanje)
    clearTimeout(slikaTajmer.current)
    if (stanje !== 'pravim') slikaTajmer.current = setTimeout(() => setSlikaStanje(null), stanje === 'greska' ? 5000 : 2200)
  }
  useEffect(() => { if (otvoren !== 'montaza') setMontaza(false) }, [otvoren])

  const promeniOblogu = (nova) => {
    if (nova === 'bez') setLetveUCeni(false)
    setObloga(nova)
    setBrojRedovaLetvi(null)
    setTipLetve(null)
  }

  const commitDimenzije = ({ length: newLength, width: newWidth, height: newHeight }) => {
    if (newLength !== length) {
      setBrojBindera(null)
      setBrojResetkiPoStrani(null)
    }
    if (newWidth !== width) {
      setBrojKalkanskihPoStrani(null)
      setBinderKraj(null)
    }
    if (newHeight !== height) setBrojRedovaLetvi(null)
    setLength(newLength)
    setWidth(newWidth)
    setHeight(newHeight)
    setDimenzijeConfirmed(true)
  }

  // --- Binderi ---
  const widthCategory = getWidthCategory(width)
  // Na jednu vodu preko 8 m trougaoni binder postaje previsok, pa se predlaže paralelna rešetka
  const paralelniBinderi = padKrova === 1 ? BINDERI_PARALELNI[widthCategory] : null
  const suggestedBinderTip = paralelniBinderi ? 'paralelna' : 'trougao'
  const paralelna = Boolean(paralelniBinderi) && (binderTip ?? suggestedBinderTip) === 'paralelna'
  const binderVarijante = (paralelna ? paralelniBinderi : BINDERI_PO_SIRINI[widthCategory]) || []
  // Rešetka zakačena sa strane: stub ide do gornjeg pojasa, pa je duži od svetle visine
  const saStrane = paralelna && vezaBindera === 'strana' && !(strehaStrane !== 'bez' && strehaTip === 'uvuceni')
  // Dodatne varijante (viši gornji pojas) nema svaka širina; bez njih se vraća na standardnu, a ne na najskuplju
  const binderIndex = binderNivo < binderVarijante.length ? binderNivo : binderNivo > 2 ? 0 : binderVarijante.length - 1
  // Široki binderi na dve vode ne idu u nulu na kraju: tamo su pojasevi najopterećeniji
  const biraKraj = padKrova === 2 && width >= KRAJ_BINDERA.odSirine
  const predlogKraja = width > KRAJ_BINDERA.odSirine ? KRAJ_BINDERA.predlog : 0
  const binderKrajCm = biraKraj ? binderKraj ?? predlogKraja : 0
  const sirovBinder = (v, kraj = binderKrajCm) => getBinderSaKrajem(getBinderSaDodatkom(v || null, paralelna && !saStrane ? POJAS_NA_VRHU_STUBA[widthCategory] : 0), width, kraj)
  const binderData = sirovBinder(binderVarijante[binderIndex])
  const dostupniBinderi = binderData?.profili || []
  const binderVisinaCm = paralelna ? binderData.visina : null
  const krajUkupnoCm = (kraj) => getVisinaNaKraju(getBinderMere(width, 2, dostupniBinderi, null, 0, kraj / 100))

  // --- Stubovi ---
  const dodatakStuba = saStrane ? binderVisinaCm / 100 - parseInt(dostupniBinderi[0].tip, 10) / 1000 / Math.cos((PAD_KROVA_STEPENI[1] * Math.PI) / 180) : 0
  const visinaNizih = height + dodatakStuba
  const stubDuzina = getStubLengthFromShedHeight(visinaNizih)
  const dostupniStubovi = getStuboviZaDuzinu(visinaNizih, STUBOVI_PO_DUZINI)
  const nizaPreko6 = visinaNizih > 6
  const selectedStub = dostupniStubovi[selectedStubIndex] || dostupniStubovi[0]
  const suggestedStubIndex = getSuggestedStubIndex(dostupniStubovi)

  // Kada se promeni visina hale, izaberi predloženi stub
  useEffect(() => {
    setSelectedStubIndex(getSuggestedStubIndex(STUBOVI_PO_DUZINI[stubDuzina] || []))
    setStubUzResetkeIndex(null)
    setStubKalkanIndex(null)
    setStubVisiIndex(null)
    setStubStreheIndex(null)
  }, [height, stubDuzina])

  const suggestedBrojBindera = getSuggestedBrojBindera(length)
  const finalBrojBindera = Math.max(2, brojBindera !== null ? brojBindera : suggestedBrojBindera)
  const razmakIzmedjuStubova = finalBrojBindera > 1 ? length / (finalBrojBindera - 1) : length

  // --- Rožnjače: predlog prati razmak između stubova ---
  const suggestedTipRoznjace = getSuggestedTipRoznjace(razmakIzmedjuStubova)
  useEffect(() => {
    setTipRoznjace(suggestedTipRoznjace)
  }, [suggestedTipRoznjace])
  const roznjacaData = ROZNJACE[tipRoznjace]?.['2.8'] || null

  // --- Ankerisanje ---
  const includeAnkerPloca = ankerisanje === 'ploca'
  const includeAnkerSraf = ankerisanje === 'sraf'
  const ankerPlocaCenaPoStubu = selectedStub ? ANKER_PLOCA_CENA[selectedStub.tip] || 0 : 0
  const ankerSrafData = selectedStub ? ANKER_SRAFO_CENA.find((item) => item.tip === selectedStub.tip) || null : null

  // --- Streha: uvučeni stubovi, produžen gornji pojas, ili poseban binderić sa strane ---
  const imaStrehu = strehaStrane !== 'bez'
  // Stubovi mogu da se uvuku dok između njih ne ostane najmanji razmak; da li binder to drži, pokazuje proračun
  const strehaMax = strehaTip === 'uvuceni' ? ((width - STREHA.uvuceni.izmedjuStubova) * 100) / (strehaStrane === 'obe' ? 2 : 1) : STREHA[strehaTip].max
  const strehaDuzina = Math.min(strehaCm[strehaTip], strehaMax) / 100
  const saBindericem = imaStrehu && strehaTip === 'binder'
  // Binderić se šrafi za stub, a na strani sa rešetkama nema stuba uz svaki binder
  const straneBezStubovaZaStrehu = saBindericem && getResetkeRaspored(finalBrojBindera, length, brojResetkiPoStrani, resetkeRucneOse).broj > 0
    ? [resetkeStrane > 0 && 'napred', resetkeStrane > 1 && 'pozadi'].filter(Boolean) : []
  const strehaPoStrani = (id, suprotna) => (strehaStrane === suprotna || straneBezStubovaZaStrehu.includes(id) ? 0 : strehaDuzina)
  const stuboviZaStrehu = [...STUBOVI_KALKAN_MANJI['3'], ...STUBOVI_PO_DUZINI['3']]
  const predlogStubaStrehe = stuboviZaStrehu.findIndex((x) => x.tip === '100x100')
  const strehaZa = ({ naStubovima, profil, stub }) => ({
    tip: strehaTip, napred: strehaPoStrani('napred', 'pozadi'), pozadi: strehaPoStrani('pozadi', 'napred'),
    ...(saBindericem ? { profili: PROFILI_BINDERICA[profil].profili, stub: naStubovima ? { tip: stuboviZaStrehu[stub].tip, debljina: stuboviZaStrehu[stub].debljina } : null } : {}),
  })
  const izborStrehe = { naStubovima: strehaNaStubovima, profil: bindericIndex, stub: stubStreheIndex ?? predlogStubaStrehe }
  const streha = imaStrehu ? strehaZa(izborStrehe) : null
  const sirinaZidova = getSirinaIzmedjuZidova(width, streha)
  const strehaGde = { napred: 'sa prednje strane', pozadi: 'sa zadnje strane', obe: 'sa obe duže strane' }[strehaStrane]
  const strehaM = String(strehaDuzina).replace('.', ',')
  const pojasBindera = dostupniBinderi[0]
  const donjiPojas = getDonjiPojas(dostupniBinderi)
  const posebanDonji = Boolean(donjiPojas) && donjiPojas !== pojasBindera
  const profiliBindera = !pojasBindera ? '' : posebanDonji
    ? `gornji pojas ${pojasBindera.tip} x ${pojasBindera.debljina}, donji pojas ${donjiPojas.tip} x ${donjiPojas.debljina}`
    : `${pojasBindera.tip} x ${pojasBindera.debljina}`
  const prepustPredugacak = imaStrehu && strehaTip === 'pojas' && pojasBindera
    && !izdrziPrepust(pojasBindera.tip, pojasBindera.debljina, strehaDuzina, razmakIzmedjuStubova)

  // --- Paralelna rešetka: stubovi na višoj (prednjoj) strani su duži za pad krova ---
  const katalogStubova = Object.fromEntries(Object.entries(STUBOVI_PO_DUZINI).map(([d, l]) => [d, [...(STUBOVI_KALKAN_MANJI[d] || []), ...l]]))
  const visine = paralelna ? getVisineParalelne({ width, height, streha, dodatak: dodatakStuba }) : null
  const stuboviVisi = paralelna ? getStuboviZaDuzinu(visine.visa, STUBOVI_PO_DUZINI) : []
  const suggestedStubVisiIndex = getSuggestedStubIndex(stuboviVisi)
  const stubVisiIdx = Math.min(stubVisiIndex ?? suggestedStubVisiIndex, Math.max(0, stuboviVisi.length - 1))
  const stubVisi = stuboviVisi[stubVisiIdx] || null
  const { visa: visinaVise, visaSvetla } = stubVisi
    ? getVisineParalelne({ width, height, streha, dodatak: dodatakStuba, profil: parseInt(stubVisi.tip, 10) / 1000 })
    : { visa: height, visaSvetla: height }
  const metriTekst = (v) => String(Math.round(v * 100) / 100).replace('.', ',')
  const visinaViseTekst = visinaVise.toFixed(2).replace('.', ',')

  // --- Rešetke: podela strane, i stubovi na njihovim krajevima (mogu biti jači) ---
  const resetkeOpcije = getResetkeOpcije(finalBrojBindera, length)
  // Rešetke su na prednjoj strani, pa uz paralelnu rešetku njihovi stubovi imaju visinu više strane
  const stuboviUzResetke = paralelna ? stuboviVisi : dostupniStubovi
  const glavniStubIndex = paralelna ? stubVisiIdx : dostupniStubovi[selectedStubIndex] ? selectedStubIndex : 0
  const suggestedStubUzResetkeIndex = getSuggestedStubUzResetkeIndex(stuboviUzResetke, glavniStubIndex)
  const stubUzResetkeIdx = Math.min(stubUzResetkeIndex ?? suggestedStubUzResetkeIndex, Math.max(0, stuboviUzResetke.length - 1))
  const stubUzResetke = stuboviUzResetke[stubUzResetkeIdx] || selectedStub
  const ankerSrafDataUzResetke = stubUzResetke ? ANKER_SRAFO_CENA.find((item) => item.tip === stubUzResetke.tip) || null : null

  // --- Kalkanski stubovi: između ugaonih stubova na početku i/ili kraju hale ---
  const suggestedBrojKalkanskih = getSuggestedBrojKalkanskih(sirinaZidova)
  const kalkanskihPoStrani = brojKalkanskihPoStrani ?? suggestedBrojKalkanskih
  const kalkanskihPocetak = kalkani === 'pocetak' || kalkani === 'oba' ? kalkanskihPoStrani : 0
  const kalkanskihKraj = kalkani === 'kraj' || kalkani === 'oba' ? kalkanskihPoStrani : 0
  const razmakKalkanskih = sirinaZidova / (kalkanskihPoStrani + 1)
  // Manji profili su na početku liste i biraju se ručno; predlog je i dalje među običnim stubovima
  // Uz paralelnu rešetku su razne visine: profil se bira prema najvišem, a svaki se računa po svojoj dužini
  const duzineKalkanskih = visine
    ? Array.from({ length: kalkanskihPoStrani }, (_, i) => visine.naKalkanu((i + 1) * razmakKalkanskih))
    : []
  const visinaKalkanskog = visine ? Math.max(...duzineKalkanskih) : height
  const stuboviKalkanVisina = visine ? getStuboviZaDuzinu(visinaKalkanskog, STUBOVI_PO_DUZINI) : dostupniStubovi
  const manjiKalkanski = (dostupniStubovi.length > 0 && (visine
    ? getStuboviZaDuzinu(visinaKalkanskog, STUBOVI_KALKAN_MANJI)
    : STUBOVI_KALKAN_MANJI[stubDuzina])) || []
  const stuboviZaKalkan = [...manjiKalkanski, ...stuboviKalkanVisina]
  const suggestedStubKalkanIndex = manjiKalkanski.length + getSuggestedStubKalkanIndex(stuboviKalkanVisina, visinaKalkanskog, razmakKalkanskih)
  const stubKalkanIdx = Math.min(stubKalkanIndex ?? suggestedStubKalkanIndex, Math.max(0, stuboviZaKalkan.length - 1))
  const stubKalkan = stuboviZaKalkan[stubKalkanIdx] || null
  const kalkanSlabZaVetar = stubKalkan && !izdrziVetar(stubKalkan.tip, stubKalkan.debljina, visinaKalkanskog, razmakKalkanskih)
  const ankerSrafDataKalkan = stubKalkan ? ANKER_SRAFO_CENA.find((item) => item.tip === stubKalkan.tip) || null : null

  // --- Letve za panel ili lim ---
  const imaLetve = obloga !== 'bez'
  const suggestedBrojRedova = imaLetve ? getSuggestedBrojRedova(height, obloga) : 0
  const brojRedova = brojRedovaLetvi ?? suggestedBrojRedova
  const resetkeRaspored = resetkeStrane > 0 ? getResetkeRaspored(finalBrojBindera, length, brojResetkiPoStrani, resetkeRucneOse) : null
  const ulazLetvi = imaLetve ? {
    length,
    width,
    height,
    padKrova,
    brojBindera: finalBrojBindera,
    brojRedova,
    odmak: odmakLetvi / 100,
    maxRazmak: OBLOGE[obloga].maxRazmak,
    resetkeStrane: resetkeRaspored?.broj > 0 ? resetkeStrane : 0,
    resetkeOse: resetkeRaspored?.oseStubova,
    kalkanskihPocetak,
    kalkanskihKraj,
    streha,
    binderVisinaCm,
    dodatakStuba,
    izmene: izmenePolja,
  } : null
  const letve = imaLetve ? getLetveRaspored(ulazLetvi) : null
  const suggestedTipLetve = letve ? getSuggestedTipLetve(Object.keys(ROZNJACE), letve.maxRaspon, letve.traka) : null
  const izabranaLetva = tipLetve ?? suggestedTipLetve
  const letvaData = izabranaLetva ? ROZNJACE[izabranaLetva]?.['2.8'] || null : null
  const kalkaniBezStubova = letve ? letve.predugackiZidovi.filter((z) => z.kalkan) : []
  const straneBezStubova = letve ? letve.predugackiZidovi.filter((z) => !z.kalkan) : []
  const dodajKalkanskeGdeTreba = () => {
    const treba = (id) => kalkaniBezStubova.some((z) => z.id === id)
    const pocetak = kalkanskihPocetak > 0 || treba('pocetak')
    const kraj = kalkanskihKraj > 0 || treba('kraj')
    setKalkani(pocetak && kraj ? 'oba' : pocetak ? 'pocetak' : 'kraj')
    setBrojKalkanskihPoStrani(null)
  }

  // --- Zatege u krst: ulaze u cenu po kilogramu ---
  const ulazZatega = {
    length,
    width,
    height,
    padKrova,
    brojBindera: finalBrojBindera,
    resetkeStrane: resetkeRaspored?.broj > 0 ? resetkeStrane : 0,
    resetkeOse: resetkeRaspored?.oseStubova,
    resetkaVisinaM: resetkaVisina / 100,
    kalkanskihPocetak,
    kalkanskihKraj,
    streha,
    binderVisinaCm,
    dodatakStuba,
    izmene: izmeneZatega,
  }
  const zatege = imaZatege ? getZategeRaspored(ulazZatega) : null
  // Dok tačna polja nisu izabrana, proračun ih ipak uzima po dužini hale, jer će ih biti; u cenu ne ulaze
  const zategePoDuzini = imaZatege ? null : getZategePoDuzini(ulazZatega)
  const zatega = TIPOVI_ZATEGA[zategaTip]
  // Polja koja su kod letvi ostavljena otvorena (vrata), a u njih je stavljen X
  const zategePrekoVrata = zatege && letve
    ? zatege.zidovi.flatMap((zid, z) =>
        letve.zidovi[z].brojIzabranih === 0
          ? []
          : zid.polja.flatMap((polje, i) => (polje.izabrano && !letve.zidovi[z].polja[i].izabrano ? [`${zid.naziv.toLowerCase()}, polje ${i + 1}`] : []))
      )
    : []

  const ulazCene = {
    length,
    width,
    padKrova,
    brojBindera: finalBrojBindera,
    stub: selectedStub,
    binder: binderData,
    roznjaca: roznjacaData,
    pricePerKg,
    cenaMaterijalaPoKg,
    ankerPlocaCena: ankerPlocaCenaPoStubu,
    ankerSrafData,
    includeAnkerPloca,
    includeAnkerSraf,
    ukljuciOtpad,
    resetka: RESETKE[resetkaNivo],
    resetkeStrane,
    brojResetkiPoStrani,
    resetkeRucneOse,
    resetkaVisinaCm: resetkaVisina,
    stubUzResetke,
    ankerPlocaCenaUzResetke: stubUzResetke ? ANKER_PLOCA_CENA[stubUzResetke.tip] || 0 : 0,
    ankerSrafDataUzResetke,
    brojKalkanskih: kalkanskihPocetak + kalkanskihKraj,
    stubKalkan,
    ankerPlocaCenaKalkan: stubKalkan ? ANKER_PLOCA_CENA[stubKalkan.tip] || 0 : 0,
    ankerSrafDataKalkan,
    letva: letvaData,
    letveMetara: letve?.ukupnoMetara || 0,
    cenaLetviPoKg,
    letveUCeni,
    zategeMetara: zatege?.ukupnoMetara || 0,
    zategaKgPoM: zatega.kgPoM,
    cenaZategaPoKg,
    streha,
    ...(paralelna && stubVisi ? {
      stubVisi,
      stubUzResetkeNizi: stubUzResetke ? getStubZaDuzinu(stubUzResetke, visinaNizih, katalogStubova) : null,
      stuboviKalkan: Array.from({ length: (kalkanskihPocetak > 0) + (kalkanskihKraj > 0) }, () => duzineKalkanskih.map((d) => getStubZaDuzinu(stubKalkan, d, katalogStubova))).flat(),
      ankerPoTipu: Object.fromEntries(Object.keys(ANKER_PLOCA_CENA).map((tip) => [tip, { ploca: ANKER_PLOCA_CENA[tip] || 0, sraf: ANKER_SRAFO_CENA.find((x) => x.tip === tip)?.cena || 0 }])),
    } : {}),
  }
  // Binderići: masa po komadu iz mera, a stub na kraju strehe po svojoj dužini
  const bindericiZa = (st, binder = binderData, kraj = binderKrajCm) => (st?.tip !== 'binder' ? [] : getBinderici({
    mere: getBinderMere(width, padKrova, binder.profili, binderVisinaCm ? binderVisinaCm / 100 : null, 0, kraj / 100), streha: st, purlinW: parseProfileM(tipRoznjace, [60, 40])[1], saStrane,
  }).map((d) => ({ ...d, stub: st.stub ? getStubZaDuzinu({ ploca: 10, ...stuboviZaStrehu.find((x) => x.tip === st.stub.tip && x.debljina === st.stub.debljina) }, height + d.visinaStuba, katalogStubova) : null })))
  const cenaBinderica = (lista) => ({ binderici: lista.map(({ masa, stub: s }) => ({ masa, stub: s, ankerPloca: s ? ANKER_PLOCA_CENA[s.tip] || 0 : 0, ankerSraf: s ? ANKER_SRAFO_CENA.find((x) => x.tip === s.tip)?.cena || 0 : 0 })) })
  const binderici = dostupniBinderi.length > 1 ? bindericiZa(streha) : []
  Object.assign(ulazCene, cenaBinderica(binderici))
  const calculations = izracunajKonstrukciju(ulazCene)
  const imaBinderice = calculations.brojBinderica > 0
  const cenaStrehe = imaBinderice ? calculations.ukupnaCenaPreZaokruzivanja - izracunajKonstrukciju({ ...ulazCene, streha: null, binderici: [] }).ukupnaCenaPreZaokruzivanja : 0
  const profilBinderica = `${PROFILI_BINDERICA[bindericIndex].profili[0].tip} x ${PROFILI_BINDERICA[bindericIndex].profili[0].debljina}`
  const ispodStreheM = imaBinderice ? Math.floor((height + Math.min(...binderici.map((d) => d.visinaIspod))) * 100 + 1e-6) / 100 : 0
  const cenaBezKraja = binderKrajCm > 0 ? izracunajKonstrukciju({ ...ulazCene, binder: sirovBinder(binderVarijante[binderIndex], 0) }).ukupnaCenaPreZaokruzivanja : 0
  const imaKalkanske = calculations.brojKalkanskih > 0
  const imaLetvi = calculations.letveMetara > 0
  const imaIzabranihZatega = zatege?.brojX > 0
  const zategeOpis = `${zatega.naziv} ${zatega.opis}`
  const letveKolicina = `${calculations.letveMetara} m · ${sBrojem(calculations.letveSipki, ['šipka', 'šipke', 'šipki'])} od 6 m · ${formatKg(calculations.ukupnaTezinaLetvi)} kg`
  const cenaPoDuzini = zategePoDuzini ? izracunajKonstrukciju({ ...ulazCene, zategeMetara: zategePoDuzini.raspored.ukupnoMetara }).ukupnaCenaPreZaokruzivanja - calculations.ukupnaCenaPreZaokruzivanja : 0
  const zategeInfo = {
    izabrane: imaZatege, cena: `${Math.round(cenaPoDuzini)} €`,
    dodaj: () => { setIzmeneZatega(zategePoDuzini.izmene); setImaZatege(true) },
  }
  const resetkaData = RESETKE[resetkaNivo]
  const otpadMetara = nizaPreko6 ? Math.ceil(visinaNizih / 3) * 3 - visinaNizih : 6 - parseFloat(stubDuzina)
  const imaStubovaUzResetke = calculations.brojStubovaUzResetke > 0
  const stubOpisKratko = (st) => (st ? `${st.tip} ${st.debljina}` : '')
  const stubOpis = (st) => (st ? `${st.tip} x ${st.debljina}` : '')
  const stubUzResetkeDrugaciji = imaStubovaUzResetke && stubUzResetke !== selectedStub
  const imaVisih = paralelna && calculations.straneSaResetkama === 0 // obični stubovi na višoj strani
  const resetkaKgPoM = calculations.ukupnaDuzinaResetki > 0 ? calculations.ukupnaTezinaResetki / calculations.ukupnaDuzinaResetki : 0
  const resetkeMaseOpis = () => {
    const vidjeno = new Map()
    calculations.resetkeDuzine.forEach((d, i) => vidjeno.set(formatM(Math.round(d * 100) / 100), calculations.resetkeMase[i]))
    return [...vidjeno.entries()].map(([d, m]) => `${d} m = ${m} kg`).join(', ')
  }

  // --- Statika: isti ulaz za 3D analizu i za betonske stope ---
  const profilStuba = (st) => (st ? { tip: st.tip, debljina: st.debljina } : null)
  const statikaUlaz = selectedStub && dostupniBinderi.length > 1 ? {
    length,
    width,
    height,
    padKrova,
    brojBindera: calculations.brojBindera,
    brojRoznjaca: calculations.brojRoznjacaPoBinderu,
    binderProfili: dostupniBinderi,
    stub: profilStuba(selectedStub),
    stubR: profilStuba(stubUzResetke),
    stubK: imaKalkanske ? profilStuba(stubKalkan) : null,
    roznjacaTip: tipRoznjace,
    resetkeStrane: calculations.straneSaResetkama,
    resetkeOse: calculations.resetkeOseStubova,
    resetkaProfili: resetkaData.profili,
    resetkaVisinaCm: resetkaVisina,
    kalkanskihPocetak,
    kalkanskihKraj,
    streha,
    binderVisinaCm,
    binderKrajCm,
    binderSaStrane: saStrane,
    plocaSpojaMm: paralelna ? null : PLOCA_SPOJA_MM,
    stubV: paralelna ? profilStuba(stubVisi) : null,
    letve,
    zatege: zatege || zategePoDuzini?.raspored || null,
    zategaTip,
    krov: obloga === 'lim' ? 'lim' : 'panel',
  } : null
  const statika = useStatika(statikaUlaz, podesavanjaStatike, analiza ? 120 : 600)

  // Šta se menja u ceni, u statici i u izboru kad se uzme i-ti profil glavnog stuba (uz njega idu niži stubovi i stubovi uz rešetke)
  const glavniStubovi = paralelna ? stuboviVisi : dostupniStubovi
  const glavniIndex = paralelna ? stubVisiIdx : dostupniStubovi.indexOf(selectedStub)
  const uzStub = (i) => {
    const st = glavniStubovi[i]
    const niziIndex = paralelna ? dostupniStubovi.findIndex((x) => x.tip === st.tip && x.debljina === st.debljina) : i
    const nizi = dostupniStubovi[niziIndex]
    if (!nizi) return null
    const uzResetke = calculations.straneSaResetkama > 0 ? stuboviUzResetke[Math.max(stubUzResetkeIdx, i)] : stubUzResetke
    return {
      nizi,
      cena: {
        stub: nizi, stubUzResetke: uzResetke,
        ankerPlocaCena: ANKER_PLOCA_CENA[nizi.tip] || 0,
        ankerSrafData: ANKER_SRAFO_CENA.find((x) => x.tip === nizi.tip) || null,
        ankerPlocaCenaUzResetke: ANKER_PLOCA_CENA[uzResetke.tip] || 0,
        ankerSrafDataUzResetke: ANKER_SRAFO_CENA.find((x) => x.tip === uzResetke.tip) || null,
        ...(paralelna ? { stubVisi: st, stubUzResetkeNizi: getStubZaDuzinu(uzResetke, visinaNizih, katalogStubova) } : {}),
      },
      ulaz: { stub: profilStuba(nizi), stubR: profilStuba(uzResetke), ...(paralelna ? { stubV: profilStuba(st) } : {}) },
      primeni: () => {
        setSelectedStubIndex(niziIndex)
        if (paralelna) setStubVisiIndex(i)
        if (calculations.straneSaResetkama > 0) setStubUzResetkeIndex(Math.max(stubUzResetkeIdx, i))
      },
    }
  }
  // Zatege koje su već tu, i još: krov = X u prvom polju krova (drži bindere da se ne prevrnu), dva = X i u poslednjem polju na dužim stranama
  const josZatega = ({ krov, dva }) => {
    const prazno = getZategeRaspored(ulazZatega)
    const izmene = { ...(zatege ? izmeneZatega : zategePoDuzini.izmene) }
    if (krov) izmene[prazno.krov.polja[0].kljuc] = true
    if (dva) for (const zid of prazno.zidovi.filter((z) => !z.kalkan)) {
      const uska = zid.polja.filter((p) => p.sirina < 1.5 * razmakIzmedjuStubova)
      if (uska.length) izmene[uska[uska.length - 1].kljuc] = true
    }
    return { raspored: getZategeRaspored({ ...ulazZatega, izmene }), primeni: () => { setIzmeneZatega(izmene); setImaZatege(true) } }
  }

  // Koji stub je dovoljan: svi profili za ovu visinu, i zatege koje vetar vode kroz krov do kalkana; uz svaki razlika u ceni
  const varijanteUlaz = analiza && statikaKartica === 'pojacanja' && statikaUlaz ? (() => {
    const cena = calculations.ukupnaCenaPreZaokruzivanja
    const lista = glavniStubovi.map((st, i) => {
      const uz = uzStub(i)
      return uz && {
        kljuc: `${st.tip}x${st.debljina}`, vrsta: 'stub', naziv: profilTekst(st), sadasnji: i === glavniIndex && uz.nizi === selectedStub, kandidati: [{
          opis: paralelna ? 'isti profil na nižoj i na višoj strani' : null,
          razlika: izracunajKonstrukciju({ ...ulazCene, ...uz.cena }).ukupnaCenaPreZaokruzivanja - cena,
          ulaz: { ...statikaUlaz, ...uz.ulaz }, primeni: uz.primeni,
        }],
      }
    }).filter(Boolean)
    if (!lista.some((v) => v.sadasnji)) {
      lista.unshift({
        kljuc: 'sadasnji', vrsta: 'stub', naziv: `${profilTekst(selectedStub)}${paralelna ? `, viši ${profilTekst(stubVisi)}` : ''}`, sadasnji: true, kandidati: [{ razlika: 0, ulaz: statikaUlaz }],
      })
    }
    // Zatege: ceo krov i krajnja polja oba kalkana, uz kalkanske stubove da X ne bude preširok
    const kal = Math.max(1, kalkanskihPoStrani)
    const brojPoljaKrova = finalBrojBindera - 1
    const izmenePune = { ...izmeneZatega }
    for (let i = 0; i < brojPoljaKrova; i++) izmenePune[`krov:${brojPoljaKrova}:${i}`] = true
    for (const id of ['pocetak', 'kraj']) for (const i of [0, kal]) izmenePune[`${id}:${kal + 1}:${i}`] = true
    const puneZatege = getZategeRaspored({ ...ulazZatega, kalkanskihPocetak: kal, kalkanskihKraj: kal, izmene: izmenePune })
    if (stubKalkan && !(zatege && zatege.brojX >= puneZatege.brojX)) {
      const letvePune = letve ? getLetveRaspored({ ...ulazLetvi, kalkanskihPocetak: kal, kalkanskihKraj: kal }) : null
      const dodaje = 2 * kal - kalkanskihPocetak - kalkanskihKraj
      lista.push({
        kljuc: 'zatege', vrsta: 'stub', zatege: true, naziv: 'Sadašnji stub + zatege svuda',
        // Uz zatege vetar nose i kalkanski stubovi, pa se uzima prvi profil koji prolazi
        kandidati: stuboviZaKalkan.map((sk, i) => ({ sk, i })).filter(({ i }) => i >= stubKalkanIdx).map(({ sk, i }) => ({
          opis: `X ${zatega.naziv} u svim poljima krova i u krajnjim poljima oba kalkana, ${dodaje > 0 ? `i kalkanski stubovi ${stubOpisKratko(sk)}, ${2 * kal} kom` : `kalkanski stubovi ${stubOpisKratko(sk)}`}`,
          razlika: izracunajKonstrukciju({
            ...ulazCene, zategeMetara: puneZatege.ukupnoMetara, brojKalkanskih: 2 * kal, stubKalkan: sk,
            ankerPlocaCenaKalkan: ANKER_PLOCA_CENA[sk.tip] || 0, ankerSrafDataKalkan: ANKER_SRAFO_CENA.find((x) => x.tip === sk.tip) || null,
            letveMetara: letvePune?.ukupnoMetara || 0,
            ...(ulazCene.stuboviKalkan ? { stuboviKalkan: [0, 1].flatMap(() => Array.from({ length: kal }, (_, j) => getStubZaDuzinu(sk, visine.naKalkanu(((j + 1) * sirinaZidova) / (kal + 1)), katalogStubova))) } : {}),
          }).ukupnaCenaPreZaokruzivanja - cena,
          ulaz: { ...statikaUlaz, zatege: puneZatege, letve: letvePune, kalkanskihPocetak: kal, kalkanskihKraj: kal, stubK: profilStuba(sk) },
          primeni: () => { setKalkani('oba'); setBrojKalkanskihPoStrani(kal); setStubKalkanIndex(i); setIzmeneZatega(izmenePune); setImaZatege(true) },
        })),
      })
    }
    // Koji binder je dovoljan. Paralelne rešetke menjaju i visinu stubova, pa se ovde porede samo trougaoni binderi.
    const binderi = paralelna ? [] : binderVarijante.map((v, i) => {
      const b = sirovBinder(v)
      const poseban = getDonjiPojas(b.profili) !== b.profili[0]
      return {
        kljuc: `binder${i}`, vrsta: 'binder', sadasnji: i === binderIndex,
        naziv: poseban ? `Gornji pojas ${profilTekst(b.profili[0])}` : `${v.nosivost}, ${profilTekst(b.profili[0])}`,
        kandidati: [{
          opis: `${poseban ? `donji ${profilTekst(getDonjiPojas(b.profili))}, ` : ''}ispuna ${profilTekst(b.profili[1])}, ${b.masa} kg`,
          razlika: izracunajKonstrukciju({ ...ulazCene, binder: b }).ukupnaCenaPreZaokruzivanja - cena,
          ulaz: { ...statikaUlaz, binderProfili: b.profili, brojRoznjaca: b.roznjace[padKrova] },
          primeni: () => setBinderNivo(i),
        }],
      }
    })
    const visiKraj = biraKraj ? KRAJ_BINDERA.opcije.find((v) => v > binderKrajCm) : null
    if (visiKraj) {
      const b = sirovBinder(binderVarijante[binderIndex], visiKraj)
      binderi.push({
        kljuc: `kraj${visiKraj}`, vrsta: 'binder', naziv: `Sadašnji binder, ${visiKraj} cm na kraju`,
        kandidati: [{
          opis: `ispuna ${profilTekst(b.profili[1])}, ${b.masa} kg`,
          razlika: izracunajKonstrukciju({ ...ulazCene, binder: b }).ukupnaCenaPreZaokruzivanja - cena,
          ulaz: { ...statikaUlaz, binderProfili: b.profili, binderKrajCm: visiKraj }, primeni: () => setBinderKraj(visiKraj),
        }],
      })
    }
    if (!statikaUlaz.zatege?.krov.brojIzabranih) {
      const { raspored: uKrovu, primeni } = josZatega({ krov: true })
      binderi.push({
        kljuc: 'krovneZatege', vrsta: 'binder', zatege: true, naziv: 'Sadašnji binder + X u krovu',
        kandidati: [{
          opis: `${zatega.naziv}, ${zatege ? 'samo prvo polje krova' : 'prvo polje krova i po dužini'}, ${uKrovu.ukupnoMetara - (zatege?.ukupnoMetara || 0)} m`,
          razlika: izracunajKonstrukciju({ ...ulazCene, zategeMetara: uKrovu.ukupnoMetara }).ukupnaCenaPreZaokruzivanja - cena,
          ulaz: { ...statikaUlaz, zatege: uKrovu }, primeni,
        }],
      })
      if (binderi.length === 1) binderi.unshift({ kljuc: 'sadasnjiBinder', vrsta: 'binder', sadasnji: true, naziv: `${binderData?.nosivost || 'Sadašnji binder'}`, kandidati: [{ razlika: 0, ulaz: statikaUlaz }] })
    }
    const roznjace = Object.keys(ROZNJACE).map((tip) => ({
      kljuc: `roznjaca${tip}`, vrsta: 'roznjaca', sadasnji: tip === tipRoznjace, naziv: profilTekst({ tip, debljina: '2.8' }),
      kandidati: [{
        razlika: izracunajKonstrukciju({ ...ulazCene, roznjaca: ROZNJACE[tip]['2.8'] }).ukupnaCenaPreZaokruzivanja - cena,
        ulaz: { ...statikaUlaz, roznjacaTip: tip }, primeni: () => setTipRoznjace(tip),
      }],
    }))
    return [...lista, ...binderi, ...roznjace]
  })() : null
  const rezultatiVarijanti = useVarijante(varijanteUlaz, podesavanjaStatike, statika.lib)

  // --- Tekst o nosivosti: za halu ispod propisa se traži šta ipak drži i koje pojačanje je dovoljno za propis ---
  const najveca = statika.rez ? statika.rez.tabela.map((t) => ({ naziv: t.naziv.toLowerCase(), udeo: najUdeo(t) })).sort((x, y) => y.udeo - x.udeo) : null
  const poPropisu = Boolean(najveca) && dovoljno(najveca[0].udeo)
  // Binderić bez stubova na kraju: propis ne ispunjava baš ono što on opterećuje
  const bindericPreslab = imaBinderice && !strehaNaStubovima && !statika.racuna && Boolean(statika.rez?.tabela.some((t) => ['stub', 'spoj', 'streha'].includes(t.grupa) && !dovoljno(najUdeo(t))))
  const sadasnjiIzbor = { stub: glavniIndex, kalkan: stubKalkanIdx, binder: binderIndex, kraj: binderKrajCm, xKrov: false, xDva: false, roznjaca: tipRoznjace, resetka: resetkaNivo, streha: imaBinderice ? izborStrehe : false }
  const primeniIzbor = (n) => {
    if (n.stub !== sadasnjiIzbor.stub) uzStub(n.stub).primeni()
    if (n.kalkan !== sadasnjiIzbor.kalkan) setStubKalkanIndex(n.kalkan)
    if (n.binder !== sadasnjiIzbor.binder) setBinderNivo(n.binder)
    if (n.kraj !== sadasnjiIzbor.kraj) setBinderKraj(n.kraj)
    if (n.xKrov || n.xDva) josZatega({ krov: n.xKrov, dva: n.xDva }).primeni()
    if (n.roznjaca !== sadasnjiIzbor.roznjaca) setTipRoznjace(n.roznjaca)
    if (n.resetka !== sadasnjiIzbor.resetka) setResetkaNivo(n.resetka)
    if (n.streha) { setStrehaNaStubovima(n.streha.naStubovima); setBindericIndex(n.streha.profil); setStubStreheIndex(n.streha.stub) }
  }
  const sklopZa = (n) => {
    const s = sadasnjiIzbor
    const [cene, ulaz, opis] = [{}, {}, []]
    const umesto = (naziv, novi, stari) => opis.push(`${naziv} ${novi} umesto ${stari}`)
    if (n.stub !== s.stub) {
      const uz = uzStub(n.stub)
      Object.assign(cene, uz.cena)
      Object.assign(ulaz, uz.ulaz)
      umesto('stubovi', stubOpis(glavniStubovi[n.stub]), stubOpis(glavniStubovi[s.stub]))
    }
    if (n.kalkan !== s.kalkan) {
      const sk = stuboviZaKalkan[n.kalkan]
      Object.assign(cene, {
        stubKalkan: sk, ankerPlocaCenaKalkan: ANKER_PLOCA_CENA[sk.tip] || 0, ankerSrafDataKalkan: ANKER_SRAFO_CENA.find((x) => x.tip === sk.tip) || null,
        ...(ulazCene.stuboviKalkan ? { stuboviKalkan: Array.from({ length: (kalkanskihPocetak > 0) + (kalkanskihKraj > 0) }, () => duzineKalkanskih.map((d) => getStubZaDuzinu(sk, d, katalogStubova))).flat() } : {}),
      })
      ulaz.stubK = profilStuba(sk)
      umesto('kalkanski stubovi', stubOpis(sk), stubOpis(stubKalkan))
    }
    if (n.binder !== s.binder || n.kraj !== s.kraj) {
      const b = sirovBinder(binderVarijante[n.binder], n.kraj)
      cene.binder = b
      Object.assign(ulaz, { binderProfili: b.profili, brojRoznjaca: b.roznjace[padKrova], binderKrajCm: n.kraj })
      if (n.binder !== s.binder) opis.push(`jači binderi, ${b.masa} kg umesto ${binderData.masa} kg po komadu`)
      if (n.kraj !== s.kraj) opis.push(`binderi na kraju visoki ${krajUkupnoCm(n.kraj)} cm umesto ${krajUkupnoCm(s.kraj)} cm`)
    }
    if (n.xKrov || n.xDva) {
      const { raspored } = josZatega({ krov: n.xKrov, dva: n.xDva })
      cene.zategeMetara = raspored.ukupnoMetara
      ulaz.zatege = raspored
      opis.push(`zatege u krst (X) ${[(n.xDva || !zatege) && `u ${n.xDva ? 'dva polja' : 'jednom polju'} po dužini`, n.xKrov && 'u krovu'].filter(Boolean).join(' i ')}${zatege ? '' : ', uračunate u cenu'}`)
    }
    if (n.roznjaca !== s.roznjaca) {
      cene.roznjaca = ROZNJACE[n.roznjaca]['2.8']
      ulaz.roznjacaTip = n.roznjaca
      umesto('rožnjače', n.roznjaca, s.roznjaca)
    }
    if (n.resetka !== s.resetka) {
      cene.resetka = RESETKE[n.resetka]
      ulaz.resetkaProfili = RESETKE[n.resetka].profili
      opis.push('jači rešetkasti nosači')
    }
    if (n.streha && JSON.stringify(n.streha) !== JSON.stringify(s.streha)) {
      const nova = strehaZa(n.streha)
      Object.assign(ulaz, { streha: nova })
      Object.assign(cene, { streha: nova }, cenaBinderica(bindericiZa(nova, cene.binder || binderData, n.kraj)))
      if (n.streha.naStubovima && !s.streha.naStubovima) opis.push(`stubovi ${stubOpis(nova.stub)} na kraju strehe`)
      else if (n.streha.stub !== s.streha.stub) umesto('stubovi strehe', stubOpis(nova.stub), stubOpis(streha.stub))
      if (n.streha.profil !== s.streha.profil) umesto('binderići strehe', stubOpis(nova.profili[0]), stubOpis(streha.profili[0]))
    }
    return { cena: izracunajKonstrukciju({ ...ulazCene, ...cene }).ukupnaCena, ulaz: { ...statikaUlaz, ...ulaz }, opis }
  }
  // Pojačava samo ono što u rezultatu ne prolazi; null kad za neki deo nema jačeg
  const jaciIzbor = (n, rez) => {
    const slabi = Object.fromEntries(rez.tabela.map((t) => [t.grupa, najUdeo(t)]).filter(([, udeo]) => !dovoljno(udeo)))
    const novi = { ...n }
    // Dugačak binderić bez svojih stubova savija stub hale; red stubova na kraju strehe to skida, i jeftiniji je od jačih stubova
    if (n.streha && !n.streha.naStubovima && (slabi.stub || slabi.streha)) return { ...n, streha: { ...n.streha, naStubovima: true } }
    // Podignut kraj bindera često reši i stub, jer tek tada binder može da ga pridrži preko ploča; zato se proba prvi
    if (biraKraj && !n.kraj && (slabi.stub || slabi.ispuna || slabi.donji)) return { ...n, kraj: KRAJ_BINDERA.predlog }
    // Rožnjaču za dlaku ispod granice opterećuju zatege iz jednog polja, pa je drugo polje jeftinije od jače rožnjače
    if (slabi.roznjaca < 1.03 / TRAZENI_FAKTOR && !n.xDva) { novi.xDva = true; delete slabi.roznjaca }
    for (const [grupa, udeo] of Object.entries(slabi)) {
      // Jači stub ima i širu ploču, a uz njega spoj manje pomaže, pa rešava i spoj
      if (grupa === 'stub' || grupa === 'spoj') novi.stub = jaciStub(glavniStubovi, n.stub, udeo, (i) => uzStub(i))
      else if (grupa === 'kalkanski') novi.kalkan = jaciStub(stuboviZaKalkan, n.kalkan, udeo)
      else if (grupa === 'roznjaca') novi.roznjaca = Object.keys(ROZNJACE).find((tip, i, svi) => i > svi.indexOf(n.roznjaca) && ROZNJACE[tip]['2.8']) ?? null
      else if (grupa === 'resetka') novi.resetka = n.resetka + 1 < RESETKE.length ? n.resetka + 1 : null
      else if (grupa === 'zatega' && !n.xDva) novi.xDva = true
      else if (grupa === 'streha') novi.streha = n.streha.profil + 1 < PROFILI_BINDERICA.length ? { ...(novi.streha || n.streha), profil: n.streha.profil + 1 } : null
      else if (grupa === 'stubStrehe') novi.streha = n.streha.stub + 1 < stuboviZaStrehu.length ? { ...(novi.streha || n.streha), stub: n.streha.stub + 1 } : null
      else if (!['gornji', 'donji', 'ispuna'].includes(grupa)) return null
    }
    if (slabi.gornji || slabi.donji || slabi.ispuna) {
      if (slabi.gornji && !rez.prevrtanje.krovneZatege && rez.prevrtanje.alfa < 3) novi.xKrov = true
      else if (biraKraj && !n.kraj) novi.kraj = KRAJ_BINDERA.predlog
      else if (paralelna) return null
      else {
        const mase = binderVarijante.map((v, i) => ({ i, masa: sirovBinder(v, n.kraj).masa }))
        novi.binder = mase.filter((m) => m.masa > mase[n.binder].masa).sort((x, y) => x.masa - y.masa)[0]?.i ?? null
      }
    }
    return Object.values(novi).includes(null) || JSON.stringify(novi) === JSON.stringify(n) ? null : novi
  }
  const nosivostPlan = otvoren === 'nosivost' && !statika.racuna && statika.rez?.kontrole.ok && !poPropisu
    ? { rez: statika.rez, izbor: sadasnjiIzbor, cene: [calculations.ukupnaCena, pricePerKg], sklop: sklopZa, jaci: jaciIzbor } : null
  const nalazNosivosti = useNosivost(nosivostPlan, podesavanjaStatike, statika.lib)

  // Funkcija za eksport u PDF
  const exportToPDF = () => {
    const doc = new jsPDF()
    let yPos = 20

    doc.setFontSize(20)
    doc.setFont('helvetica', 'bold')
    doc.text('Kalkulator hale - Izveštaj', 105, yPos, { align: 'center' })
    yPos += 10

    if (projectName.trim()) {
      doc.setFontSize(14)
      doc.setFont('helvetica', 'bold')
      doc.text(projectName.trim(), 105, yPos, { align: 'center' })
      yPos += 10
    }

    doc.setFontSize(10)
    doc.setFont('helvetica', 'normal')
    doc.text(`Datum: ${new Date().toLocaleDateString('sr-RS')}`, 105, yPos, { align: 'center' })
    yPos += 15

    // Parametri hale
    doc.setFontSize(14)
    doc.setFont('helvetica', 'bold')
    doc.text('Parametri hale', 20, yPos)
    yPos += 8
    doc.setFontSize(10)
    doc.setFont('helvetica', 'normal')
    doc.text(`Širina: ${width}m`, 20, yPos)
    doc.text(`Dužina: ${length}m`, 20, yPos + 5)
    doc.text(`Visina: ${height}m`, 20, yPos + 10)
    doc.text(`Pad krova: ${padKrova === 1 ? 'Jedna voda' : 'Dve vode'}`, 20, yPos + 15)
    doc.text(`Cena po kg: ${pricePerKg} €/kg`, 20, yPos + 20)
    doc.text(`Cena materijala po kg: ${cenaMaterijalaPoKg} €/kg`, 20, yPos + 25)
    yPos += 35

    // Stubovi
    doc.setFontSize(14)
    doc.setFont('helvetica', 'bold')
    doc.text('Stubovi', 20, yPos)
    yPos += 8
    doc.setFontSize(10)
    doc.setFont('helvetica', 'normal')
    if (selectedStub) {
      doc.text(`Tip: ${selectedStub.tip} x ${selectedStub.debljina}`, 20, yPos)
      doc.text(`Dužina stuba: ${stubDuzina}m${imaVisih ? `; visi stubovi ${stubOpis(stubVisi)}, ${visinaVise.toFixed(2)}m` : ''}`, 20, yPos + 5)
      doc.text(`Težina po stubu: ${calculations.tezinaStuba}kg`, 20, yPos + 10)
      doc.text(`Ukupna težina stubova: ${calculations.ukupnaTezinaStubova.toFixed(2)}kg`, 20, yPos + 15)
      doc.text(
        imaStubovaUzResetke
          ? `Broj stubova: ${calculations.brojStubova} (${calculations.brojStubovaUzResetke} uz rešetke: ${stubOpis(stubUzResetke)}, ${calculations.tezinaStubaUzResetke}kg)`
          : `Broj stubova: ${calculations.brojStubova}`,
        20,
        yPos + 20
      )
      doc.text(`Cena ploce: ${calculations.cenaPloca}€`, 20, yPos + 25)
      let currentYPos = yPos + 30
      if (includeAnkerPloca && calculations.ankerPlocaCena > 0) {
        doc.text(`Anker ploča (${selectedStub.tip}): ${calculations.ankerPlocaCena}€ po komadu`, 20, currentYPos)
        doc.text(`Ukupna cena anker ploča: ${calculations.ukupnaCenaAnkerPloca.toFixed(2)}€`, 20, currentYPos + 5)
        currentYPos += 10
      }
      if (includeAnkerSraf && calculations.ankerSrafCena > 0 && calculations.ankerSrafData) {
        doc.text(`Anker šrafovi (${selectedStub.tip}): ${calculations.ankerSrafCena}€ po komadu`, 20, currentYPos)
        doc.text(`Opis: ${formatAnkerSrafOpis(calculations.ankerSrafData)}`, 20, currentYPos + 5)
        doc.text(`Ukupna cena anker šrafova: ${calculations.ukupnaCenaAnkerSraf.toFixed(2)}€`, 20, currentYPos + 10)
        currentYPos += 15
      }
      doc.text(`Ukupna cena stubova: ${calculations.ukupnaCenaStubova.toFixed(2)}€`, 20, currentYPos)
    }
    yPos += 35

    // Binderi
    doc.setFontSize(14)
    doc.setFont('helvetica', 'bold')
    doc.text('Binderi', 20, yPos)
    yPos += 8
    doc.setFontSize(10)
    doc.setFont('helvetica', 'normal')
    if (binderData) {
      doc.text(`Tip: ${posebanDonji ? profiliBindera : `${binderData.nosivost} nosivost`}${paralelna ? `, paralelna resetka ${binderVisinaCm} cm` : ''}${binderKrajCm > 0 ? `, na kraju visok ${krajUkupnoCm(binderKrajCm)} cm` : ''}`, 20, yPos)
      yPos += 5
      doc.text(`Masa bindera: ${calculations.tezinaBindera}kg`, 20, yPos)
      doc.text(`Broj bindera: ${calculations.brojBindera}`, 20, yPos + 5)
      doc.text(`Broj roznjaca po binderu: ${calculations.brojRoznjacaPoBinderu} kom`, 20, yPos + 10)
      doc.text(`Ukupna težina bindera: ${calculations.ukupnaTezinaBindera.toFixed(2)}kg`, 20, yPos + 15)
      doc.text(`Ukupna cena bindera: ${calculations.ukupnaCenaBindera.toFixed(2)}€`, 20, yPos + 20)
      yPos += 25
      doc.text('Profili:', 20, yPos)
      yPos += 5
      dostupniBinderi.forEach((binder) => {
        doc.text(`  • ${binder.tip} x ${binder.debljina} - ${binder.duzina}m`, 20, yPos)
        yPos += 5
      })
    }
    yPos += 10

    // Rožnjače
    doc.setFontSize(14)
    doc.setFont('helvetica', 'bold')
    doc.text('Roznjace', 20, yPos)
    yPos += 8
    doc.setFontSize(10)
    doc.setFont('helvetica', 'normal')
    doc.text(`Tip: ${tipRoznjace} x 2.8mm`, 20, yPos)
    doc.text(`Masa po komadu: ${calculations.tezinaRoznjace}kg`, 20, yPos + 5)
    doc.text(`Ukupan broj: ${calculations.ukupanBrojRoznjaca} kom`, 20, yPos + 10)
    doc.text(`Ukupna težina: ${calculations.ukupnaTezinaRoznjaca.toFixed(2)}kg`, 20, yPos + 15)
    doc.text(`Cena po metru: ${calculations.cenaRoznjace}€`, 20, yPos + 20)
    doc.text(`Ukupna cena roznjaca: ${calculations.ukupnaCenaRoznjaca.toFixed(2)}€`, 20, yPos + 25)
    yPos += 30

    if (calculations.brojResetki > 0) {
      if (yPos > 235) {
        doc.addPage()
        yPos = 20
      }
      doc.setFontSize(14)
      doc.setFont('helvetica', 'bold')
      doc.text('Resetkasti nosaci', 20, yPos)
      yPos += 8
      doc.setFontSize(10)
      doc.setFont('helvetica', 'normal')
      doc.text(`Tip: ${resetkaData.nosivost} nosivost (${resetkaData.profili.map((p) => `${p.tip} x ${p.debljina}`).join(' + ')})`, 20, yPos)
      doc.text(`Komada: ${opisResetki(calculations.resetkeDuzine, calculations.straneSaResetkama)}`, 20, yPos + 5)
      doc.text(`Visina: ${resetkaVisina} cm · mase: ${resetkeMaseOpis()}`, 20, yPos + 10)
      doc.text(`Ukupna težina: ${calculations.ukupnaTezinaResetki.toFixed(2)}kg`, 20, yPos + 15)
      doc.text(`Ukupna cena resetki: ${calculations.ukupnaCenaResetki.toFixed(2)}€`, 20, yPos + 20)
      yPos += 30
    }
    const pdfOdeljak = (naslov, redovi) => {
      if (yPos > 255) {
        doc.addPage()
        yPos = 20
      }
      doc.setFontSize(14)
      doc.setFont('helvetica', 'bold')
      doc.text(naslov, 20, yPos)
      yPos += 8
      doc.setFontSize(10)
      doc.setFont('helvetica', 'normal')
      redovi.forEach((red, i) => doc.text(red, 20, yPos + i * 5))
      yPos += redovi.length * 5 + 5
    }
    if (imaStrehu) {
      pdfOdeljak('Streha', [
        `${saBindericem ? 'Poseban binder sa strane' : strehaTip === 'uvuceni' ? 'Uvuceni stubovi' : 'Produzen gornji pojas'}: ${strehaM} m, ${strehaGde}`,
        strehaTip === 'uvuceni' ? `Sirina izmedju stubova (spolja): ${formatM(sirinaZidova)} m` : `Dodatnih roznjaca: ${calculations.dodatneRoznjace}`,
        ...(imaBinderice ? [
          `Binderi strehe: ${profilBinderica}, ${calculations.brojBinderica} kom, ${calculations.ukupnaTezinaBinderica.toFixed(2)}kg, ${calculations.ukupnaCenaBinderica.toFixed(2)}€`,
          ...(streha.stub ? [`Stubovi na kraju strehe: ${stubOpis(streha.stub)}, ${calculations.brojStubovaStrehe} kom, ${calculations.ukupnaTezinaStubovaStrehe.toFixed(2)}kg, ${calculations.ukupnaCenaStubovaStrehe.toFixed(2)}€`] : []),
        ] : []),
      ])
    }
    if (imaKalkanske) {
      pdfOdeljak('Kalkanski stubovi', [
        `Tip: ${stubOpis(stubKalkan)}, ${calculations.brojKalkanskih} kom`,
        `Ukupna težina: ${calculations.ukupnaTezinaKalkanskih.toFixed(2)}kg`,
        `Ukupna cena: ${calculations.ukupnaCenaKalkanskih.toFixed(2)}€`,
      ])
    }
    if (imaIzabranihZatega) {
      pdfOdeljak('Zatege u krst', [
        `Tip: ${zategeOpis.replace('Ø', 'fi ').replace('š', 's')}, ${zatege.brojZatega} kom, ukupno ${zatege.ukupnoMetara} m`,
        `Ukupna težina: ${calculations.ukupnaTezinaZatega.toFixed(2)}kg`,
        `Ukupna cena: ${calculations.ukupnaCenaZatega.toFixed(2)}€`,
      ])
    }
    if (imaLetvi) {
      pdfOdeljak(`Letve za ${OBLOGE[obloga].naziv}`, [
        `Tip: ${izabranaLetva} x 2.8mm, redova: ${brojRedova}, ukupno ${calculations.letveMetara} m`,
        `Ukupna težina: ${calculations.ukupnaTezinaLetvi.toFixed(2)}kg`,
        letveUCeni ? `Ukupna cena: ${calculations.ukupnaCenaLetvi.toFixed(2)}€` : 'Nisu uracunate u cenu',
      ])
    }
    if (yPos > 280) {
      doc.addPage()
      yPos = 20
    }

    doc.setFontSize(16)
    doc.setFont('helvetica', 'bold')
    doc.text(`UKUPNA CENA: ${calculations.ukupnaCena.toFixed(2)}€`, 105, yPos, { align: 'center' })

    const dateStr = new Date().toISOString().split('T')[0]
    const namePart = projectName.trim() ? `_${projectName.trim().replace(/[^a-zA-Z0-9]/g, '_')}` : ''
    doc.save(`Kalkulator_hale${namePart}_${dateStr}.pdf`)
  }

  // Tekst ponude za email / poruku (isti tekst se prikazuje i u pregledu)
  const formatPonudaForEmail = () => {
    let ponudaText = ''

    ponudaText += `Cena konstrukcije ${length}m x ${width}m x ${height}m na ${padKrova === 1 ? 'jednu vodu' : 'dve vode'} je: ${formatPrice(calculations.ukupnaCena)}€`
    ponudaText += '.\n\n'

    ponudaText += 'Profili za konstrukciju:\n'
    if (selectedStub) {
      ponudaText += `Stubovi: ${stubOpis(selectedStub)}\n`
      if (imaVisih) ponudaText += `Viši stubovi: ${stubOpis(stubVisi)}\n`
      if (stubUzResetkeDrugaciji) ponudaText += `Stubovi uz rešetke: ${stubOpis(stubUzResetke)}\n`
    }
    if (dostupniBinderi.length > 0) {
      ponudaText += `Binderi: ${profiliBindera}${paralelna ? `, paralelna rešetka visine ${binderVisinaCm} cm` : ''}${binderKrajCm > 0 ? `, na kraju visoki ${krajUkupnoCm(binderKrajCm)} cm` : ''}\n`
    }
    if (imaBinderice) {
      ponudaText += `Binderi strehe: ${profilBinderica}\n`
      if (streha.stub) ponudaText += `Stubovi strehe: ${stubOpis(streha.stub)}\n`
    }
    if (roznjacaData) {
      ponudaText += `Rožnjače: ${tipRoznjace} x 2.8mm\n`
    }
    if (calculations.brojResetki > 0) {
      ponudaText += `Rešetkasti nosači: ${resetkaData.profili[0].tip} x ${resetkaData.profili[0].debljina}, visina ${resetkaVisina} cm\n`
    }
    if (imaKalkanske) ponudaText += `Kalkanski stubovi: ${stubOpis(stubKalkan)}\n`
    if (imaIzabranihZatega) ponudaText += `Zatege: ${zategeOpis}\n`
    if (imaLetvi && letveUCeni) ponudaText += `Letve za ${OBLOGE[obloga].naziv}: ${izabranaLetva} x 2.8mm\n`

    const stuboviTekst = sBrojem(calculations.brojStubova, ['stub', 'stuba', 'stubova'])
    const binderiTekst = sBrojem(calculations.brojBindera, ['binder', 'bindera', 'bindera'])
    ponudaText += calculations.brojResetki > 0
      ? `\nUkupno ima ${stuboviTekst}, ${binderiTekst} i ${sBrojem(calculations.brojResetki, ['rešetkasti nosač', 'rešetkasta nosača', 'rešetkastih nosača'])} (${opisResetki(calculations.resetkeDuzine, calculations.straneSaResetkama)}).\n\n`
      : `\nUkupno ima ${stuboviTekst} i ${binderiTekst}.\n\n`

    if (paralelna) ponudaText += `Visina ispod rešetke je ${metriTekst(height)} m na nižoj i ${metriTekst(visaSvetla)} m na višoj strani.\n\n`

    if (imaStrehu) {
      ponudaText += strehaTip === 'uvuceni'
        ? `Streha je ${strehaM} m ${strehaGde}, ispod krova: stubovi su uvučeni, pa je zatvoreni deo širok ${formatM(sirinaZidova).replace('.', ',')} m.\n\n`
        : saBindericem
          ? `Krov ima strehu od ${strehaM} m ${strehaGde}, preko navedene širine hale. ${calculations.brojBinderica === 1 ? 'Nosi' : 'Nose'} je ${sBrojem(calculations.brojBinderica, ['poseban manji binder', 'posebna manja bindera', 'posebnih manjih bindera'])}, koji se šrafovima kače na stubove hale${streha.stub ? `, i ${sBrojem(calculations.brojStubovaStrehe, ['stub', 'stuba', 'stubova'])} na kraju strehe` : ', bez dodatnih stubova'}. Visina ispod strehe je ${metriTekst(ispodStreheM)} m.\n\n`
          : `Krov ima strehu od ${strehaM} m ${strehaGde}, preko navedene širine hale.\n\n`
    }
    if (imaKalkanske) {
      const gde = kalkani === 'oba' ? `(po ${kalkanskihPoStrani} na početku i na kraju hale)` : kalkani === 'pocetak' ? 'na početku hale' : 'na kraju hale'
      ponudaText += `Uz to ${calculations.brojKalkanskih === 1 ? 'ide' : 'idu'} i ${sBrojem(calculations.brojKalkanskih, ['kalkanski stub', 'kalkanska stuba', 'kalkanskih stubova'])} ${gde}.\n\n`
    }
    if (imaIzabranihZatega) ponudaText += `Za ukrućenje ${zatege.brojX % 10 === 1 && zatege.brojX % 100 !== 11 ? 'ide' : 'idu'} i zatege u krst (X), ukupno ${zatege.brojZatega} kom.\n\n`
    if (imaLetvi && letveUCeni) {
      const otvorena = opisOtvorenihPolja(letve.zidovi)
      ponudaText += `Na zidovima su letve za postavljanje ${obloga === 'panel' ? 'panela' : 'lima'}, u ${sBrojem(brojRedova, ['red', 'reda', 'redova'])} po visini.${otvorena ? ` Otvoreno ostaje: ${otvorena}.` : ''} ${obloga === 'panel' ? 'Paneli nisu uključeni' : 'Lim nije uključen'} u cenu.\n\n`
    }

    ponudaText += 'Stubovi i binderi se spajaju šrafovima, dok se rožnjače vare za L-profile koji su postavljeni na bindere.\n\n'

    const srafOpisi = [...new Set([
      formatAnkerSrafOpis(calculations.ankerSrafData),
      ...(imaStubovaUzResetke ? [formatAnkerSrafOpis(ankerSrafDataUzResetke)] : []),
      ...(imaKalkanske ? [formatAnkerSrafOpis(ankerSrafDataKalkan)] : []),
    ])]
    const ankeriDeo = includeAnkerSraf
      ? `anker šrafovi za beton (${srafOpisi.join(' i ')})`
      : includeAnkerPloca
        ? `anker ploče za betoniranje (${ANKER_PLOCA_OPIS})`
        : ''
    ponudaText += 'Uz konstrukciju dolazi crtež sa dimenzijama i uputstvo za montažu, tako da je možete jednostavno sami sklopiti.\n\n'
    if (ankeriDeo) ponudaText += `U isporuku ulaze i ${ankeriDeo}.\n\n`

    ponudaText += 'Kompletna konstrukcija je zaštićena i ofarbana u dve ruke osnovnom antikorozivnom farbom.\n\n'

    ponudaText += 'Prevoz i montaža nisu uključeni u cenu.\nMontažu ne radimo, ali po potrebi možemo organizovati prevoz.\n\n'
    ponudaText += `Naša proizvodnja je u Čačku\n\n${MAPS_LINK}`

    return ponudaText
  }

  // sta: 'ponuda' ili 'nosivost', da se zna koje dugme piše „Kopirano“
  const kopirajTekst = async (sta, ponudaText) => {
    const showCopied = () => {
      setCopiedNotification(sta)
      setTimeout(() => setCopiedNotification(false), 2000)
    }
    try {
      await navigator.clipboard.writeText(ponudaText)
      showCopied()
    } catch (err) {
      console.error('Greška pri kopiranju:', err)
      // Fallback za starije pretraživače
      const textArea = document.createElement('textarea')
      textArea.value = ponudaText
      textArea.style.position = 'fixed'
      textArea.style.opacity = '0'
      document.body.appendChild(textArea)
      textArea.select()
      try {
        document.execCommand('copy')
        showCopied()
      } catch (fallbackErr) {
        console.error('Greška pri kopiranju (fallback):', fallbackErr)
      }
      document.body.removeChild(textArea)
    }
  }

  const resetKreirajForm = () => {
    setShowKreirajModal(false)
    setKreirajNaziv('')
    setKreirajRok('')
    setKreirajDatumPocetka(danasISO())
    setKreirajMobil('')
    setKreirajNapomena('')
  }

  const kreirajProjekatIzKalkulatora = async (e) => {
    e.preventDefault()
    const slika3D = (await capture3DRef.current?.()) || null
    const detalji = {
      dimenzije: { length, width, height },
      padKrova: padKrova === 1 ? 'jedna voda' : 'dve vode',
      brojStubova: calculations.brojStubova,
      brojBindera: calculations.brojBindera,
      ukupanBrojRoznjaca: calculations.ukupanBrojRoznjaca,
      tipStubova: selectedStub ? `${selectedStub.tip} x ${selectedStub.debljina}${imaVisih ? `, viši ${stubOpis(stubVisi)}` : ''}` : null,
      tipBindera: dostupniBinderi.length > 0 ? `${profiliBindera}${paralelna ? `, paralelna rešetka ${binderVisinaCm} cm, ispod rešetke ${metriTekst(height)} i ${metriTekst(visaSvetla)} m` : ''}${binderKrajCm > 0 ? `, na kraju visok ${krajUkupnoCm(binderKrajCm)} cm (${binderKrajCm} cm između pojaseva)` : ''}` : null,
      tipRoznjaca: tipRoznjace ? `${tipRoznjace} x 2.8mm` : null,
      ukupnaTezina: calculations.ukupnaTezina,
      ukupnaTezinaStubova: calculations.ukupnaTezinaStubova,
      ukupnaTezinaBindera: calculations.ukupnaTezinaBindera,
      ukupnaTezinaRoznjaca: calculations.ukupnaTezinaRoznjaca,
      ukupnaCena: calculations.ukupnaCena,
      cenaPoMetru: calculations.cenaPoMetru,
      cenaStubova: calculations.ukupnaCenaStubova,
      cenaBindera: calculations.ukupnaCenaBindera,
      cenaRoznjaca: calculations.ukupnaCenaRoznjaca,
      includeAnkerPloca,
      includeAnkerSraf,
      ukupnaCenaAnkerPloca: calculations.ukupnaCenaAnkerPloca,
      ukupnaCenaAnkerSraf: calculations.ukupnaCenaAnkerSraf,
      ukljuciOtpad,
      brojResetki: calculations.brojResetki,
      resetke: calculations.brojResetki > 0 ? opisResetki(calculations.resetkeDuzine, calculations.straneSaResetkama) : null,
      tipResetki: calculations.brojResetki > 0 ? `${resetkaData.profili[0].tip} x ${resetkaData.profili[0].debljina}, visina ${resetkaVisina} cm` : null,
      visinaResetkeCm: calculations.brojResetki > 0 ? resetkaVisina : null,
      brojStubovaUzResetke: calculations.brojStubovaUzResetke,
      tipStubovaUzResetke: imaStubovaUzResetke ? stubOpis(stubUzResetke) : null,
      cenaResetki: calculations.ukupnaCenaResetki,
      ukupnaTezinaResetki: calculations.ukupnaTezinaResetki,
      streha: imaStrehu ? `${saBindericem ? 'binderić sa strane' : strehaTip === 'uvuceni' ? 'uvučeni stubovi' : 'produžen gornji pojas'} ${strehaM} m, ${strehaGde}${imaBinderice ? `, ${calculations.brojBinderica} kom ${profilBinderica}${streha.stub ? `, stubovi na kraju ${calculations.brojStubovaStrehe} kom ${stubOpis(streha.stub)}` : ''}` : ''}` : null,
      brojKalkanskih: calculations.brojKalkanskih,
      kalkanski: imaKalkanske ? { pocetak: kalkanskihPocetak, kraj: kalkanskihKraj, tip: stubOpis(stubKalkan) } : null,
      cenaKalkanskih: calculations.ukupnaCenaKalkanskih,
      ukupnaTezinaKalkanskih: calculations.ukupnaTezinaKalkanskih,
      letve: imaLetvi
        ? {
            obloga: OBLOGE[obloga].naziv,
            tip: `${izabranaLetva} x 2.8mm`,
            redova: brojRedova,
            metara: calculations.letveMetara,
            sipki: calculations.letveSipki,
            uCeni: letveUCeni,
            otvorenaPolja: opisOtvorenihPolja(letve.zidovi) || null,
          }
        : null,
      zatege: zatege?.brojX > 0 ? { profil: `${zatega.naziv} ${zatega.opis}`, brojX: zatege.brojX, komada: zatege.brojZatega, metara: zatege.ukupnoMetara, uCeni: true, cena: calculations.ukupnaCenaZatega, tezina: calculations.ukupnaTezinaZatega } : null,
      cenaLetvi: calculations.ukupnaCenaLetvi,
      ukupnaTezinaLetvi: calculations.ukupnaTezinaLetvi,
    }
    const novi = {
      id: crypto.randomUUID(),
      naziv: kreirajNaziv.trim() || 'Projekat iz kalkulatora',
      dimenzije: `${length} x ${width} x ${height}`,
      napomena: kreirajNapomena.trim() || null,
      mobil: kreirajMobil.trim() || null,
      datumPocetka: kreirajDatumPocetka || null,
      rok: kreirajRok || null,
      status: 'novo',
      datumKreiranja: new Date().toISOString(),
      datumAzuriranja: new Date().toISOString(),
      detalji,
      slika3D,
    }
    try {
      await addProjekat(novi)
      resetKreirajForm()
      router.push('/admin/projekti')
    } catch (err) {
      console.error('Greška pri kreiranju projekta:', err)
      alert('Greška pri kreiranju projekta. Proverite internet konekciju i Supabase podešavanja.')
    }
  }

  if (!isLoaded || !isAdmin) {
    return null
  }

  const padKrovaTekst = padKrova === 1 ? 'jedna voda' : 'dve vode'
  const ponudaParagrafi = formatPonudaForEmail().split('\n\n')
  const ceneIzmenjene = pricePerKg !== DEFAULT_CENA_PO_KG || cenaMaterijalaPoKg !== DEFAULT_CENA_MATERIJALA_PO_KG || cenaLetviPoKg !== DEFAULT_CENA_LETVI_PO_KG || cenaZategaPoKg !== DEFAULT_CENA_ZATEGA_PO_KG

  const brojBinderaOpcije = []
  for (let i = Math.max(2, suggestedBrojBindera - 2); i <= suggestedBrojBindera + 2; i++) {
    brojBinderaOpcije.push({ value: i, label: String(i), suggested: i === suggestedBrojBindera })
  }

  const ankerOpcije = [
    { value: 'bez', label: 'Bez ankera' },
    { value: 'sraf', label: 'Anker šrafovi', sub: ankerSrafData ? `${ankerSrafData.cena} €/stub` : null, disabled: !ankerSrafData },
    { value: 'ploca', label: 'Anker ploča', sub: ankerPlocaCenaPoStubu ? `${ankerPlocaCenaPoStubu} €/stub` : null, disabled: !ankerPlocaCenaPoStubu },
  ]


  const red = { otvoren, setOtvoren }
  const profili = (lista, predlog) => lista.map((st, i) => ({ value: i, tip: st.tip, debljina: st.debljina, predlog: i === predlog }))
  // Da li hala drži: iz istog proračuna kao analiza
  const drzi = !najveca ? { tekst: statika.racuna ? 'računam...' : '' } : dovoljno(najveca[0].udeo)
    ? { tekst: `drži, faktor ${faktorTekst(najveca[0].udeo)}`, ton: 'text-green-700' }
    : { tekst: `slabo: ${najveca[0].naziv}`, ton: 'text-red-700' }
  const stopaTekst = statika.rez ? preporuciTemelje(statika.rez, { tlo: podesavanjaStatike.tlo, dubina: podesavanjaStatike.dubina }).redovi[0].stopa : null
  const cm = (v) => Math.round(v * 100)
  const eur = (v) => `${Math.round(v).toLocaleString('de-DE')} €`

  return (
    <div className="kalkulator min-h-screen bg-white text-black lg:pr-[460px]">
      <h1 className="sr-only">Kalkulator hale</h1>
      {analiza && (
        <header className="sticky top-0 z-40 flex h-[52px] items-center justify-between bg-black text-white lg:fixed lg:right-0 lg:w-[460px]">
          <button type="button" onClick={zatvoriStatiku} className="flex h-full items-center gap-2 px-4 text-[17px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white">
            <svg width="11" height="18" viewBox="0 0 11 18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 2L2 9L9 16" /></svg>
            Kalkulator
          </button>
          <p className="px-4 text-[15px] tabular-nums text-gray-300">{`${length} × ${width} × ${height} m`.replace(/\./g, ',')}</p>
        </header>
      )}
      <div className={analiza ? 'scena scena-statika relative z-0 lg:sticky lg:top-0' : 'scena sticky top-0 z-30'}>
        <Shed3DVisualization
          length={length}
          width={width}
          height={height}
          padKrova={padKrova}
          brojBindera={calculations.brojBindera}
          brojStubova={calculations.brojStubova}
          brojRoznjacaPoBinderu={calculations.brojRoznjacaPoBinderu}
          ukupanBrojRoznjaca={calculations.ukupanBrojRoznjaca}
          binderProfili={dostupniBinderi}
          stubTip={selectedStub?.tip}
          roznjacaTip={tipRoznjace}
          resetkeStrane={calculations.straneSaResetkama}
          resetkeOse={calculations.resetkeOseStubova}
          resetkaProfili={resetkaData.profili}
          resetkaVisinaCm={resetkaVisina}
          stubTipResetke={stubUzResetke?.tip}
          kalkanskihPocetak={kalkanskihPocetak}
          kalkanskihKraj={kalkanskihKraj}
          stubTipKalkan={stubKalkan?.tip}
          letve={letve}
          letvaTip={izabranaLetva}
          zatege={zatege}
          zategaTip={zategaTip}
          streha={streha}
          binderVisinaCm={binderVisinaCm}
          binderKrajCm={binderKrajCm}
          binderSaStrane={saStrane}
          stubTipVisi={paralelna ? stubVisi?.tip : null}
          brojAnkerPloca={includeAnkerPloca ? calculations.brojAnkerisanih : 0}
          statika={statikaUlaz ? statika : null}
          podesavanja={podesavanjaStatike}
          setPodesavanja={setPodesavanjaStatike}
          zategeInfo={zategeInfo}
          analiza={analiza}
          setAnaliza={setAnaliza}
          akcijeRef={akcijeRef}
          onKopija={prijaviSliku}
          montaza={montaza}
          setMontaza={setMontazaIOtvori}
          mestoAnalize={mestoAnalize}
          mestoMontaze={mestoMontaze}
          varijanteStubova={varijanteUlaz}
          rezultatiVarijanti={rezultatiVarijanti}
          statikaKartica={statikaKartica}
          setStatikaKartica={setStatikaKartica}
          slikaStanje={slikaStanje}
          onCaptureReady={(fn) => { capture3DRef.current = fn }}
        />
      </div>

      <div ref={setMestoAnalize} className={analiza ? 'lg:fixed lg:bottom-0 lg:right-0 lg:top-[52px] lg:w-[460px] lg:overflow-y-auto lg:border-l lg:border-gray-200' : 'hidden'} />

      <div ref={podesavanjaPanel} className={analiza ? 'hidden' : 'pb-28 lg:fixed lg:inset-y-0 lg:right-0 lg:w-[460px] lg:overflow-y-auto lg:border-l lg:border-gray-200'}>
        <div className="space-y-3 bg-red-700 px-4 pb-4 pt-3 text-white">
          <Mere mere={{ length, width, height }} proveri={parseDimenzije} onPromena={commitDimenzije} />
          <IzborKrova value={padKrova} onChange={setPadKrova} paralelna={Boolean(BINDERI_PARALELNI[widthCategory]) && binderTip !== 'trougao'} />
        </div>

        <Red stalno id="stub" naziv={imaVisih ? 'Niži stubovi' : 'Stubovi'} vrednost={profilTekst(selectedStub)} slika={selectedStub && <Presek tip={selectedStub.tip} debljina={selectedStub.debljina} />}>
          <IzborProfila ariaLabel="Profil stuba" value={selectedStubIndex} onChange={setSelectedStubIndex} opcije={profili(dostupniStubovi, suggestedStubIndex)} />
          <Napomena>
            {imaVisih ? calculations.brojBindera : imaStubovaUzResetke ? calculations.brojStubovaObicnih : calculations.brojStubova} komada dužine {saStrane ? metriTekst(visinaNizih) : stubDuzina.replace('.', ',')} m, po {calculations.tezinaStuba} kg.{nizaPreko6 ? ' Duži su od šipke, pa se nastavljaju.' : ''}
          </Napomena>
          {selectedStub?.dodatnaTezina > 0 && (
                <label className="mt-2.5 flex cursor-pointer items-start gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={ukljuciOtpad}
                    onChange={(e) => setUkljuciOtpad(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-gray-900"
                  />
                  <span>
                    Uračunaj otpad: {metriTekst(otpadMetara)} m po stubu ({selectedStub.dodatnaTezina} kg) po nabavnoj ceni {cenaMaterijalaPoKg.toFixed(2)} €/kg
                  </span>
                </label>
              )}

        </Red>

        {imaVisih && (
          <Red stalno id="visi" naziv="Viši stubovi" vrednost={profilTekst(stubVisi)} slika={stubVisi && <Presek tip={stubVisi.tip} debljina={stubVisi.debljina} />}>
            <IzborProfila ariaLabel="Profil viših stubova" value={stubVisiIdx} onChange={setStubVisiIndex} opcije={profili(stuboviVisi, suggestedStubVisiIndex)} />
            <Napomena>{calculations.brojBindera} komada na prednjoj strani, dužine {visinaViseTekst} m, po {calculations.tezinaVisegStuba} kg.{stubVisi?.nastavljen ? ' Duži su od šipke od 6 m, pa se nastavljaju.' : ''}</Napomena>
          </Red>
        )}

        <Red stalno id="binder" naziv="Binderi" vrednost={`${finalBrojBindera} kom, ${binderData ? binderData.nosivost.toLowerCase() : ''}`} slika={pojasBindera && <Presek tip={pojasBindera.tip} debljina={pojasBindera.debljina} />}>
          <IzborProfila
            ariaLabel="Nosivost bindera" value={binderIndex} onChange={setBinderNivo}
            opcije={binderVarijante.map((v, i) => ({ value: i, tip: v.profili[0].tip, debljina: v.profili[0].debljina, naziv: v.nosivost, sub: `${v.profili[0].tip.replace('x', ' × ')} × ${parseFloat(v.profili[0].debljina).toFixed(1).replace('.', ',')}` }))}
          />
          <p className="mb-2 mt-4 text-sm font-medium text-gray-600">Broj bindera</p>
          <OptionButtons ariaLabel="Broj bindera" stretch value={finalBrojBindera} onChange={setBrojBindera} options={brojBinderaOpcije} />
          {biraKraj && (
            <>
              <p className="mb-2 mt-4 text-sm font-medium text-gray-600">Visina na kraju, između cevi</p>
              <OptionButtons ariaLabel="Visina bindera na kraju" stretch value={binderKrajCm} onChange={setBinderKraj} options={KRAJ_BINDERA.opcije.map((v) => ({ value: v, label: v ? `${v} cm` : 'Bez', suggested: v === predlogKraja }))} />
              <Napomena>
                {binderKrajCm > 0
                  ? `Zajedno sa cevima je na kraju visok ${krajUkupnoCm(binderKrajCm)} cm, a krov je viši za ${binderKrajCm} cm. Skuplje je oko ${eur(calculations.ukupnaCenaPreZaokruzivanja - cenaBezKraja)} za celu halu nego kad se cevi na kraju spoje.`
                  : 'Cevi se na kraju spajaju, pa je tu binder najslabiji. Sa 20 cm nosi više i manje se savija.'}
              </Napomena>
            </>
          )}
          {paralelniBinderi && (
            <>
              <p className="mb-2 mt-4 text-sm font-medium text-gray-600">Oblik</p>
              <OptionButtons ariaLabel="Oblik bindera" stretch value={paralelna ? 'paralelna' : 'trougao'} onChange={setBinderTip} options={[{ value: 'paralelna', label: 'Paralelna rešetka', suggested: suggestedBinderTip === 'paralelna' }, { value: 'trougao', label: 'Trougao' }]} />
            </>
          )}
          {paralelna && (
            <>
              <p className="mb-2 mt-4 text-sm font-medium text-gray-600">Veza sa stubom</p>
              <OptionButtons ariaLabel="Veza rešetke sa stubom" stretch value={vezaBindera} onChange={setVezaBindera} options={[{ value: 'strana', label: 'Sa strane stuba', suggested: true }, { value: 'vrh', label: 'Na vrhu stuba' }]} />
            </>
          )}
          <Napomena>
            {binderData && `${binderData.masa} kg po binderu: ${posebanDonji
              ? `gornji pojas ${pojasBindera.duzina} m ${profilOpis(pojasBindera)}, donji ${donjiPojas.duzina} m ${profilOpis(donjiPojas)}, ispuna ${dostupniBinderi[1].duzina} m ${profilOpis(dostupniBinderi[1])}`
              : dostupniBinderi.map((p) => `${p.duzina} m ${profilOpis(p)}`).join(' i ')}. `}Razmak bindera {razmakIzmedjuStubova.toFixed(2).replace('.', ',')} m.
            {paralelna && ` Rešetka je visoka ${binderVisinaCm} cm, a ispod nje je ${metriTekst(height)} m na nižoj i ${metriTekst(visaSvetla)} m na višoj strani.`}
          </Napomena>
        </Red>

        <Red stalno id="roznjace" naziv="Rožnjače" vrednost={`${tipRoznjace.replace('x', ' × ')} × 2,8`} slika={<Presek tip={tipRoznjace} debljina="2.8mm" />}>
          <IzborProfila ariaLabel="Tip rožnjače" value={tipRoznjace} onChange={setTipRoznjace} opcije={Object.keys(ROZNJACE).map((tip) => ({ value: tip, tip, debljina: '2.8mm', predlog: tip === suggestedTipRoznjace }))} />
          <Napomena>{roznjacaData ? `${calculations.ukupanBrojRoznjaca} m ukupno, ${calculations.brojRoznjacaPoBinderu} redova.` : `Tip ${tipRoznjace} nema cenu u cenovniku, pa se računa 0 €.`}</Napomena>
        </Red>

        <Red stalno id="ponuda" naziv="Tekst ponude" vrednost="">
          <div className="space-y-3 text-[15px] leading-relaxed">{ponudaParagrafi.map((paragraf, i) => (
                <p key={i} className={i === 0 ? 'font-semibold text-gray-900' : ''}>
                  {paragraf.split('\n').map((line, j) => (
                    <Fragment key={j}>
                      {j > 0 && <br />}
                      {line.startsWith('https://') ? (
                        <a href={line} target="_blank" rel="noopener noreferrer" className="break-all text-red-700 underline">
                          {line}
                        </a>
                      ) : (
                        line
                      )}
                    </Fragment>
                  ))}
                </p>
              ))}
</div>
        </Red>

        {statikaUlaz && (
          <Red {...red} id="nosivost" naziv="Dodatak: koliko drži" vrednost={!najveca ? drzi.tekst : poPropisu ? 'po propisu' : 'ispod propisa'} ton={!najveca || poPropisu ? drzi.ton : najveca[0].udeo > 1 ? 'text-red-700' : 'text-amber-800'}>
            <DodatakNosivost
              statika={statika} p={podesavanjaStatike} najslabije={najveca?.[0]} poPropisu={poPropisu} nalaz={nalazNosivosti} zategeInfo={zategeInfo} cena={calculations.ukupnaCena} eur={eur}
              kopirano={copiedNotification === 'nosivost'} onKopiraj={(tekst) => kopirajTekst('nosivost', tekst)}
              onTeret={() => otvoriStatiku('teret')} onPojacanja={() => otvoriStatiku('pojacanja')} onJaca={primeniIzbor}
            />
          </Red>
        )}

        <Grupa>Dodaci</Grupa>
        <Red {...red} id="kalkan" naziv="Kalkanski stubovi" vrednost={imaKalkanske ? `${calculations.brojKalkanskih} kom, ${stubKalkan.tip}` : 'bez'} ton={imaKalkanske ? '' : 'text-gray-500'}>
                <OptionButtons
                  ariaLabel="Kalkanski stubovi"
                  value={kalkani}
                  onChange={setKalkani}
                  options={[
                    { value: 'bez', label: 'Bez' },
                    { value: 'pocetak', label: 'Na početku' },
                    { value: 'kraj', label: 'Na kraju' },
                    { value: 'oba', label: 'Na oba' },
                  ]}
                />
                {kalkani !== 'bez' && (
                  <div className="mt-3 space-y-3.5 rounded-lg border border-gray-200 bg-gray-50/70 p-3">
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Broj stubova po kalkanu</p>
                      <OptionButtons
                        ariaLabel="Broj kalkanskih stubova po strani"
                        value={kalkanskihPoStrani}
                        onChange={setBrojKalkanskihPoStrani}
                        options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n), suggested: n === suggestedBrojKalkanskih }))}
                      />
                      <p className="mt-1.5 text-xs text-gray-500">Razmak po širini {razmakKalkanskih.toFixed(2)} m</p>
                    </div>
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Profil</p>
                      <OptionButtons
                        ariaLabel="Profil kalkanskih stubova"
                        value={stubKalkanIdx}
                        onChange={setStubKalkanIndex}
                        options={stuboviZaKalkan.map((stub, index) => ({
                          value: index,
                          label: stub.tip,
                          sub: stub.debljina,
                          suggested: index === suggestedStubKalkanIndex,
                        }))}
                      />
                      <p className="mt-1.5 text-xs text-gray-500">
                        {calculations.brojKalkanskih} kom · {calculations.tezinaKalkanskog} kg po stubu · ne nose krov, pa je predlog prema vetru na zid
                      </p>
                      {kalkanSlabZaVetar && (
                        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                          {stubOpis(stubKalkan)} je slab za vetar kad je kalkan zatvoren, za ovu visinu i razmak. Uzmite predloženi profil ili dodajte još jedan stub.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </Red>
        <Red {...red} id="zatege" naziv="Zatege (X)" vrednost={zatege?.brojX > 0 ? `${zatege.brojX} × X, ${zatega.naziv}` : 'bez'} ton={zatege?.brojX > 0 ? '' : 'text-gray-500'}>
                <OptionButtons
                  ariaLabel="Zatege u krst"
                  value={imaZatege}
                  onChange={setImaZatege}
                  options={[
                    { value: false, label: 'Bez' },
                    { value: true, label: 'Izaberi polja' },
                  ]}
                />
                {!zatege && (
                  <div className="mt-4">
                    <ZategePoDuzini zategeInfo={zategeInfo} />
                  </div>
                )}
                {zatege && (
                  <div className="mt-3 space-y-3.5 rounded-lg border border-gray-200 bg-gray-50/70 p-3">
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Od čega su zatege</p>
                      <OptionButtons
                        ariaLabel="Od čega su zatege"
                        value={zategaTip}
                        onChange={setZategaTip}
                        options={Object.entries(TIPOVI_ZATEGA).map(([value, z]) => ({ value, label: z.naziv, sub: z.opis }))}
                      />
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <p className="text-xs font-medium text-gray-600">U koja polja ide X</p>
                        {Object.keys(izmeneZatega).length > 0 && (
                          <button type="button" onClick={() => setIzmeneZatega({})} className="text-xs font-medium text-red-700 hover:underline">
                            Vrati predlog
                          </button>
                        )}
                      </div>
                      <PoljaZidova
                        zidovi={zatege.zidovi}
                        krov={zatege.krov}
                        tekst={{ da: 'ima X', ne: 'bez X', sve: 'X u sva', nista: 'Skini sve' }}
                        onChange={(izmene) => setIzmeneZatega((prev) => ({ ...prev, ...izmene }))}
                      />
                    </div>
                    {zategePrekoVrata.length > 0 && (
                      <p className="rounded-md bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                        X je u polju koje je ostavljeno otvoreno: {zategePrekoVrata.join('; ')}. Ako su tu vrata, pomerite X u drugo polje.
                      </p>
                    )}
                    <div className="rounded-lg border border-gray-300 bg-white p-3">
                      <p className="text-xs font-medium text-gray-600">Ukupno zatega {zatega.naziv} · u ceni po {cenaZategaPoKg.toFixed(2)} €/kg</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-gray-900">{formatPrice(calculations.ukupnaCenaZatega)} €</p>
                      <p className="text-sm tabular-nums text-gray-700">{zatege.brojX} × X = {zatege.brojZatega} kom · {zatege.ukupnoMetara} m · {formatKg(calculations.ukupnaTezinaZatega)} kg</p>
                    </div>
                  </div>
                )}
              </Red>
        <Red {...red} id="letve" naziv="Letve za zidove" vrednost={imaLetvi ? `${OBLOGE[obloga].naziv}, ${calculations.letveMetara} m` : 'bez'} ton={imaLetvi ? '' : 'text-gray-500'}>
                <OptionButtons
                  ariaLabel="Letve za zidove"
                  value={obloga}
                  onChange={promeniOblogu}
                  options={[
                    { value: 'bez', label: 'Bez' },
                    { value: 'panel', label: 'Za panel' },
                    { value: 'lim', label: 'Za lim' },
                  ]}
                />
                {imaLetve && (
                  <div className="mt-3 space-y-3.5 rounded-lg border border-gray-200 bg-gray-50/70 p-3">
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Broj redova po visini</p>
                      <OptionButtons
                        ariaLabel="Broj redova letvi"
                        value={brojRedova}
                        onChange={setBrojRedovaLetvi}
                        options={[2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n), suggested: n === suggestedBrojRedova }))}
                      />
                      <p className={`mt-1.5 text-xs ${letve.razmak > OBLOGE[obloga].maxRazmak + 1e-9 ? 'text-amber-800' : 'text-gray-500'}`}>
                        Razmak {letve.razmak.toFixed(2)} m.{' '}
                        {letve.razmak > OBLOGE[obloga].maxRazmak + 1e-9
                          ? `Preporuka za ${OBLOGE[obloga].naziv} je najviše ${String(OBLOGE[obloga].maxRazmak).replace('.', ',')} m.`
                          : `Na kalkanu je red manje, jer se gore obloga hvata za binder.${padKrova === 1 ? ' Viša strana ima još red pri vrhu krova.' : ''}`}
                      </p>
                    </div>
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Odmak prvog reda od poda i zadnjeg od vrha</p>
                      <Stepper
                        ariaLabel="Odmak letvi u cm"
                        value={odmakLetvi}
                        onChange={setOdmakLetvi}
                        min={ODMAK_LETVI.min}
                        max={ODMAK_LETVI.max}
                        step={ODMAK_LETVI.korak}
                        unit="cm"
                      />
                    </div>
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Koja polja se zatvaraju</p>
                      <PoljaZidova zidovi={letve.zidovi} onChange={(izmene) => setIzmenePolja((prev) => ({ ...prev, ...izmene }))} />
                    </div>
                    {kalkaniBezStubova.length > 0 && (
                      <div className="rounded-md bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                        <p>
                          {kalkaniBezStubova.map((z) => z.naziv).join(' i ')}: letva bi imala raspon {formatM(Math.max(...kalkaniBezStubova.map((z) => z.maxRaspon)))} m, a šipka je {MAX_RASPON_LETVE} m. Tu trebaju kalkanski stubovi.
                        </p>
                        <button type="button" onClick={dodajKalkanskeGdeTreba} className="mt-2 rounded-md bg-gray-900 px-3 py-2 font-medium text-white hover:bg-gray-800">
                          Dodaj kalkanske stubove
                        </button>
                      </div>
                    )}
                    {straneBezStubova.length > 0 && (
                      <p className="rounded-md bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                        {straneBezStubova.map((z) => z.naziv).join(' i ')}: raspon između stubova je {formatM(Math.max(...straneBezStubova.map((z) => z.maxRaspon)))} m, previše za letvu. Otvorite tu stranu, dodajte bindere ili uzmite kraće rešetke.
                      </p>
                    )}
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Profil letvi</p>
                      <OptionButtons
                        ariaLabel="Profil letvi"
                        value={izabranaLetva}
                        onChange={setTipLetve}
                        options={Object.keys(ROZNJACE).map((tip) => ({ value: tip, label: tip, suggested: tip === suggestedTipLetve }))}
                      />
                      <p className="mt-1.5 text-xs text-gray-500">
                        Predlog za raspon {letve.maxRaspon.toFixed(2)} m, profil na kant, vetar 0,6 kN/m²
                      </p>
                    </div>
                    <div className="rounded-lg border border-gray-300 bg-white p-3">
                      <p className="text-xs font-medium text-gray-600">Ukupno profila {izabranaLetva} × 2.8mm</p>
                      <p className="mt-0.5 text-lg font-bold tabular-nums text-gray-900">{calculations.letveMetara} m</p>
                      <p className="text-sm tabular-nums text-gray-700">
                        {sBrojem(calculations.letveSipki, ['šipka', 'šipke', 'šipki'])} od 6 m · {formatKg(calculations.ukupnaTezinaLetvi)} kg
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500">Bez otpada od sečenja</p>
                      <label className="mt-2.5 flex cursor-pointer items-start gap-2 text-sm text-gray-700">
                        <input
                          type="checkbox"
                          checked={letveUCeni}
                          onChange={(e) => setLetveUCeni(e.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-gray-900"
                        />
                        <span>
                          Dodaj letve u cenu: {formatPrice(calculations.ukupnaCenaLetvi)} € ({cenaLetviPoKg.toFixed(2)} €/kg)
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </Red>
        <Red {...red} id="streha" naziv="Streha" vrednost={imaStrehu ? `${strehaM} m` : 'bez'} ton={imaStrehu ? '' : 'text-gray-500'}>
                <OptionButtons
                  ariaLabel="Streha"
                  value={strehaStrane}
                  onChange={setStrehaStrane}
                  options={[
                    { value: 'bez', label: 'Bez' },
                    { value: 'napred', label: 'Prednja strana', sub: padKrova === 1 ? 'viša' : null },
                    { value: 'pozadi', label: 'Zadnja strana', sub: padKrova === 1 ? 'niža' : null },
                    { value: 'obe', label: 'Obe strane' },
                  ]}
                />
                {imaStrehu && (
                  <div className="mt-3 space-y-3.5 rounded-lg border border-gray-200 bg-gray-50/70 p-3">
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Način</p>
                      <OptionButtons
                        ariaLabel="Način izrade strehe"
                        value={strehaTip}
                        onChange={setStrehaTip}
                        options={[
                          { value: 'uvuceni', label: 'Uvučeni stubovi' },
                          { value: 'pojas', label: 'Produžen gornji pojas' },
                          { value: 'binder', label: 'Binderić sa strane', sub: '1 do 5 m' },
                        ]}
                      />
                    </div>
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Dužina strehe po strani</p>
                      <Stepper
                        ariaLabel="Dužina strehe u cm"
                        value={Math.round(strehaDuzina * 100)}
                        onChange={(v) => setStrehaCm((prev) => ({ ...prev, [strehaTip]: v }))}
                        min={STREHA[strehaTip].min}
                        max={strehaMax}
                        step={STREHA.korak}
                        unit="cm"
                      />
                      <p className="mt-1.5 text-xs text-gray-500">
                        {strehaTip === 'uvuceni'
                          ? `Krov ostaje širok ${width} m, a zatvoreni deo je ${formatM(sirinaZidova)} m. Cena konstrukcije je ista.`
                          : saBindericem
                            ? imaBinderice
                              ? `Poseban manji binder na svakom stubu, uz stub visok ${Math.round(Math.max(...binderici.map((d) => d.b.visinaUzStub)) * 100)} cm. Ispod strehe ostaje ${metriTekst(ispodStreheM)} m.`
                              : ''
                          : `Krov prelazi preko stubova. Dodato: ${sBrojem(calculations.dodatneRoznjace, ['rožnjača', 'rožnjače', 'rožnjača'])} i ${calculations.tezinaPrepusta} kg po binderu, uračunato u cenu.`}
                      </p>
                    </div>
                    {straneBezStubovaZaStrehu.some((id) => strehaStrane === 'obe' || strehaStrane === id) && (
                      <p className="rounded-md bg-amber-50 px-3 py-2.5 text-sm leading-relaxed text-amber-900">
                        {resetkeStrane > 1 ? 'Na obe strane' : 'Na prednjoj strani'} su rešetke umesto stubova, pa tu binderić nema na šta da se zašrafi i nije uračunat.
                      </p>
                    )}
                    {imaBinderice && (
                      <>
                        <div>
                          <p className="mb-1.5 text-xs font-medium text-gray-600">Drugi kraj strehe</p>
                          <OptionButtons
                            ariaLabel="Stubovi na kraju strehe"
                            stretch
                            value={strehaNaStubovima}
                            onChange={setStrehaNaStubovima}
                            options={[{ value: false, label: 'Bez stubova' }, { value: true, label: 'Na stubovima' }]}
                          />
                        </div>
                        <div>
                          <p className="mb-1.5 text-xs font-medium text-gray-600">Profil binderića</p>
                          <IzborProfila ariaLabel="Profil binderića" value={bindericIndex} onChange={setBindericIndex} opcije={PROFILI_BINDERICA.map((v, i) => ({ value: i, tip: v.profili[0].tip, debljina: v.profili[0].debljina, predlog: i === 0 }))} />
                        </div>
                        {strehaNaStubovima && (
                          <div>
                            <p className="mb-1.5 text-xs font-medium text-gray-600">Stubovi na kraju strehe</p>
                            <IzborProfila ariaLabel="Profil stubova strehe" value={izborStrehe.stub} onChange={setStubStreheIndex} opcije={profili(stuboviZaStrehu, predlogStubaStrehe)} />
                          </div>
                        )}
                        <p className="rounded-lg border border-gray-300 bg-white p-3 text-sm text-gray-700">
                          <span className="block text-lg font-bold tabular-nums text-gray-900">+{eur(cenaStrehe)} za strehu</span>
                          {sBrojem(calculations.brojBinderica, ['binderić', 'binderića', 'binderića'])} po {binderici.map((d) => d.masa).filter((m, i, sve) => sve.indexOf(m) === i).join(' i ')} kg
                          {calculations.brojStubovaStrehe > 0 ? `, ${sBrojem(calculations.brojStubovaStrehe, ['stub', 'stuba', 'stubova'])}` : ''} i {sBrojem(calculations.dodatneRoznjace, ['red rožnjača', 'reda rožnjača', 'redova rožnjača'])}. Uračunato u cenu.
                        </p>
                        {bindericPreslab && (
                          <div className="rounded-md bg-red-50 px-3 py-2.5 text-sm leading-relaxed text-red-900">
                            <p>
                              Bez svojih stubova streha visi samo na stubovima hale i savija ih. Uz propisanu rezervu hala drži oko {kgNaKrovu(statika.rez.granicni || 0)} kg/m² snega na krovu, a ovde treba {kgNaKrovu(podesavanjaStatike.sk)}.
                            </p>
                            <button type="button" onClick={() => setStrehaNaStubovima(true)} className="mt-2.5 min-h-[48px] w-full rounded-md bg-black px-3 font-semibold text-white">Dodaj stubove na kraj strehe</button>
                          </div>
                        )}
                      </>
                    )}
                    {najveca && !statika.racuna && !bindericPreslab && (
                      <p className={`rounded-md px-3 py-2.5 text-sm leading-relaxed ${poPropisu ? 'bg-green-50 text-green-900' : 'bg-amber-50 text-amber-900'}`} role="status">
                        {poPropisu ? `Hala sa ovom strehom ispunjava propis, faktor je ${faktorTekst(najveca[0].udeo)}.` : `Hala je sa ovom strehom ispod propisa, faktor je ${faktorTekst(najveca[0].udeo)}, a treba 1,5. Najslabije: ${najveca[0].naziv}.`}
                      </p>
                    )}
                    {prepustPredugacak && (
                      <p className="rounded-md bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                        Pojas {pojasBindera.tip}×{pojasBindera.debljina} je preslab za prepust od {strehaM} m pri razmaku bindera {razmakIzmedjuStubova.toFixed(2)} m (sneg 1 kN/m²). Skratite strehu, uzmite jači binder ili dodajte kosnik.
                      </p>
                    )}
                  </div>
                )}
              </Red>
        <Red {...red} id="resetke" naziv="Otvor bez stubova" vrednost={calculations.brojResetki > 0 ? sBrojem(calculations.brojResetki, ['rešetka', 'rešetke', 'rešetki']) : 'bez'} ton={calculations.brojResetki > 0 ? '' : 'text-gray-500'}>
          <p className="mb-3 text-sm text-gray-600">Rešetkasti nosač zamenjuje stubove na dužoj strani.</p>
                <OptionButtons
                  ariaLabel="Rešetke umesto stubova"
                  value={resetkeOpcije.length === 0 ? 0 : resetkeStrane}
                  onChange={setResetkeStrane}
                  options={[
                    { value: 0, label: 'Bez' },
                    { value: 1, label: 'Jedna strana', disabled: resetkeOpcije.length === 0 },
                    { value: 2, label: 'Obe strane', disabled: resetkeOpcije.length === 0 },
                  ]}
                />
                {calculations.brojResetki > 0 && (
                  <div className="mt-3 space-y-3.5 rounded-lg border border-gray-200 bg-gray-50/70 p-3">
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Rešetke celom dužinom</p>
                      <OptionButtons
                        ariaLabel="Broj rešetki po strani"
                        value={getRucniRaspored(resetkeRucneOse, finalBrojBindera, length) ? null : calculations.resetkeDuzine.length}
                        onChange={(broj) => {
                          setResetkeRucneOse(null)
                          setBrojResetkiPoStrani(broj)
                        }}
                        options={resetkeOpcije.map((o) => {
                          const duzine = [...new Set(o.duzine.map((d) => formatM(Math.round(d * 100) / 100)))]
                          return {
                            value: o.broj,
                            label: sBrojem(o.broj, ['rešetka', 'rešetke', 'rešetki']),
                            sub: duzine.length === 1 ? `po ${duzine[0]} m` : `${o.duzine.map((d) => formatM(Math.round(d * 100) / 100)).join(' + ')} m`,
                          }
                        })}
                      />
                    </div>
                    <RasporedResetki
                      ose={calculations.resetkeOseStubova}
                      brojBindera={finalBrojBindera}
                      razmak={razmakIzmedjuStubova}
                      onChange={setResetkeRucneOse}
                    />
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Visina rešetke</p>
                      <Stepper
                        ariaLabel="Visina rešetke u cm"
                        value={resetkaVisina}
                        onChange={setResetkaVisina}
                        min={RESETKA_VISINA.min}
                        max={RESETKA_VISINA.max}
                        step={RESETKA_VISINA.korak}
                        unit="cm"
                      />
                    </div>
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Nosivost rešetke</p>
                      <OptionButtons
                        ariaLabel="Nosivost rešetke"
                        value={resetkaNivo}
                        onChange={setResetkaNivo}
                        options={RESETKE.map((v, index) => ({ value: index, label: v.nosivost }))}
                      />
                      <p className="mt-1.5 text-xs text-gray-500">
                        {resetkaData.profili.map((p) => `${p.uloga} ${profilOpis(p)}`).join(' · ')} · {resetkeMaseOpis()} ({resetkaKgPoM.toFixed(1)} kg/m, procena)
                      </p>
                    </div>
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-gray-600">Stubovi uz rešetke</p>
                      <OptionButtons
                        ariaLabel="Profil stubova uz rešetke"
                        value={stubUzResetkeIdx}
                        onChange={setStubUzResetkeIndex}
                        options={stuboviUzResetke.map((stub, index) => ({
                          value: index,
                          label: stub.tip,
                          sub: stub.debljina,
                          suggested: index === suggestedStubUzResetkeIndex,
                        }))}
                      />
                      <p className="mt-1.5 text-xs text-gray-500">
                        {calculations.brojStubovaUzResetke} kom · {calculations.tezinaStubaUzResetke} kg po stubu · nose binder i krajeve rešetki, pa je predlog jedan profil jači od ostalih stubova
                      </p>
                    </div>
                  </div>
                )}
              </Red>
        <Red {...red} id="ankeri" naziv="Ankeri" vrednost={includeAnkerSraf ? 'šrafovi' : includeAnkerPloca ? 'ploče' : 'bez'} ton={ankerisanje === 'bez' ? 'text-gray-500' : ''}>
          <OptionButtons ariaLabel="Ankerisanje" stretch value={ankerisanje} onChange={setAnkerisanje} options={ankerOpcije} />
        </Red>

        <Grupa>Još</Grupa>
        <Red {...red} id="montaza" naziv="Animacija i video" vrednost="pusti" ton="text-gray-500">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setMontaza((v) => !v)} className="min-h-[48px] rounded-md bg-black px-3 font-semibold text-white">{montaza ? 'Zatvori animaciju' : 'Pusti montažu'}</button>
            <button type="button" onClick={() => akcijeRef.current?.napraviVideo()} className="min-h-[48px] rounded-md px-3 font-semibold ring-1 ring-inset ring-gray-400">Napravi video</button>
          </div>
          <div ref={setMestoMontaze} />
        </Red>
        <Red {...red} id="cena" naziv="Cena po delovima" vrednost={eur(calculations.ukupnaCena)}>
          <div className="divide-y divide-gray-200"><CostRow
                  label="Stubovi"
                  detail={`${
                    imaVisih
                      ? `${calculations.brojBindera} × ${stubOpisKratko(selectedStub)} + ${calculations.brojBindera} viših × ${stubOpisKratko(stubVisi)}`
                      : stubUzResetkeDrugaciji
                      ? `${calculations.brojStubovaObicnih} × ${selectedStub?.tip} ${selectedStub?.debljina} + ${calculations.brojStubovaUzResetke} × ${stubUzResetke.tip} ${stubUzResetke.debljina}`
                      : `${calculations.brojStubova} × ${selectedStub?.tip} ${selectedStub?.debljina}`
                  } · ${formatKg(calculations.ukupnaTezinaStubova)} kg`}
                  value={calculations.ukupnaCenaStubovaBezAnkera}
                />
                <CostRow
                  label="Binderi"
                  detail={`${calculations.brojBindera} × ${calculations.tezinaBindera} kg · ${posebanDonji ? profiliBindera : `${binderData?.nosivost?.toLowerCase()} nosivost`}${paralelna ? ` · rešetka ${binderVisinaCm} cm` : ''}${calculations.tezinaPrepusta > 0 ? ' · sa strehom' : ''}`}
                  value={calculations.ukupnaCenaBindera}
                />
                <CostRow
                  label="Rožnjače"
                  detail={`${calculations.ukupanBrojRoznjaca} m · ${tipRoznjace} · ${formatKg(calculations.ukupnaTezinaRoznjaca)} kg${calculations.dodatneRoznjace > 0 ? ` · +${calculations.dodatneRoznjace} za strehu` : ''}`}
                  value={calculations.ukupnaCenaRoznjaca}
                />
                {imaBinderice && (
                  <CostRow
                    label="Binderići strehe"
                    detail={`${calculations.brojBinderica} × ${profilBinderica} · ${formatKg(calculations.ukupnaTezinaBinderica)} kg`}
                    value={calculations.ukupnaCenaBinderica}
                  />
                )}
                {calculations.brojStubovaStrehe > 0 && (
                  <CostRow
                    label="Stubovi strehe"
                    detail={`${calculations.brojStubovaStrehe} × ${stubOpisKratko(streha.stub)} · ${formatKg(calculations.ukupnaTezinaStubovaStrehe)} kg`}
                    value={calculations.ukupnaCenaStubovaStrehe}
                  />
                )}
                {calculations.brojResetki > 0 && (
                  <CostRow
                    label="Rešetkasti nosači"
                    detail={`${opisResetki(calculations.resetkeDuzine, calculations.straneSaResetkama)} · visina ${resetkaVisina} cm · ${formatKg(calculations.ukupnaTezinaResetki)} kg`}
                    value={calculations.ukupnaCenaResetki}
                  />
                )}
                {imaKalkanske && (
                  <CostRow
                    label="Kalkanski stubovi"
                    detail={`${calculations.brojKalkanskih} × ${stubKalkan.tip} ${stubKalkan.debljina} · ${formatKg(calculations.ukupnaTezinaKalkanskih)} kg`}
                    value={calculations.ukupnaCenaKalkanskih}
                  />
                )}
                {imaIzabranihZatega && (
                  <CostRow
                    label="Zatege u krst"
                    detail={`${zatege.brojX} × X · ${zatega.naziv} · ${zatege.ukupnoMetara} m · ${formatKg(calculations.ukupnaTezinaZatega)} kg × ${cenaZategaPoKg.toFixed(2)} €`}
                    value={calculations.ukupnaCenaZatega}
                  />
                )}
                {imaLetvi && letveUCeni && (
                  <CostRow
                    label={`Letve za ${OBLOGE[obloga].naziv}`}
                    detail={`${calculations.letveMetara} m · ${izabranaLetva} · ${sBrojem(brojRedova, ['red', 'reda', 'redova'])} · ${formatKg(calculations.ukupnaTezinaLetvi)} kg × ${cenaLetviPoKg.toFixed(2)} €`}
                    value={calculations.ukupnaCenaLetvi}
                  />
                )}
                {calculations.ukupnaCenaAnkera > 0 && (
                  <CostRow
                    label={includeAnkerSraf ? 'Anker šrafovi' : 'Anker ploče'}
                    detail={`${calculations.brojAnkerisanih} × ${includeAnkerSraf ? formatAnkerSrafOpis(ankerSrafData) : 'anker ploča'}`}
                    value={calculations.ukupnaCenaAnkera}
                  />
                )}
</div>
          {imaLetvi && !letveUCeni && <Napomena>Letve {izabranaLetva} nisu u ceni: {letveKolicina}.</Napomena>}
          <Napomena>Zbir {formatPrice(calculations.ukupnaCenaPreZaokruzivanja)} €, zaokružen na višu pedeseticu. Ukupno {formatKg(calculations.ukupnaTezina)} kg, {formatPrice(calculations.cenaPoMetru)} € po kvadratu.</Napomena>
        </Red>
        <Red {...red} id="kilogram" naziv="Cene po kilogramu" vrednost={`${pricePerKg.toFixed(2).replace('.', ',')} €`} ton={ceneIzmenjene ? 'text-red-700' : ''}><div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col text-sm font-medium text-gray-700">
                Cena po kg (€/kg)
                <input
                  type="number"
                  step="0.05"
                  className="mt-1 rounded-lg border border-gray-300 px-3 py-2 font-normal focus:outline-none focus:ring-2 focus:ring-gray-900"
                  value={pricePerKg}
                  onChange={(e) => setPricePerKg(parseFloat(e.target.value) || 0)}
                />
                <span className="mt-1 text-xs font-normal text-gray-500">Za stubove i bindere (podrazumevano {DEFAULT_CENA_PO_KG})</span>
              </label>
              <label className="flex flex-col text-sm font-medium text-gray-700">
                Nabavna cena gvožđa (€/kg)
                <input
                  type="number"
                  step="0.05"
                  className="mt-1 rounded-lg border border-gray-300 px-3 py-2 font-normal focus:outline-none focus:ring-2 focus:ring-gray-900"
                  value={cenaMaterijalaPoKg}
                  onChange={(e) => setCenaMaterijalaPoKg(parseFloat(e.target.value) || 0)}
                />
                <span className="mt-1 text-xs font-normal text-gray-500">Za otpad stubova od 4,5 i 5 m</span>
              </label>
              <label className="flex flex-col text-sm font-medium text-gray-700">
                Cena letvi (€/kg)
                <input
                  type="number"
                  step="0.05"
                  className="mt-1 rounded-lg border border-gray-300 px-3 py-2 font-normal focus:outline-none focus:ring-2 focus:ring-gray-900"
                  value={cenaLetviPoKg}
                  onChange={(e) => setCenaLetviPoKg(parseFloat(e.target.value) || 0)}
                />
                <span className="mt-1 text-xs font-normal text-gray-500">Za letve za panel ili lim (podrazumevano {DEFAULT_CENA_LETVI_PO_KG})</span>
              </label>
              <label className="flex flex-col text-sm font-medium text-gray-700">
                Cena zatega (€/kg)
                <input
                  type="number"
                  step="0.05"
                  className="mt-1 rounded-lg border border-gray-300 px-3 py-2 font-normal focus:outline-none focus:ring-2 focus:ring-gray-900"
                  value={cenaZategaPoKg}
                  onChange={(e) => setCenaZategaPoKg(parseFloat(e.target.value) || 0)}
                />
                <span className="mt-1 text-xs font-normal text-gray-500">Za zatege u krst (podrazumevano {DEFAULT_CENA_ZATEGA_PO_KG})</span>
              </label>
              <label className="flex flex-col text-sm font-medium text-gray-700">
                Naziv projekta (za PDF)
                <input
                  type="text"
                  className="mt-1 rounded-lg border border-gray-300 px-3 py-2 font-normal focus:outline-none focus:ring-2 focus:ring-gray-900"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Opciono"
                />
                <span className="mt-1 text-xs font-normal text-gray-500">Ulazi u ime PDF fajla</span>
              </label>
            </div>
</Red>
        <Red {...red} id="plan" naziv="Raspored stubova" vrednost="odozgo" ton="text-gray-500"><StuboviPlanView
              length={length}
              width={width}
              brojBindera={calculations.brojBindera}
              stubTip={selectedStub?.tip || '100x100'}
              resetkeStrane={calculations.straneSaResetkama}
              resetkeOse={calculations.resetkeOseStubova}
              stubTipResetke={imaStubovaUzResetke ? stubUzResetke?.tip : null}
              kalkanskihPocetak={kalkanskihPocetak}
              kalkanskihKraj={kalkanskihKraj}
              stubTipKalkan={imaKalkanske ? stubKalkan?.tip : null}
              streha={streha}
            /></Red>
        <div className="grid grid-cols-2 gap-2 px-4 py-5">
          <button type="button" onClick={exportToPDF} className="min-h-[48px] rounded-md font-semibold ring-1 ring-inset ring-gray-400">Sačuvaj PDF</button>
          <button type="button" onClick={() => setShowKreirajModal(true)} className="min-h-[48px] rounded-md font-semibold ring-1 ring-inset ring-gray-400">Kreiraj projekat</button>
        </div>
        <Grupa>Provera i temelj</Grupa>
        {statikaUlaz && (
          <RedVeza naziv="Da li drži" vrednost={drzi.tekst} ton={drzi.ton} onClick={() => otvoriStatiku()} />
        )}
        {statikaUlaz && (
          <Red {...red} id="stope" naziv="Betonske stope" vrednost={stopaTekst ? `${cm(stopaTekst.a)} × ${cm(stopaTekst.b)} × ${cm(stopaTekst.h)}` : ''}>
            <BetonskeStope {...statika} promeniTeret={() => otvoriStatiku('teret')} p={podesavanjaStatike} setP={setPodesavanjaStatike} imaLetve={Boolean(letve)} visina={height + (statika.rez ? statika.rez.model.mere.vrh + statika.rez.model.purlinH : 0)} />
          </Red>
        )}

        {/* Stranica nema zaglavlje sajta, pa su veze ovde */}
        <nav className="flex justify-center gap-6 px-4 py-5 text-[15px] text-gray-600">
          <Link href="/" className="py-2 underline underline-offset-4">Početna</Link>
          <Link href="/crtez" className="py-2 underline underline-offset-4">Crtež</Link>
          <Link href="/admin/projekti" className="py-2 underline underline-offset-4">Projekti</Link>
        </nav>
      </div>

      {!analiza && <DonjaTraka
        cena={eur(calculations.ukupnaCena)} opis={`${formatKg(calculations.ukupnaTezina).replace(',', '.')} kg`}
        slika={slikaStanje} tekst={copiedNotification === 'ponuda'} onSlika={() => akcijeRef.current?.kopirajSliku()} onTekst={() => kopirajTekst('ponuda', formatPonudaForEmail())}
      />}

      {/* Modal Kreiraj projekat */}
      {showKreirajModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h2 className="mb-2 text-xl font-semibold">Kreiraj projekat</h2>
            <p className="mb-4 text-sm text-gray-600">
              Svi podaci (dimenzije, stubovi, binderi, rožnjače, cene) i 3D prikaz biće sačuvani u projekat.
            </p>
            <form onSubmit={kreirajProjekatIzKalkulatora} className="space-y-4">
              <label className="flex flex-col text-sm font-medium text-gray-700">
                Naziv projekta *
                <input
                  type="text"
                  value={kreirajNaziv}
                  onChange={(e) => setKreirajNaziv(e.target.value)}
                  placeholder="npr. Hala za Jovanovića"
                  className="mt-1 rounded-lg border border-gray-300 p-2 font-normal focus:outline-none focus:ring-2 focus:ring-gray-900"
                  required
                  autoFocus
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col text-sm font-medium text-gray-700">
                  Datum početka
                  <input
                    type="date"
                    value={kreirajDatumPocetka}
                    onChange={(e) => setKreirajDatumPocetka(e.target.value)}
                    className="mt-1 rounded-lg border border-gray-300 p-2 font-normal focus:outline-none focus:ring-2 focus:ring-gray-900"
                  />
                </label>
                <label className="flex flex-col text-sm font-medium text-gray-700">
                  Rok završetka
                  <input
                    type="date"
                    value={kreirajRok}
                    onChange={(e) => setKreirajRok(e.target.value)}
                    className="mt-1 rounded-lg border border-gray-300 p-2 font-normal focus:outline-none focus:ring-2 focus:ring-gray-900"
                  />
                </label>
              </div>
              <label className="flex flex-col text-sm font-medium text-gray-700">
                Mobilni telefon
                <input
                  type="tel"
                  value={kreirajMobil}
                  onChange={(e) => setKreirajMobil(e.target.value)}
                  placeholder="npr. 063 123 4567"
                  className="mt-1 rounded-lg border border-gray-300 p-2 font-normal focus:outline-none focus:ring-2 focus:ring-gray-900"
                />
              </label>
              <label className="flex flex-col text-sm font-medium text-gray-700">
                Napomena
                <input
                  type="text"
                  value={kreirajNapomena}
                  onChange={(e) => setKreirajNapomena(e.target.value)}
                  placeholder="Opciono"
                  className="mt-1 rounded-lg border border-gray-300 p-2 font-normal focus:outline-none focus:ring-2 focus:ring-gray-900"
                />
              </label>
              <div className="flex gap-2 pt-2">
                <button type="submit" className="flex-1 rounded-lg bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800">
                  Kreiraj
                </button>
                <button type="button" onClick={resetKreirajForm} className="rounded-lg bg-gray-200 px-4 py-2 font-medium text-gray-800 hover:bg-gray-300">
                  Otkaži
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function CostRow({ label, detail, value }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium text-gray-800">{label}</p>
        <p className="break-words text-xs text-gray-500">{detail}</p>
      </div>
      <p className="whitespace-nowrap text-sm font-semibold tabular-nums text-gray-900">{formatPrice(value)} €</p>
    </div>
  )
}
