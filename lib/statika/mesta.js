/*
 * Sneg na tlu sk (kN/m²) i osnovna brzina vetra vb,0 (m/s) po mestima: tabele iz srpskih priloga uz
 * SRPS EN 1991-1-3/NA:2017 i SRPS EN 1991-1-4/NA:2017 (nadmorska visina mesta je već uračunata).
 * Za mesta kojih nema na spisku, a naročito u brdima, merodavna je karta.
 */
export const MESTA = [
  ['Banatski Karlovac', 1, 23], ['Bačka Palanka', 1, 19], ['Bečej', 1, 19], ['Beograd', 1, 21], ['Bor', 2, 19],
  ['Bosilegrad', 2.5, 21], ['Brus', 1.5, 23], ['Čačak', 1, 19], ['Ćuprija', 1.5, 19], ['Dimitrovgrad', 1.5, 21],
  ['Gnjilane', 1, 21], ['Jagodina', 1, 19], ['Kikinda', 1, 19], ['Kladovo', 1.5, 21], ['Knjaževac', 1, 19],
  ['Kopaonik', 8, 29], ['Kosovska Mitrovica', 1.5, 25], ['Kragujevac', 1, 19], ['Kraljevo', 1, 19], ['Kruševac', 1, 19],
  ['Kuršumlija', 1, 21], ['Lazarevac', 1, 19], ['Leskovac', 1, 19], ['Loznica', 1, 19], ['Ljubovija', 1, 19],
  ['Negotin', 1.5, 19], ['Niš', 1, 19], ['Novi Sad', 1, 21], ['Obrenovac', 1, 19], ['Odžaci', 1, 19],
  ['Pančevo', 1, 21], ['Peć', 1, 23], ['Pirot', 1, 19], ['Požarevac', 1, 23], ['Požega', 1, 19],
  ['Priboj', 1, 19], ['Prizren', 1, 21], ['Priština', 1.5, 23], ['Prokuplje', 1, 19], ['Raška', 1, 23],
  ['Ruma', 1, 21], ['Senta', 1, 19], ['Sjenica', 2, 21], ['Smederevo', 1, 23], ['Smederevska Palanka', 1, 21],
  ['Sokobanja', 1.5, 19], ['Sombor', 1, 19], ['Sremska Mitrovica', 1, 19], ['Subotica', 1, 19], ['Šabac', 1, 19],
  ['Ub', 1, 19], ['Valjevo', 1, 19], ['Veliko Gradište', 1.5, 25], ['Vranje', 1, 19], ['Vrbas', 1, 19],
  ['Vršac', 1, 27], ['Zaječar', 1.5, 19], ['Zlatibor', 2.5, 21], ['Zrenjanin', 1, 19],
].map(([naziv, sk, vb]) => ({ naziv, sk, vb }))

export const KARTA_SNEGA = 'https://www.dlubal.com/en/load-zones-for-snow-wind-earthquake/snow-srps-en-1991-1-3.html'
export const KARTA_VETRA = 'https://www.dlubal.com/en/load-zones-for-snow-wind-earthquake/wind-srps-en-1991-1-4.html'
