'use client'

const TEKST_LETVE = { da: 'zatvoreno (letve)', ne: 'otvoreno (vrata)', sve: 'Zatvori sve', nista: 'Otvori sve' }

/**
 * Osnova hale odozgo: svako dugme je jedno polje zida (prostor između dva stuba), a uz `krov` i polja krova u sredini.
 * Klik uključuje ili isključuje polje.
 */
export default function PoljaZidova({ zidovi, krov = null, tekst = TEKST_LETVE, onChange }) {
  const zid = Object.fromEntries(zidovi.map((z) => [z.id, z]))
  const promeni = (polja, izabrano) => onChange(Object.fromEntries(polja.map((p) => [p.kljuc, izabrano])))

  const polje = (z, p, i, uspravno = false) => (
    <button
      key={p.kljuc}
      type="button"
      aria-pressed={p.izabrano}
      aria-label={`${z.naziv}, polje ${i + 1}: ${p.izabrano ? tekst.da : tekst.ne}`}
      title={`${z.naziv}, polje ${i + 1} (${p.sirina.toFixed(2)} m)`}
      onClick={() => promeni([p], !p.izabrano)}
      style={{ flexGrow: p.sirina, flexBasis: 0 }}
      className={`rounded border text-xs font-semibold tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-1 ${
        uspravno ? 'min-h-[30px] w-9' : 'h-9 min-w-[28px]'
      } ${p.izabrano ? 'border-gray-900 bg-gray-900 text-white' : 'border-dashed border-gray-400 bg-white text-gray-500 hover:border-gray-700'}`}
    >
      {i + 1}
    </button>
  )

  const celaStrana = (z) => {
    const sve = z.brojIzabranih === z.polja.length
    return (
      <button
        key={z.id}
        type="button"
        onClick={() => promeni(z.polja, !sve)}
        className="flex min-h-[40px] items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-left text-xs hover:bg-gray-50"
      >
        <span className="font-medium text-gray-800">{z.naziv}</span>
        <span className="shrink-0 text-red-700">{sve ? tekst.nista : tekst.sve}</span>
      </button>
    )
  }

  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div className="grid min-w-min grid-cols-[auto_minmax(0,1fr)_auto] gap-1.5">
          <span />
          <div className="flex gap-1">{zid.pozadi.polja.map((p, i) => polje(zid.pozadi, p, i))}</div>
          <span />

          <div className="flex min-h-[110px] flex-col gap-1">{zid.pocetak.polja.map((p, i) => polje(zid.pocetak, p, i, true))}</div>
          <div className="flex flex-col justify-center rounded bg-gray-100 text-center text-xs leading-relaxed text-gray-500">
            <span>zadnja strana</span>
            {krov ? (
              <>
                <div className="my-1 flex gap-1">{krov.polja.map((p, i) => polje(krov, p, i))}</div>
                <span className="font-medium text-gray-700">← početak · krov · kraj →</span>
              </>
            ) : (
              <span className="my-1 font-medium text-gray-700">← početak · kraj →</span>
            )}
            <span>prednja strana</span>
          </div>
          <div className="flex min-h-[110px] flex-col gap-1">{zid.kraj.polja.map((p, i) => polje(zid.kraj, p, i, true))}</div>

          <span />
          <div className="flex gap-1">{zid.napred.polja.map((p, i) => polje(zid.napred, p, i))}</div>
          <span />
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-gray-900" />{tekst.da}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-dashed border-gray-400" />{tekst.ne}</span>
      </div>
      <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">{[...zidovi, ...(krov ? [krov] : [])].map(celaStrana)}</div>
    </div>
  )
}
