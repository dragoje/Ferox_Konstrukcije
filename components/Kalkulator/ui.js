'use client'

import { useEffect, useState } from 'react'

// Mali UI delovi kalkulatora: kartica, red sa labelom, dugmad za izbor, broj sa −/+, sklopivi odeljak.

export function Card({ id, title, subtitle, actions, className = '', children }) {
  return (
    <section id={id} className={`bg-white rounded-xl border border-gray-200 shadow-sm scroll-mt-20 ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-2 px-4 sm:px-5 pt-4">
          <div className="min-w-0">
            {title && <h2 className="text-base font-semibold text-gray-900">{title}</h2>}
            {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  )
}

export function Field({ label, hint, children }) {
  return (
    <div className="grid gap-1.5 py-3.5 first:pt-0 last:pb-0 border-b border-gray-100 last:border-0 sm:grid-cols-[130px_minmax(0,1fr)] sm:gap-4">
      <div className="text-sm font-medium text-gray-700 sm:pt-2.5">{label}</div>
      <div className="min-w-0">
        {children}
        {hint && <div className="mt-1.5 text-xs text-gray-500 leading-relaxed">{hint}</div>}
      </div>
    </div>
  )
}

/**
 * Grupa dugmadi gde je uvek izabrano tačno jedno.
 * options: [{ value, label, sub?, suggested?, disabled? }]
 */
export function OptionButtons({ options, value, onChange, stretch = false, ariaLabel }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const selected = opt.value === value
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            title={opt.suggested ? 'Predloženo' : undefined}
            className={`relative inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-[15px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-40 ${
              stretch ? 'flex-1' : ''
            } ${
              selected
                ? 'border-gray-900 bg-gray-900 text-white'
                : 'border-gray-300 bg-white text-gray-800 hover:border-gray-500 hover:bg-gray-50'
            }`}
          >
            <span className="tabular-nums">{opt.label}</span>
            {opt.sub && (
              <span className={`text-xs font-normal tabular-nums ${selected ? 'text-gray-300' : 'text-gray-500'}`}>
                {opt.sub}
              </span>
            )}
            {opt.suggested && (
              <span aria-hidden className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white" />
            )}
          </button>
        )
      })}
    </div>
  )
}

// Broj sa dugmadima − / + (korak `step`), može i da se ukuca; vrednost se drži u [min, max]
export function Stepper({ value, onChange, min, max, step = 1, unit, ariaLabel }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])

  const clamp = (v) => Math.min(max, Math.max(min, Math.round(v / step) * step))
  const commit = (raw) => {
    const v = parseFloat(String(raw).replace(',', '.'))
    const next = Number.isFinite(v) ? clamp(v) : value
    setText(String(next))
    if (next !== value) onChange(next)
  }
  const btn =
    'flex w-12 items-center justify-center text-lg font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gray-900'

  return (
    <div className="inline-flex min-h-[46px] items-stretch overflow-hidden rounded-md border border-gray-300 bg-white">
      <button type="button" aria-label="Smanji" disabled={value <= min} onClick={() => onChange(clamp(value - step))} className={`${btn} border-r border-gray-200`}>
        −
      </button>
      <label className="flex items-center gap-1 px-2 text-sm text-gray-600">
        <input
          type="text"
          inputMode="numeric"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          aria-label={ariaLabel}
          className="w-12 bg-transparent text-center text-base font-semibold tabular-nums text-gray-900 focus:outline-none"
        />
        {unit}
      </label>
      <button type="button" aria-label="Povećaj" disabled={value >= max} onClick={() => onChange(clamp(value + step))} className={`${btn} border-l border-gray-200`}>
        +
      </button>
    </div>
  )
}

export function SuggestedLegend() {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-gray-500">
      <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-red-600" />
      predloženo
    </span>
  )
}

export function Collapsible({ id, title, meta, children }) {
  return (
    <details id={id} className="group bg-white rounded-xl border border-gray-200 shadow-sm scroll-mt-20">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3.5 sm:px-5 hover:bg-gray-50 [&::-webkit-details-marker]:hidden">
        <span className="text-base font-semibold text-gray-900">{title}</span>
        <span className="flex min-w-0 items-center gap-2 text-xs text-gray-500">
          <span className="truncate">{meta}</span>
          <ChevronIcon className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="border-t border-gray-100 p-4 sm:p-5">{children}</div>
    </details>
  )
}

// Padajući meni unutar kartice za opcije koje se retko koriste; `aktivno` se vidi i kad je zatvoren
export function DodatneOpcije({ title, aktivno = [], children }) {
  return (
    <details className="group mt-3.5 rounded-lg border border-gray-300">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 py-2 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="font-medium text-gray-900">{title}</span>
          {aktivno.length > 0 ? (
            aktivno.map((tekst) => (
              <span key={tekst} className="rounded bg-gray-900 px-1.5 py-0.5 text-xs font-medium text-white">{tekst}</span>
            ))
          ) : (
            <span className="text-xs text-gray-500">rešetke, streha, kalkanski stubovi, letve, zatege</span>
          )}
        </span>
        <ChevronIcon className="h-4 w-4 shrink-0 text-gray-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-gray-200 p-3 sm:p-4">{children}</div>
    </details>
  )
}

export function CopyIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
    </svg>
  )
}

export function CheckIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
    </svg>
  )
}

export function DownloadIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  )
}

export function PlusIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
    </svg>
  )
}

function ChevronIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  )
}
