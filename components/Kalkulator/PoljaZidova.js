'use client'

/**
 * Osnova hale odozgo: svako dugme je jedno polje zida (prostor između dva stuba).
 * Klik zatvara polje (letve za panel ili lim) ili ga ostavlja otvoreno (vrata).
 */
export default function PoljaZidova({ zidovi, onChange }) {
  const zid = Object.fromEntries(zidovi.map((z) => [z.id, z]))
  const promeni = (polja, zatvoreno) => onChange(Object.fromEntries(polja.map((p) => [p.kljuc, zatvoreno])))

  const polje = (z, p, i, uspravno) => (
    <button
      key={p.kljuc}
      type="button"
      aria-pressed={p.zatvoreno}
      aria-label={`${z.naziv}, polje ${i + 1}: ${p.zatvoreno ? 'zatvoreno' : 'otvoreno'}`}
      title={`${z.naziv}, polje ${i + 1} (${p.sirina.toFixed(2)} m)`}
      onClick={() => promeni([p], !p.zatvoreno)}
      style={{ flexGrow: p.sirina, flexBasis: 0 }}
      className={`rounded border text-xs font-semibold tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-1 ${
        uspravno ? 'min-h-[30px] w-9' : 'h-9 min-w-[28px]'
      } ${p.zatvoreno ? 'border-gray-900 bg-gray-900 text-white' : 'border-dashed border-gray-400 bg-white text-gray-500 hover:border-gray-700'}`}
    >
      {i + 1}
    </button>
  )

  const celaStrana = (z) => {
    const sveZatvoreno = z.brojZatvorenih === z.polja.length
    return (
      <button
        key={z.id}
        type="button"
        onClick={() => promeni(z.polja, !sveZatvoreno)}
        className="flex min-h-[40px] items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-left text-xs hover:bg-gray-50"
      >
        <span className="font-medium text-gray-800">{z.naziv}</span>
        <span className="shrink-0 text-red-700">{sveZatvoreno ? 'Otvori sve' : 'Zatvori sve'}</span>
      </button>
    )
  }

  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div className="grid min-w-min grid-cols-[auto_minmax(0,1fr)_auto] gap-1.5">
          <span />
          <div className="flex gap-1">{zid.pozadi.polja.map((p, i) => polje(zid.pozadi, p, i, false))}</div>
          <span />

          <div className="flex min-h-[110px] flex-col gap-1">{zid.pocetak.polja.map((p, i) => polje(zid.pocetak, p, i, true))}</div>
          <div className="flex flex-col items-center justify-center rounded bg-gray-100 px-2 text-center text-xs leading-relaxed text-gray-500">
            <span>zadnja strana</span>
            <span className="my-1 font-medium text-gray-700">← početak · kraj →</span>
            <span>prednja strana</span>
          </div>
          <div className="flex min-h-[110px] flex-col gap-1">{zid.kraj.polja.map((p, i) => polje(zid.kraj, p, i, true))}</div>

          <span />
          <div className="flex gap-1">{zid.napred.polja.map((p, i) => polje(zid.napred, p, i, false))}</div>
          <span />
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-gray-900" />zatvoreno (letve)</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-dashed border-gray-400" />otvoreno (vrata)</span>
      </div>
      <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">{zidovi.map(celaStrana)}</div>
    </div>
  )
}
