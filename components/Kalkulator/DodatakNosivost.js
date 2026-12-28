'use client'

import { dovoljnoZaTekst, kolikoDrzi, tekstNosivosti } from '@/lib/nosivostTekst'
import { faktorTekst } from './sigurnost'
import { Napomena } from './novi'

const VEZA = 'min-h-[44px] text-left text-[15px] font-semibold text-red-700 underline underline-offset-4'

const Varijanta = ({ naziv, opis, cena, udeo, ton }) => (
  <div className="flex items-start justify-between gap-3 border-t border-gray-200 py-2.5">
    <dt className="min-w-0">
      <span className="block text-base font-semibold leading-tight">{naziv}</span>
      {opis && <span className="mt-0.5 block text-sm leading-snug text-gray-600">{opis}</span>}
    </dt>
    <dd className="flex shrink-0 gap-3 text-base font-bold tabular-nums"><span>{cena}</span><span className={`w-11 text-right ${ton}`}>{faktorTekst(udeo)}×</span></dd>
  </div>
)

/**
 * Tekst za kupca o nosivosti, uz cenu varijante koja ispunjava propis kad je hala ispod njega.
 * najslabije: { naziv, udeo }; nalaz: { jaca } iz useNosivost, prazno dok se računa.
 */
export default function DodatakNosivost({ statika, p, najslabije, poPropisu, nalaz, zategeInfo, cena, eur, kopirano, onKopiraj, onTeret, onPojacanja, onJaca }) {
  const { rez, racuna, greska } = statika
  if (!rez) return <p className="text-[15px] text-gray-700">{greska ? 'Proračun nije uspeo.' : 'Računam...'}</p>
  if (!rez.kontrole.ok) return <p className="text-[15px] text-gray-700">Samoprovera proračuna se ne slaže, pa se tekst ne pravi.</p>
  const { jaca } = nalaz
  if (!poPropisu && jaca === undefined) return <p className="text-[15px] text-gray-700" role="status">Računam koliko bi koštala varijanta po propisu...</p>

  const { udeo } = najslabije
  const drzi = kolikoDrzi(rez, udeo)
  const zatege = zategeInfo.izabrane ? (rez.model.cfg.zatege?.brojX > 0 ? { uCeni: true } : null) : { cena: zategeInfo.cena }
  const tekst = poPropisu || dovoljnoZaTekst(drzi)
    ? tekstNosivosti({ rez, p, zatege, faktor: faktorTekst(udeo), ispod: poPropisu ? null : { udeo, cena, jaca: jaca && { ...jaca, faktor: faktorTekst(jaca.udeo), saZategama: jaca.izbor.xKrov || jaca.izbor.xDva } } }) : null
  return (
    <>
      {!poPropisu && (
        <div className="mb-4">
          <div className="mb-1 flex justify-between text-sm text-gray-600"><span>Samo za tebe</span><span>Cena i faktor</span></div>
          <dl className="border-b border-gray-200">
            <Varijanta naziv="Ova hala" opis={`najslabije: ${najslabije.naziv}`} cena={eur(cena)} udeo={udeo} ton={udeo > 1 ? 'text-red-700' : 'text-amber-800'} />
            {jaca && <Varijanta naziv="Po propisu" opis={jaca.opis.join(', ')} cena={eur(jaca.cena)} udeo={jaca.udeo} ton="text-green-700" />}
          </dl>
          {jaca
            ? <button type="button" onClick={() => onJaca(jaca.izbor)} className="mt-3 min-h-[48px] w-full rounded-md bg-white text-base font-semibold ring-1 ring-inset ring-gray-400">Pređi na varijantu po propisu, +{eur(jaca.cena - cena)}</button>
            : <button type="button" onClick={onPojacanja} className={`mt-1 ${VEZA}`}>Nisam našao dovoljno pojačanje. Pogledaj pojedinačna</button>}
          <p className="mt-3 text-[15px] leading-snug text-gray-700">
            {udeo > 1
              ? `Faktor ${faktorTekst(udeo)} znači da bez ikakve rezerve drži ${Math.floor(100 / udeo)}% od 50-godišnjeg snega i vetra. Kad bi baš toliki došli, mogla bi da se ošteti ili padne, i to kupcu piše.`
              : `Faktor ${faktorTekst(udeo)} znači da drži 50-godišnji sneg i vetar, ali sa manjom rezervom od propisane.`}
          </p>
        </div>
      )}
      {tekst ? (
        <>
          <div className="space-y-3 rounded-md bg-white p-3 text-[15px] leading-relaxed ring-1 ring-inset ring-gray-200">
            {tekst.split('\n\n').map((paragraf, i) => <p key={i} className={`whitespace-pre-line ${i === 0 ? 'font-semibold' : ''}`}>{paragraf}</p>)}
          </div>
          <button
            type="button" disabled={racuna} onClick={() => onKopiraj(tekst)}
            className={`mt-3 min-h-[50px] w-full rounded-md text-[17px] font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 disabled:opacity-60 ${kopirano ? 'bg-green-700' : 'bg-red-600'}`}
          >
            {kopirano ? 'Kopirano' : racuna ? 'Računam...' : 'Kopiraj ovaj tekst'}
          </button>
        </>
      ) : <p className="text-[15px] leading-relaxed text-gray-700">Sa celom rezervom ova hala drži sneg do {drzi.sneg} kg po kvadratu i vetar do {drzi.vetar} km/h, a jači tu dolazi skoro svake godine. Zato tekst za kupca pravim tek kad se malo pojača.</p>}
      <Napomena>
        {p.rucno ? 'Teret je izabran po jačini, bez mesta. ' : `Sneg i vetar su za mesto ${p.mesto}. `}
        <button type="button" onClick={onTeret} className={VEZA}>Promeni mesto kupca</button>
      </Napomena>
    </>
  )
}
