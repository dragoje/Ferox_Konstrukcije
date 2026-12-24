'use client'

import { Fragment } from 'react'
import { getResetkeDelovi } from '@/lib/kalkulacija'

const metri = (v) => String(Math.round(v * 100) / 100).replace('.', ',')

/**
 * Strana hale sa stubovima po osama. Klik na stub ga uklanja ili vraća; gde stuba nema, preko tog mesta ide rešetka,
 * a između dva susedna stuba ostaje obično polje.
 */
export default function RasporedResetki({ ose, brojBindera, razmak, onChange }) {
  const imaStub = (i) => ose.includes(i)
  const delovi = getResetkeDelovi(ose)
  const uResetki = (i) => delovi.some(({ a, b }) => a <= i && i < b) // polje između osa i i i+1
  const promeni = (i) => {
    const nove = imaStub(i) ? ose.filter((o) => o !== i) : [...ose, i].sort((a, b) => a - b)
    if (getResetkeDelovi(nove).length > 0) onChange(nove)
  }
  const poslednjaResetka = (i) => !imaStub(i) && getResetkeDelovi([...ose, i].sort((a, b) => a - b)).length === 0
  const opis = ose.slice(1).map((b, j) => {
    const n = b - ose[j]
    return `${n > 1 ? 'rešetka' : 'obično polje'} ${metri(n * razmak)} m`
  })
  const najduza = Math.max(...delovi.map(({ a, b }) => (b - a) * razmak))

  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-gray-600">Ili izaberi po stubovima: klikni stub da ga skloniš ili vratiš</p>
      <div className="overflow-x-auto pb-1">
        <div className="flex min-w-min items-center py-1">
          {Array.from({ length: brojBindera }, (_, i) => {
            const krajnji = i === 0 || i === brojBindera - 1
            return (
              <Fragment key={i}>
                <button
                  type="button"
                  aria-pressed={imaStub(i)}
                  aria-label={`Osa ${i + 1}: ${imaStub(i) ? 'ima stub' : 'bez stuba'}`}
                  title={krajnji ? 'Krajnji stub uvek ostaje' : poslednjaResetka(i) ? 'Mora da ostane bar jedna rešetka' : undefined}
                  disabled={krajnji || poslednjaResetka(i)}
                  onClick={() => promeni(i)}
                  className={`h-9 w-9 shrink-0 rounded border text-xs font-semibold tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-1 disabled:cursor-not-allowed ${
                    imaStub(i)
                      ? `border-gray-900 bg-gray-900 text-white ${krajnji ? 'opacity-60' : 'hover:bg-gray-700'}`
                      : 'border-dashed border-gray-400 bg-white text-gray-500 enabled:hover:border-gray-700'
                  }`}
                >
                  {i + 1}
                </button>
                {i < brojBindera - 1 && (
                  <span aria-hidden className={`min-w-[14px] flex-1 ${uResetki(i) ? 'h-2 border-y-2 border-blue-700' : 'h-0.5 bg-gray-300'}`} />
                )}
              </Fragment>
            )
          })}
        </div>
      </div>
      <p className="mt-1.5 text-xs text-gray-600">{opis.join(' + ')}</p>
      {najduza > 16 && (
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
          Rešetka od {metri(najduza)} m je duga. Ostavite još jedan stub ili povećajte visinu rešetke.
        </p>
      )}
    </div>
  )
}
