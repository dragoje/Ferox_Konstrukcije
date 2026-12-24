'use client'

import { Fragment, useState, useEffect, useRef } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import jsPDF from 'jspdf'
import Shed3DVisualization from './Shed3DVisualization'
import StuboviPlanView from './StuboviPlanView'
import PoljaZidova from './PoljaZidova'
import RasporedResetki from './RasporedResetki'
import { Card, Field, OptionButtons, Stepper, SuggestedLegend, Collapsible, DodatneOpcije, CopyIcon, CheckIcon, DownloadIcon, PlusIcon } from './ui'
import {
  STUBOVI_PO_DUZINI,
  STUBOVI_KALKAN_MANJI,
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
  izdrziPrepust,
} from '@/lib/kalkulacija'
import { addProjekat } from '@/lib/projektiStorage'

const DEFAULT_CENA_PO_KG = 1.6
const DEFAULT_CENA_MATERIJALA_PO_KG = 0.93 // 109 din/kg, decembar 2026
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
  const summaryRef = useRef(null)
  const [summaryVisible, setSummaryVisible] = useState(true)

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
  const [width, setWidth] = useState(5)
  const [length, setLength] = useState(6)
  const [height, setHeight] = useState(2.5)
  const [padKrova, setPadKrova] = useState(1)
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
  const [strehaTip, setStrehaTip] = useState('uvuceni') // 'uvuceni' | 'pojas'
  const [strehaCm, setStrehaCm] = useState({ uvuceni: STREHA.uvuceni.podrazumevana, pojas: STREHA.pojas.podrazumevana })
  const [imaZatege, setImaZatege] = useState(false)
  const [binderTip, setBinderTip] = useState(null) // jedna voda: 'trougao' | 'paralelna'; null = po širini
  const [vezaBindera, setVezaBindera] = useState('strana') // paralelna rešetka: 'strana' (između stubova) | 'vrh' (na stubovima)
  const [stubVisiIndex, setStubVisiIndex] = useState(null) // viša strana uz paralelnu rešetku; null = predlog
  const [zategaTip, setZategaTip] = useState('fi16') // ključ iz TIPOVI_ZATEGA
  const [izmeneZatega, setIzmeneZatega] = useState({}) // ključ polja → X (true/false)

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
    if (newWidth !== width) setBrojKalkanskihPoStrani(null)
    if (newHeight !== height) setBrojRedovaLetvi(null)
    setLength(newLength)
    setWidth(newWidth)
    setHeight(newHeight)
    setDimenzijeConfirmed(true)
  }

  // Dok se kuca: čim je unos ispravan, odmah preračunaj (bez prepisivanja polja)
  const handleDimenzijeChange = (raw) => {
    const value = normalizujDimenzije(raw)
    setDimenzijeInput(value)
    setDimenzijeError(null)
    const result = parseDimenzije(value)
    if (!result.error) commitDimenzije(result)
  }

  // Na Enter / izlazak iz polja: formatiraj unos ili prikaži grešku
  const applyDimenzije = (rawInput) => {
    const input = normalizujDimenzije(rawInput).replace(/[x.]+$/, '') // "12x6x3." → "12x6x3"
    const confirmedText = dimenzijeConfirmed ? formatDimenzije(length, width, height) : ''
    if (!input.trim()) {
      setDimenzijeError(null)
      setDimenzijeInput(confirmedText)
      return
    }
    const result = parseDimenzije(input)
    if (result.error) {
      setDimenzijeError(result.error)
      setDimenzijeInput(confirmedText)
      return
    }
    commitDimenzije(result)
    setDimenzijeInput(formatDimenzije(result.length, result.width, result.height))
    setDimenzijeError(null)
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
  const binderData = getBinderSaDodatkom(
    binderVarijante[Math.min(binderNivo, binderVarijante.length - 1)] || null,
    paralelna && !saStrane ? POJAS_NA_VRHU_STUBA[widthCategory] : 0
  )
  const dostupniBinderi = binderData?.profili || []
  const binderVisinaCm = paralelna ? binderData.visina : null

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

  // --- Streha: uvučeni stubovi ili produžen gornji pojas ---
  const imaStrehu = strehaStrane !== 'bez'
  const strehaMax = strehaTip === 'uvuceni' ? Math.floor((width * 100) / 3 / 10) * 10 : STREHA.pojas.max
  const strehaDuzina = Math.min(strehaCm[strehaTip], strehaMax) / 100
  const streha = imaStrehu
    ? { tip: strehaTip, napred: strehaStrane === 'pozadi' ? 0 : strehaDuzina, pozadi: strehaStrane === 'napred' ? 0 : strehaDuzina }
    : null
  const sirinaZidova = getSirinaIzmedjuZidova(width, streha)
  const strehaGde = { napred: 'sa prednje strane', pozadi: 'sa zadnje strane', obe: 'sa obe duže strane' }[strehaStrane]
  const strehaM = String(strehaDuzina).replace('.', ',')
  const pojasBindera = dostupniBinderi[0]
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
  const letve = imaLetve
    ? getLetveRaspored({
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
      })
    : null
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
  const zatege = imaZatege
    ? getZategeRaspored({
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
      })
    : null
  const zatega = TIPOVI_ZATEGA[zategaTip]
  // Polja koja su kod letvi ostavljena otvorena (vrata), a u njih je stavljen X
  const zategePrekoVrata = zatege && letve
    ? zatege.zidovi.flatMap((zid, z) =>
        letve.zidovi[z].brojIzabranih === 0
          ? []
          : zid.polja.flatMap((polje, i) => (polje.izabrano && !letve.zidovi[z].polja[i].izabrano ? [`${zid.naziv.toLowerCase()}, polje ${i + 1}`] : []))
      )
    : []

  const calculations = izracunajKonstrukciju({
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
  })
  const imaKalkanske = calculations.brojKalkanskih > 0
  const imaLetvi = calculations.letveMetara > 0
  const imaIzabranihZatega = zatege?.brojX > 0
  const zategeOpis = `${zatega.naziv} ${zatega.opis}`
  const letveKolicina = `${calculations.letveMetara} m · ${sBrojem(calculations.letveSipki, ['šipka', 'šipke', 'šipki'])} od 6 m · ${formatKg(calculations.ukupnaTezinaLetvi)} kg`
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

  // Donja traka sa cenom se pojavljuje tek kada rezime nije na ekranu
  useEffect(() => {
    const el = summaryRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setSummaryVisible(entry.isIntersecting), { threshold: 0.15 })
    observer.observe(el)
    return () => observer.disconnect()
  }, [isLoaded, isAdmin])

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
      doc.text(`Tip: ${binderData.nosivost} nosivost${paralelna ? `, paralelna resetka ${binderVisinaCm} cm` : ''}`, 20, yPos)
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
        `${strehaTip === 'uvuceni' ? 'Uvuceni stubovi' : 'Produzen gornji pojas'}: ${strehaM} m, ${strehaGde}`,
        strehaTip === 'uvuceni' ? `Sirina izmedju stubova (spolja): ${formatM(sirinaZidova)} m` : `Dodatnih roznjaca: ${calculations.dodatneRoznjace}`,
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
      ponudaText += `Binderi: ${dostupniBinderi[0].tip} x ${dostupniBinderi[0].debljina}${paralelna ? `, paralelna rešetka visine ${binderVisinaCm} cm` : ''}\n`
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

  const copyPonudaToClipboard = async () => {
    const ponudaText = formatPonudaForEmail()
    const showCopied = () => {
      setCopiedNotification(true)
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
      tipBindera: dostupniBinderi.length > 0 ? `${dostupniBinderi[0].tip} x ${dostupniBinderi[0].debljina}${paralelna ? `, paralelna rešetka ${binderVisinaCm} cm, ispod rešetke ${metriTekst(height)} i ${metriTekst(visaSvetla)} m` : ''}` : null,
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
      streha: imaStrehu ? `${strehaTip === 'uvuceni' ? 'uvučeni stubovi' : 'produžen gornji pojas'} ${strehaM} m, ${strehaGde}` : null,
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

  const aktivneOpcije = [
    imaStrehu && `Streha ${strehaM} m`,
    calculations.brojResetki > 0 && `Rešetke ${calculations.brojResetki}`,
    imaKalkanske && `Kalkanski ${calculations.brojKalkanskih}`,
    imaLetvi && `Letve za ${OBLOGE[obloga].naziv}`,
    zatege?.brojX > 0 && `Zatege ${zatege.brojX} × X`,
  ].filter(Boolean)

  const kopirajDugme = (className) => (
    <button
      type="button"
      onClick={copyPonudaToClipboard}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-2 ${
        copiedNotification ? 'bg-green-700 text-white' : 'bg-gray-900 text-white hover:bg-gray-800'
      } ${className}`}
    >
      {copiedNotification ? <CheckIcon /> : <CopyIcon />}
      {copiedNotification ? 'Kopirano!' : 'Kopiraj ponudu'}
    </button>
  )

  return (
    <div className="bg-gray-100 min-h-screen font-sans text-gray-800">
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:pt-8">
        <h1 className="mb-5 text-2xl font-bold text-gray-900">Kalkulator hale</h1>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* Konfiguracija */}
          <Card title="Konfiguracija" actions={<SuggestedLegend />}>
            <Field
              label="Dimenzije hale"
              hint={
                dimenzijeError ? (
                  <span className="text-red-600">{dimenzijeError}</span>
                ) : dimenzijeConfirmed ? (
                  <>
                    Dužina <strong className="text-gray-700">{length} m</strong> · Širina <strong className="text-gray-700">{width} m</strong> · Visina <strong className="text-gray-700">{height} m</strong>
                  </>
                ) : (
                  'Dužina × širina × visina u metrima, npr. 20x6x3. Na telefonu umesto x kucaj tačku: 20.6.3'
                )
              }
            >
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                className={`w-full rounded-lg border px-3 py-2 text-lg font-semibold tabular-nums tracking-wide focus:outline-none focus:ring-2 focus:ring-gray-900 sm:max-w-xs ${
                  dimenzijeError ? 'border-red-500' : 'border-gray-300'
                }`}
                value={dimenzijeInput}
                onChange={(e) => handleDimenzijeChange(e.target.value)}
                onBlur={() => applyDimenzije(dimenzijeInput)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    applyDimenzije(dimenzijeInput)
                    e.target.blur()
                  }
                }}
                placeholder="20x6x3"
                aria-label="Dimenzije hale (dužina x širina x visina)"
              />
            </Field>

            <Field label="Pad krova">
              <div className="sm:max-w-xs">
                <OptionButtons
                  ariaLabel="Pad krova"
                  stretch
                  value={padKrova}
                  onChange={setPadKrova}
                  options={[
                    { value: 1, label: 'Jedna voda' },
                    { value: 2, label: 'Dve vode' },
                  ]}
                />
              </div>
            </Field>

            <Field
              label="Stubovi"
              hint={
                selectedStub && (
                  <>
                    Dužina stuba {saStrane ? metriTekst(visinaNizih) : stubDuzina} m{nizaPreko6 ? ' (nastavlja se)' : ''} · {calculations.tezinaStuba} kg po stubu · ploča {selectedStub.ploca} € ·{' '}
                    {imaVisih ? `${calculations.brojBindera} kom na nižoj strani` : imaStubovaUzResetke ? `${calculations.brojStubovaObicnih} kom + ${calculations.brojStubovaUzResetke} uz rešetke` : `${calculations.brojStubova} kom`}
                  </>
                )
              }
            >
              <OptionButtons
                ariaLabel="Profil stuba"
                value={selectedStubIndex}
                onChange={setSelectedStubIndex}
                options={dostupniStubovi.map((stub, index) => ({
                  value: index,
                  label: stub.tip,
                  sub: stub.debljina,
                  suggested: index === suggestedStubIndex,
                }))}
              />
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
            </Field>

            {paralelniBinderi && (
              <Field
                label="Oblik bindera"
                hint={paralelna
                  ? `Rešetka visine ${binderVisinaCm} cm prati pad krova. Svetla visina ispod nje je ${metriTekst(height)} m na nižoj i ${metriTekst(visaSvetla)} m na višoj strani.`
                  : 'Donji pojas je vodoravan, svi stubovi su iste visine.'}
              >
                <OptionButtons
                  ariaLabel="Oblik bindera"
                  value={paralelna ? 'paralelna' : 'trougao'}
                  onChange={setBinderTip}
                  options={[
                    { value: 'paralelna', label: 'Paralelna rešetka', suggested: suggestedBinderTip === 'paralelna' },
                    { value: 'trougao', label: 'Trougao' },
                  ]}
                />
              </Field>
            )}

            {paralelna && (
              <Field
                label="Veza sa stubom"
                hint={saStrane
                  ? `Gornji pojas leži na stubu, a donji se šrafi za njega sa strane. Stubovi su ${metriTekst(visinaNizih)} i ${metriTekst(visinaVise)} m.`
                  : vezaBindera === 'strana'
                    ? 'Kod uvučenih stubova rešetka leži na stubovima.'
                    : `Cela rešetka leži na stubovima od ${metriTekst(visinaNizih)} i ${metriTekst(visinaVise)} m. Stubovi se više savijaju od vetra.`}
              >
                <OptionButtons
                  ariaLabel="Veza rešetke sa stubom"
                  value={vezaBindera}
                  onChange={setVezaBindera}
                  options={[
                    { value: 'strana', label: 'Sa strane stuba', suggested: true },
                    { value: 'vrh', label: 'Na vrhu stuba' },
                  ]}
                />
              </Field>
            )}

            {imaVisih && (
              <Field
                label="Viši stubovi"
                hint={`Prednja strana, ${visinaViseTekst} m · ${calculations.brojBindera} kom · ${calculations.tezinaVisegStuba} kg po stubu${stubVisi?.nastavljen ? ' · duži od šipke od 6 m, pa se nastavljaju' : ''}`}
              >
                <OptionButtons
                  ariaLabel="Profil viših stubova"
                  value={stubVisiIdx}
                  onChange={setStubVisiIndex}
                  options={stuboviVisi.map((stub, index) => ({ value: index, label: stub.tip, sub: stub.debljina, suggested: index === suggestedStubVisiIndex }))}
                />
              </Field>
            )}

            <Field label="Broj bindera" hint={`Razmak između stubova ${razmakIzmedjuStubova.toFixed(2)} m`}>
              <OptionButtons ariaLabel="Broj bindera" value={finalBrojBindera} onChange={setBrojBindera} options={brojBinderaOpcije} />
            </Field>

            <Field
              label="Nosivost bindera"
              hint={
                binderData && (
                  <>
                    {binderData.masa} kg po binderu · {dostupniBinderi.map((p) => `${profilOpis(p)} (${p.duzina} m)`).join(' + ')} · {calculations.brojRoznjacaPoBinderu} rožnjača po binderu
                  </>
                )
              }
            >
              <OptionButtons
                ariaLabel="Nosivost bindera"
                value={Math.min(binderNivo, binderVarijante.length - 1)}
                onChange={setBinderNivo}
                options={binderVarijante.map((v, index) => ({ value: index, label: v.nosivost }))}
              />
            </Field>

            <Field
              label="Rožnjače"
              hint={
                roznjacaData ? (
                  <>
                    {tipRoznjace} × 2.8mm · {roznjacaData.masa} kg/m · {roznjacaData.cenaPoMetru} €/m · predlog za razmak {razmakIzmedjuStubova.toFixed(2)} m: {suggestedTipRoznjace}
                  </>
                ) : (
                  <span className="text-red-600">Tip {tipRoznjace} nema cenu u cenovniku, pa se rožnjače računaju 0 €. Izaberite tip ručno.</span>
                )
              }
            >
              <OptionButtons
                ariaLabel="Tip rožnjače"
                value={tipRoznjace}
                onChange={setTipRoznjace}
                options={Object.keys(ROZNJACE).map((tip) => ({ value: tip, label: tip, suggested: tip === suggestedTipRoznjace }))}
              />
            </Field>

            <DodatneOpcije title="Dodatne opcije" aktivno={aktivneOpcije}>
              <Field
                label="Rešetke umesto stubova"
                hint={
                  resetkeOpcije.length === 0 ? (
                    'Potrebna su bar 3 bindera.'
                  ) : calculations.brojResetki > 0 ? null : (
                    'Rešetkasti nosač zamenjuje stubove na dužoj strani; stubovi ostaju samo na njegovim krajevima.'
                  )
                }
              >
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
              </Field>

              <Field label="Streha" hint={imaStrehu ? null : 'Uvučeni stubovi ispod istog krova, ili gornji pojas produžen preko stubova.'}>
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
                          : `Krov prelazi preko stubova. Dodato: ${sBrojem(calculations.dodatneRoznjace, ['rožnjača', 'rožnjače', 'rožnjača'])} i ${calculations.tezinaPrepusta} kg po binderu, uračunato u cenu.`}
                      </p>
                    </div>
                    {prepustPredugacak && (
                      <p className="rounded-md bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                        Pojas {pojasBindera.tip}×{pojasBindera.debljina} je preslab za prepust od {strehaM} m pri razmaku bindera {razmakIzmedjuStubova.toFixed(2)} m (sneg 1 kN/m²). Skratite strehu, uzmite jači binder ili dodajte kosnik.
                      </p>
                    )}
                  </div>
                )}
              </Field>

              <Field
                label="Kalkanski stubovi"
                hint={kalkani === 'bez' ? 'Stubovi između ugaonih, na čelu hale. Idu do donjeg pojasa bindera.' : null}
              >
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
              </Field>

              <Field
                label="Letve za zidove"
                hint={imaLetve ? null : 'Horizontalni profili za uspravno postavljen panel ili lim.'}
              >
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
              </Field>

              <Field label="Zatege u krst (X)" hint={imaZatege ? null : 'Ukrućenje u krovu, na dužim stranama i na kalkanima. Računa se po kilogramu.'}>
                <OptionButtons
                  ariaLabel="Zatege u krst"
                  value={imaZatege}
                  onChange={setImaZatege}
                  options={[
                    { value: false, label: 'Bez' },
                    { value: true, label: 'Izaberi polja' },
                  ]}
                />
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
              </Field>
            </DodatneOpcije>
          </Card>

          {/* Rezime sa cenom */}
          <aside ref={summaryRef} className="lg:sticky lg:top-20">
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Cena konstrukcije</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-gray-900">{formatPrice(calculations.ukupnaCena)} €</p>
              <p className="mt-1 text-sm text-gray-600">
                {length} × {width} × {height} m · {padKrovaTekst} · {calculations.povrsinaHale} m²
              </p>
              {!dimenzijeConfirmed && (
                <p className="mt-2 rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                  Dimenzije još nisu unete: prikazana je cena za podrazumevanu halu.
                </p>
              )}

              <div className="mt-4 divide-y divide-gray-100 border-y border-gray-100">
                <CostRow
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
                  detail={`${calculations.brojBindera} × ${calculations.tezinaBindera} kg · ${binderData?.nosivost?.toLowerCase()} nosivost${paralelna ? ` · rešetka ${binderVisinaCm} cm` : ''}${calculations.tezinaPrepusta > 0 ? ' · sa strehom' : ''}`}
                  value={calculations.ukupnaCenaBindera}
                />
                <CostRow
                  label="Rožnjače"
                  detail={`${calculations.ukupanBrojRoznjaca} m · ${tipRoznjace} · ${formatKg(calculations.ukupnaTezinaRoznjaca)} kg${calculations.dodatneRoznjace > 0 ? ` · +${calculations.dodatneRoznjace} za strehu` : ''}`}
                  value={calculations.ukupnaCenaRoznjaca}
                />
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

              {imaLetvi && !letveUCeni && (
                <div className="mt-3 rounded-md bg-gray-50 px-2.5 py-2 text-xs text-gray-600">
                  <p className="font-medium text-gray-900">Letve {izabranaLetva} × 2.8mm · nisu u ceni</p>
                  <p className="mt-0.5 tabular-nums">{letveKolicina}</p>
                </div>
              )}

              <div className="mt-3 space-y-0.5 text-xs text-gray-500">
                <p>
                  Zbir {formatPrice(calculations.ukupnaCenaPreZaokruzivanja)} € → zaokruženo na višu pedeseticu
                </p>
                <p>
                  {formatPrice(calculations.cenaPoMetru)} €/m² · {formatKg(calculations.ukupnaTezina)} kg · {pricePerKg.toFixed(2)} €/kg
                </p>
              </div>

              {kopirajDugme('mt-4 w-full px-4 py-3 text-sm')}
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={exportToPDF}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
                >
                  <DownloadIcon />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => setShowKreirajModal(true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-700 px-3 py-2 text-sm font-medium text-white hover:bg-red-800"
                >
                  <PlusIcon />
                  Projekat
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 border-t border-gray-100 pt-3 text-sm">
                <span className="text-gray-500">Idi na:</span>
                <button type="button" onClick={() => scrollToSection('sekcija-ponuda')} className="font-medium text-red-700 hover:underline">Ponuda</button>
                <button type="button" onClick={() => scrollToSection('sekcija-3d')} className="font-medium text-red-700 hover:underline">3D prikaz</button>
                <button type="button" onClick={() => scrollToSection('sekcija-plan-stubova')} className="font-medium text-red-700 hover:underline">Plan stubova</button>
                <button type="button" onClick={() => scrollToSection('sekcija-ankerisanje')} className="font-medium text-red-700 hover:underline">Ankerisanje</button>
              </div>
            </div>
          </aside>
        </div>

        <div className="mt-5 space-y-5">
          {/* Ponuda */}
          <Card
            id="sekcija-ponuda"
            title="Ponuda"
            subtitle="Tekst koji se kopira za kupca"
            actions={kopirajDugme('px-3 py-2 text-sm')}
          >
            <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm leading-relaxed">
              {ponudaParagrafi.map((paragraf, i) => (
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
          </Card>

          {/* 3D Vizualizacija */}
          <Card id="sekcija-3d" title="3D prikaz hale" className="isolate">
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
              binderSaStrane={saStrane}
              stubTipVisi={paralelna ? stubVisi?.tip : null}
              brojAnkerPloca={includeAnkerPloca ? calculations.brojAnkerisanih : 0}
              statikaUlaz={selectedStub && dostupniBinderi.length > 1 ? {
                length,
                width,
                height,
                padKrova,
                brojBindera: calculations.brojBindera,
                brojRoznjaca: calculations.brojRoznjacaPoBinderu,
                binderProfili: dostupniBinderi,
                stub: { tip: selectedStub.tip, debljina: selectedStub.debljina },
                stubR: stubUzResetke ? { tip: stubUzResetke.tip, debljina: stubUzResetke.debljina } : null,
                stubK: imaKalkanske ? { tip: stubKalkan.tip, debljina: stubKalkan.debljina } : null,
                roznjacaTip: tipRoznjace,
                resetkeStrane: calculations.straneSaResetkama,
                resetkeOse: calculations.resetkeOseStubova,
                resetkaProfili: resetkaData.profili,
                resetkaVisinaCm: resetkaVisina,
                kalkanskihPocetak,
                kalkanskihKraj,
                streha,
                binderVisinaCm,
                binderSaStrane: saStrane,
                stubV: paralelna && stubVisi ? { tip: stubVisi.tip, debljina: stubVisi.debljina } : null,
                letve,
                zatege,
                zategaTip,
                krov: obloga === 'lim' ? 'lim' : 'panel',
              } : null}
              onCaptureReady={(fn) => { capture3DRef.current = fn }}
            />
          </Card>

          {/* Plan stubova */}
          <Card
            id="sekcija-plan-stubova"
            title="Pozicije stubova (ptičiji prikaz)"
            subtitle="Raspored stubova po središnjim osama: prati dimenzije, broj bindera i profil stuba."
          >
            <StuboviPlanView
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
            />
          </Card>

          {/* Ankerisanje */}
          <Card id="sekcija-ankerisanje" title="Ankerisanje" subtitle="Po defaultu ankeri nisu uključeni u cenu.">
            <OptionButtons ariaLabel="Ankerisanje" value={ankerisanje} onChange={setAnkerisanje} options={ankerOpcije} />
            <p className="mt-2 text-xs text-gray-500">
              {includeAnkerSraf && ankerSrafData
                ? `${formatAnkerSrafOpis(ankerSrafData)} · ${calculations.brojAnkerisanih} kom · ukupno ${formatPrice(calculations.ukupnaCenaAnkerSraf)} €`
                : includeAnkerPloca
                  ? `${ANKER_PLOCA_OPIS} · ${calculations.brojAnkerisanih} kom · ukupno ${formatPrice(calculations.ukupnaCenaAnkerPloca)} €`
                  : 'Ankeri nisu uključeni u cenu ni u tekst ponude.'}
            </p>
          </Card>

          {/* Ostali parametri */}
          <Collapsible
            id="sekcija-ostali-parametri"
            title="Ostali parametri"
            meta={
              <>
                {ceneIzmenjene && <span className="mr-2 rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">izmenjeno</span>}
                {pricePerKg.toFixed(2)} €/kg · nabavna {cenaMaterijalaPoKg.toFixed(2)} €/kg
              </>
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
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
          </Collapsible>
        </div>

        {/* Traka sa cenom: vidi se kada rezime nije na ekranu */}
        <div
          className={`sticky bottom-0 z-30 -mx-4 mt-5 transition-all duration-200 sm:mx-0 ${
            summaryVisible ? 'pointer-events-none translate-y-3 opacity-0' : 'opacity-100'
          }`}
          aria-hidden={summaryVisible}
        >
          <div className="flex items-center gap-3 border-t border-gray-200 bg-white/95 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur sm:mb-4 sm:rounded-xl sm:border">
            <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="min-w-0 flex-1 text-left" title="Nazad na vrh">
              <span className="block text-lg font-bold tabular-nums text-gray-900">{formatPrice(calculations.ukupnaCena)} €</span>
              <span className="block truncate text-xs text-gray-500">
                {length} × {width} × {height} m · {padKrovaTekst}
              </span>
            </button>
            {kopirajDugme('shrink-0 px-4 py-2.5 text-sm')}
          </div>
        </div>
        <div className="h-6" />
      </div>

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
