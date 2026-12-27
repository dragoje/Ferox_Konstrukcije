import { TRAZENI_FAKTOR } from '@/lib/statika/opterecenja'

/*
 * Prikaz rezerve za ljude koji nisu statičari. udeo je deo snage koji troše propisani sneg i vetar (vidi udeoSnage u provera.js),
 * a 1/udeo je sigurnosni faktor: koliko puta jači sneg i vetar deo još drži. Propis traži bar 1,5, to jest udeo do dve trećine.
 */
export const GRANICA_UDELA = 1 / TRAZENI_FAKTOR
export const dovoljno = (udeo) => udeo <= GRANICA_UDELA + 1e-4

/** Sigurnosni faktor kao tekst, uvek zaokružen naniže da ne obeća više nego što jeste */
export function faktorTekst(udeo) {
  if (udeo <= 0.1001) return '10+'
  const f = Math.floor(10 / udeo + 1e-6) / 10
  return (dovoljno(udeo) ? Math.max(TRAZENI_FAKTOR, f) : Math.min(TRAZENI_FAKTOR - 0.1, f)).toFixed(1).replace('.', ',')
}

/** Iskorišćena snaga u procentima; najmanji udeo se ne računa tačno, pa piše samo da je ispod 10% */
export const udeoTekst = (udeo, naKraju = udeo) => (udeo > 1 ? '>100%' : naKraju <= 0.1001 ? '<10%' : `${Math.round(udeo * 100)}%`)

export const najUdeo = (red) => Math.max(...['sneg', 'vetar', 'oba'].map((k) => red[k]?.udeo || 0))
