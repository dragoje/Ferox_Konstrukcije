/*
 * KAKO SE RAČUNAJU CENE
 * (rekonstruisano iz postojećih podataka, decembar 2026)
 *
 * Masa kutijastog profila po metru:
 *   kg/m ≈ (2·t·(a + b) − 4·t²) × 0,00785      a, b = stranice u mm, t = zid u mm
 *   primer: 100x100x3.8 → (2·3,8·200 − 4·3,8²) × 0,00785 = 11,48 kg/m
 *
 * STUBOVI
 *   tezina   = kg/m × dužina stuba, zaokruženo naviše (upisane vrednosti su 0–5 % iznad teorije)
 *              stub od 2,5 m se računa kao stub od 3 m (pola šipke od 6 m)
 *   dodatnaTezina = otpad od šipke od 6 m: stub 4,5 m → 1,5 m otpada, stub 5 m → 1 m otpada;
 *              računa se samo kad je čekirano "Uračunaj otpad", po nabavnoj ceni gvožđa (0,94 €/kg = 111 din/kg, decembar 2026)
 *   ploca    = cena ploče u €, zavisi samo od veličine: 100x100 = 10, 120x120 = 15, 150x150 = 24
 *   cena stuba = tezina × cena po kg + dodatnaTezina × cena materijala po kg + ploca
 *   predlozeno: true → opcija koja se automatski bira za tu visinu
 *
 * BINDERI (svaka širina ima listu varijanti, od najslabije ka najjačoj)
 *   profili[].duzina = ukupno metara tog profila u jednom binderu
 *   masa  ≈ Σ (metara × kg/m) ± 10 % (spojne ploče, L-profili...)
 *   metri pojasa = donji + gornji + krajnja vertikala, zaokruženo naviše na pola šipke od 6 m (otpad ulazi u masu)
 *     primer: 8 m → 17,3 → 18;  10 m → 21,6 → 24;  12 m → 25,9 → 27
 *   ispuna = metri za krov na dve vode; na jednu vodu preko 11 m stvarno ide više ispune
 *   cena bindera = masa × cena po kg
 *   jača varijanta: masa = masa slabije × (Σ jače / Σ slabije), zaokruženo naviše na 5 kg
 *
 * ROŽNJAČE
 *   masa = teorijska kg/m;  cenaPoMetru ≈ masa × 1,67 €/kg  (60x40 je na 1,5 €/kg, 100x60 na 1,76 €/kg)
 *   Cena po metru je fiksna: NE prati polje "Cena po kg" u kalkulatoru.
 *
 * REŠETKASTI NOSAČI (umesto stubova na dužoj strani; stubovi ostaju samo na krajevima rešetki)
 *   masa jedne rešetke = (2 × dužina × kg/m pojasa + dužina ispune × kg/m ispune) × 1,05, naviše na kg
 *   ispuna = cik-cak dijagonale pod ~45° + dve krajnje vertikale; razmak osa pojaseva = visina − visina pojasa
 *   (veća visina → duže, ali ređe dijagonale, pa masa raste samo malo; računica u lib/kalkulacija.js)
 *   cena = masa × cena po kg. Ovo je PROCENA: uporedite sa stvarnom masom neke urađene rešetke.
 *
 * KALKANSKI STUBOVI: isto kao STUBOVI (tezina × cena po kg + otpad + ploca), profil se bira posebno
 *   manji profili (80x60, 80x80) su samo za kalkan: tezina = kg/m × dužina × 1,05, naviše; ploča i ankeri kao za 100x100
 *
 * ZATEGE U KRST
 *   cena = metara × kg/m (Ø16 = 1,58 kg/m, cev iz formule) × cena zatega po kg (podrazumevano 1,40 €/kg: samo se farbaju)
 *
 * LETVE ZA PANEL ILI LIM
 *   cena = metara × kg/m (masa iz ROZNJACE) × cena letvi po kg (podrazumevano 1,45 €/kg: samo čišćenje i farbanje)
 *   Ulaze u cenu hale samo kad je čekirano "Dodaj letve u cenu"; inače se samo ispisuje količina.
 *
 * STREHA
 *   uvučeni stubovi: cena konstrukcije ista, binder ostaje pune širine
 *   produžen gornji pojas: masa bindera + dužina po nagibu × kg/m glavnog profila, i rožnjača na kraju svakog prepusta (preko 1,1 m još jedna)
 *   binderić sa strane: masa iz mera (getMasaBinderica), sa 5 % za varove i sa pločama × cena po kg, naviše na 5 kg; po jedan na svakom binderu.
 *     Rožnjače kao kod produženog pojasa. Stubovi na kraju strehe idu po ceni stubova.
 *
 * Unosi označeni sa "// novo" dodati su u decembru 2026. po ovim formulama: proverite ih.
 * Nova veličina stuba (npr. 160x160) traži i cenu ploče i cene ankera (ANKER_PLOCA_CENA, ANKER_SRAFO_CENA).
 */

// --- Podaci stubova - organizovano po dužini, od najlakšeg ka najtežem ---
export const STUBOVI_PO_DUZINI = {
  '2.5': [
    { tip: '100x100', debljina: '2.8mm', tezina: 27, ploca: 10 },
    { tip: '100x100', debljina: '3.8mm', tezina: 36, ploca: 10, predlozeno: true },
    { tip: '120x120', debljina: '3.8mm', tezina: 45, ploca: 15 }, // novo
    { tip: '120x120', debljina: '4.8mm', tezina: 52, ploca: 15 }, // novo
  ],
  '3': [
    { tip: '100x100', debljina: '2.8mm', tezina: 27, ploca: 10 },
    { tip: '100x100', debljina: '3.8mm', tezina: 36, ploca: 10, predlozeno: true },
    { tip: '120x120', debljina: '3.8mm', tezina: 45, ploca: 15 },
    { tip: '120x120', debljina: '4.8mm', tezina: 52, ploca: 15 }, // novo
  ],
  '4': [
    { tip: '100x100', debljina: '2.8mm', tezina: 36, ploca: 10 },
    { tip: '100x100', debljina: '3.8mm', tezina: 48, ploca: 10, predlozeno: true },
    { tip: '120x120', debljina: '3.8mm', tezina: 58, ploca: 15 },
    { tip: '120x120', debljina: '4.8mm', tezina: 70, ploca: 15 },
    { tip: '120x120', debljina: '5.6mm', tezina: 82, ploca: 15 },
    { tip: '150x150', debljina: '4.8mm', tezina: 89, ploca: 24 }, // novo
  ],
  '4.5': [ // otpad 1,5 m = tezina / 3
    { tip: '100x100', debljina: '3.8mm', tezina: 55, dodatnaTezina: 18, ploca: 10 },
    { tip: '120x120', debljina: '3.8mm', tezina: 65, dodatnaTezina: 22, ploca: 15, predlozeno: true },
    { tip: '120x120', debljina: '4.8mm', tezina: 78, dodatnaTezina: 26, ploca: 15 },
    { tip: '120x120', debljina: '5.6mm', tezina: 92, dodatnaTezina: 31, ploca: 15 },
    { tip: '150x150', debljina: '4.8mm', tezina: 100, dodatnaTezina: 33, ploca: 24 },
    { tip: '150x150', debljina: '5.8mm', tezina: 120, dodatnaTezina: 40, ploca: 24 }, // novo
  ],
  '5': [
    { tip: '100x100', debljina: '3.8mm', tezina: 60, dodatnaTezina: 12, ploca: 10 },
    { tip: '120x120', debljina: '3.8mm', tezina: 72, dodatnaTezina: 14, ploca: 15, predlozeno: true },
    { tip: '120x120', debljina: '4.8mm', tezina: 85, dodatnaTezina: 17, ploca: 15 },
    { tip: '120x120', debljina: '5.6mm', tezina: 105, dodatnaTezina: 22, ploca: 15 },
    { tip: '150x150', debljina: '4.8mm', tezina: 110, dodatnaTezina: 22, ploca: 24 },
    { tip: '150x150', debljina: '5.8mm', tezina: 134, dodatnaTezina: 27, ploca: 24 }, // novo
  ],
  '6': [
    { tip: '120x120', debljina: '4.8mm', tezina: 105, ploca: 15 }, // novo
    { tip: '120x120', debljina: '5.6mm', tezina: 120, ploca: 15 },
    { tip: '150x150', debljina: '4.8mm', tezina: 135, ploca: 24, predlozeno: true },
    { tip: '150x150', debljina: '5.8mm', tezina: 160, ploca: 24 },
  ],
}

// --- Binderić strehe (vidi STREHA): [pojasevi, ispuna], od najlakšeg; masa se računa iz mera ---
export const PROFILI_BINDERICA = [['80x60', '2.8mm', '40x40'], ['80x60', '3.8mm', '40x40'], ['80x80', '3.8mm', '50x50']].map(([tip, debljina, ispuna]) => ({
  profili: [{ tip, debljina, uloga: 'pojasevi' }, { tip: ispuna, debljina: '2.8mm', uloga: 'ispuna' }],
}))

// --- Manji profili samo za kalkanske stubove (80x60 stoji sa 80 mm upravno na zid) --- // novo
export const STUBOVI_KALKAN_MANJI = {
  '2.5': [
    { tip: '80x60', debljina: '2.8mm', tezina: 19, ploca: 10 },
    { tip: '80x80', debljina: '2.8mm', tezina: 22, ploca: 10 },
    { tip: '80x80', debljina: '3.8mm', tezina: 29, ploca: 10 },
  ],
  '3': [
    { tip: '80x60', debljina: '2.8mm', tezina: 19, ploca: 10 },
    { tip: '80x80', debljina: '2.8mm', tezina: 22, ploca: 10 },
    { tip: '80x80', debljina: '3.8mm', tezina: 29, ploca: 10 },
  ],
  '4': [
    { tip: '80x60', debljina: '2.8mm', tezina: 25, ploca: 10 },
    { tip: '80x80', debljina: '2.8mm', tezina: 29, ploca: 10 },
    { tip: '80x80', debljina: '3.8mm', tezina: 39, ploca: 10 },
  ],
  '4.5': [
    { tip: '80x60', debljina: '2.8mm', tezina: 28, dodatnaTezina: 9, ploca: 10 },
    { tip: '80x80', debljina: '2.8mm', tezina: 33, dodatnaTezina: 11, ploca: 10 },
    { tip: '80x80', debljina: '3.8mm', tezina: 43, dodatnaTezina: 14, ploca: 10 },
  ],
  '5': [
    { tip: '80x60', debljina: '2.8mm', tezina: 32, dodatnaTezina: 6, ploca: 10 },
    { tip: '80x80', debljina: '2.8mm', tezina: 36, dodatnaTezina: 7, ploca: 10 },
    { tip: '80x80', debljina: '3.8mm', tezina: 48, dodatnaTezina: 10, ploca: 10 },
  ],
  '6': [
    { tip: '80x60', debljina: '2.8mm', tezina: 38, ploca: 10 },
    { tip: '80x80', debljina: '2.8mm', tezina: 43, ploca: 10 },
    { tip: '80x80', debljina: '3.8mm', tezina: 58, ploca: 10 },
  ],
}

// --- Podaci bindera - po širini, varijante od najslabije ka najjačoj ---
/*
 * Od 10 m širine binder se pravi iz dva dela, pa je svaki pojas polovine (preko 6 m) jedna cela šipka i dopuna.
 * Metri pojasa su kupljene šipke za celu halu podeljene na bindere: iz jedne šipke ide onoliko dopuna koliko stane,
 * a ostatak kraći od 2 m je otpad koji se plaća. Ispuna je isto sečena iz šipki od 6 m za celu halu;
 * kod dva dela na slemenu su dve vertikale (po jedna na svakoj polovini).
 * Prvi profil je pojas (oba, ili samo gornji ako postoji i profil sa ulogom 'donji'), drugi je ispuna.
 *   13 m: 24 + 3   15 m: 24 + 8   17 m: 24 + 12 (po dve dopune iz šipke, otpad 1,0 i 0,7 m)
 */
export const BINDERI_PO_SIRINI = {
  '5': [
    {
      nosivost: 'Standardna',
      masa: 100,
      profili: [
        { tip: '80x60', debljina: '2.8mm', duzina: 12 },
        { tip: '40x40', debljina: '2.8mm', duzina: 6 },
      ],
      roznjace: { '1': 6, '2': 8 },
    },
    { // novo
      nosivost: 'Veća',
      masa: 130,
      profili: [
        { tip: '80x60', debljina: '3.8mm', duzina: 12 },
        { tip: '40x40', debljina: '2.8mm', duzina: 6 },
      ],
      roznjace: { '1': 6, '2': 8 },
    },
    { // novo
      nosivost: 'Najveća',
      masa: 145,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 12 },
        { tip: '40x40', debljina: '2.8mm', duzina: 6 },
      ],
      roznjace: { '1': 6, '2': 8 },
    },
  ],
  '6': [
    {
      nosivost: 'Standardna',
      masa: 115,
      profili: [
        { tip: '80x60', debljina: '2.8mm', duzina: 12 },
        { tip: '40x40', debljina: '2.8mm', duzina: 6 },
      ],
      roznjace: { '1': 7, '2': 8 },
    },
    { // novo
      nosivost: 'Veća',
      masa: 150,
      profili: [
        { tip: '80x60', debljina: '3.8mm', duzina: 12 },
        { tip: '40x40', debljina: '2.8mm', duzina: 6 },
      ],
      roznjace: { '1': 7, '2': 8 },
    },
    { // novo
      nosivost: 'Najveća',
      masa: 165,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 12 },
        { tip: '40x40', debljina: '2.8mm', duzina: 6 },
      ],
      roznjace: { '1': 7, '2': 8 },
    },
    { // samo gornji pojas je viši; masa = standardna + razlika profila na metrima gornjeg pojasa
      nosivost: 'Gornji 100',
      masa: 120,
      profili: [
        { tip: '100x60', debljina: '2.8mm', duzina: 6 },
        { tip: '40x40', debljina: '2.8mm', duzina: 6 },
        { tip: '80x60', debljina: '2.8mm', duzina: 6, uloga: 'donji' },
      ],
      roznjace: { '1': 7, '2': 8 },
    },
  ],
  '7': [
    {
      nosivost: 'Standardna',
      masa: 135,
      profili: [
        { tip: '80x60', debljina: '2.8mm', duzina: 15 },
        { tip: '40x40', debljina: '2.8mm', duzina: 10 },
      ],
      roznjace: { '1': 8, '2': 8 },
    },
    {
      nosivost: 'Veća',
      masa: 160,
      profili: [
        { tip: '80x60', debljina: '3.8mm', duzina: 15 },
        { tip: '40x40', debljina: '2.8mm', duzina: 10 },
      ],
      roznjace: { '1': 8, '2': 8 },
    },
    { // novo
      nosivost: 'Najveća',
      masa: 195,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 15 },
        { tip: '40x40', debljina: '3.8mm', duzina: 10 },
      ],
      roznjace: { '1': 8, '2': 8 },
    },
  ],
  '8': [
    {
      nosivost: 'Standardna',
      masa: 160,
      profili: [
        { tip: '80x60', debljina: '2.8mm', duzina: 18 },
        { tip: '40x40', debljina: '2.8mm', duzina: 14 },
      ],
      roznjace: { '1': 9, '2': 10 },
    },
    {
      nosivost: 'Veća',
      masa: 210,
      profili: [
        { tip: '80x60', debljina: '3.8mm', duzina: 18 },
        { tip: '40x40', debljina: '2.8mm', duzina: 14 },
      ],
      roznjace: { '1': 9, '2': 10 },
    },
    { // novo
      nosivost: 'Najveća',
      masa: 255,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 18 },
        { tip: '40x40', debljina: '3.8mm', duzina: 14 },
      ],
      roznjace: { '1': 9, '2': 10 },
    },
    { // samo gornji pojas je viši; masa = standardna + razlika profila na metrima gornjeg pojasa
      nosivost: 'Gornji 100',
      masa: 170,
      profili: [
        { tip: '100x60', debljina: '2.8mm', duzina: 9 },
        { tip: '40x40', debljina: '2.8mm', duzina: 14 },
        { tip: '80x60', debljina: '2.8mm', duzina: 9, uloga: 'donji' },
      ],
      roznjace: { '1': 9, '2': 10 },
    },
  ],
  '9': [
    {
      nosivost: 'Standardna',
      masa: 230,
      profili: [
        { tip: '80x60', debljina: '3.8mm', duzina: 22 },
        { tip: '40x40', debljina: '2.8mm', duzina: 14 },
      ],
      roznjace: { '1': 10, '2': 10 },
    },
    {
      nosivost: 'Veća',
      masa: 265,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 22 },
        { tip: '40x40', debljina: '2.8mm', duzina: 14 },
      ],
      roznjace: { '1': 10, '2': 10 },
    },
    { // novo
      nosivost: 'Najveća',
      masa: 310,
      profili: [
        { tip: '100x80', debljina: '3.8mm', duzina: 22 },
        { tip: '40x40', debljina: '3.8mm', duzina: 14 },
      ],
      roznjace: { '1': 10, '2': 10 },
    },
  ],
  '10': [
    {
      nosivost: 'Standardna',
      masa: 240,
      profili: [
        { tip: '80x60', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '2.8mm', duzina: 16 },
      ],
      roznjace: { '1': 11, '2': 12 },
    },
    {
      nosivost: 'Veća',
      masa: 280,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '2.8mm', duzina: 16 },
      ],
      roznjace: { '1': 11, '2': 12 },
    },
    { // novo
      nosivost: 'Najveća',
      masa: 330,
      profili: [
        { tip: '100x80', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '3.8mm', duzina: 16 },
      ],
      roznjace: { '1': 11, '2': 12 },
    },
    { // samo gornji pojas je viši; masa = standardna + razlika profila na metrima gornjeg pojasa
      nosivost: 'Gornji 100',
      masa: 225,
      profili: [
        { tip: '100x60', debljina: '2.8mm', duzina: 12 },
        { tip: '40x40', debljina: '2.8mm', duzina: 16 },
        { tip: '80x60', debljina: '3.8mm', duzina: 12, uloga: 'donji' },
      ],
      roznjace: { '1': 11, '2': 12 },
    },
    { // samo gornji pojas je viši; masa = standardna + razlika profila na metrima gornjeg pojasa
      nosivost: 'Gornji 100',
      masa: 255,
      profili: [
        { tip: '100x60', debljina: '3.8mm', duzina: 12 },
        { tip: '40x40', debljina: '2.8mm', duzina: 16 },
        { tip: '80x60', debljina: '3.8mm', duzina: 12, uloga: 'donji' },
      ],
      roznjace: { '1': 11, '2': 12 },
    },
  ],
  '11': [ // novo
    {
      nosivost: 'Standardna',
      masa: 275,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '2.8mm', duzina: 17 },
      ],
      roznjace: { '1': 12, '2': 12 },
    },
    {
      nosivost: 'Veća',
      masa: 320,
      profili: [
        { tip: '100x80', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '3.8mm', duzina: 17 },
      ],
      roznjace: { '1': 12, '2': 12 },
    },
    {
      nosivost: 'Najveća',
      masa: 350,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '3.8mm', duzina: 17 },
      ],
      roznjace: { '1': 12, '2': 12 },
    },
  ],
  '12': [ // ispuna ispravljena: ranije 16 m (285, 320, 370 kg)
    {
      nosivost: 'Standardna',
      masa: 325,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 26 },
        { tip: '40x40', debljina: '3.8mm', duzina: 21 },
      ],
      roznjace: { '1': 13, '2': 14 },
    },
    {
      nosivost: 'Veća',
      masa: 360,
      profili: [
        { tip: '100x80', debljina: '3.8mm', duzina: 26 },
        { tip: '40x40', debljina: '3.8mm', duzina: 21 },
      ],
      roznjace: { '1': 13, '2': 14 },
    },
    {
      nosivost: 'Najveća',
      masa: 410,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 26 },
        { tip: '50x50', debljina: '3.8mm', duzina: 20 },
      ],
      roznjace: { '1': 13, '2': 14 },
    },
  ],
  '13': [ // novo
    {
      nosivost: 'Standardna',
      masa: 375,
      profili: [
        { tip: '100x80', debljina: '3.8mm', duzina: 27 },
        { tip: '40x40', debljina: '3.8mm', duzina: 22 },
      ],
      roznjace: { '1': 14, '2': 14 },
    },
    {
      nosivost: 'Veća',
      masa: 430,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 27 },
        { tip: '50x50', debljina: '3.8mm', duzina: 22 },
      ],
      roznjace: { '1': 14, '2': 14 },
    },
    {
      nosivost: 'Najveća',
      masa: 510,
      profili: [
        { tip: '120x80', debljina: '4.8mm', duzina: 27 },
        { tip: '50x50', debljina: '3.8mm', duzina: 22 },
      ],
      roznjace: { '1': 14, '2': 14 },
    },
  ],
  '14': [
    {
      nosivost: 'Standardna',
      masa: 490,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 30 },
        { tip: '50x50', debljina: '3.8mm', duzina: 26 },
      ],
      roznjace: { '1': 16, '2': 16 },
    },
    { // novo
      nosivost: 'Veća',
      masa: 575,
      profili: [
        { tip: '120x80', debljina: '4.8mm', duzina: 30 },
        { tip: '50x50', debljina: '3.8mm', duzina: 26 },
      ],
      roznjace: { '1': 16, '2': 16 },
    },
    { // novo
      nosivost: 'Najveća',
      masa: 620,
      profili: [
        { tip: '140x80', debljina: '4.8mm', duzina: 30 },
        { tip: '50x50', debljina: '3.8mm', duzina: 26 },
      ],
      roznjace: { '1': 16, '2': 16 },
    },
  ],
  '15': [ // novo
    {
      nosivost: 'Standardna',
      masa: 520,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 32 },
        { tip: '50x50', debljina: '3.8mm', duzina: 28 },
      ],
      roznjace: { '1': 17, '2': 16 },
    },
    {
      nosivost: 'Veća',
      masa: 615,
      profili: [
        { tip: '120x80', debljina: '4.8mm', duzina: 32 },
        { tip: '50x50', debljina: '3.8mm', duzina: 28 },
      ],
      roznjace: { '1': 17, '2': 16 },
    },
    {
      nosivost: 'Najveća',
      masa: 660,
      profili: [
        { tip: '140x80', debljina: '4.8mm', duzina: 32 },
        { tip: '50x50', debljina: '3.8mm', duzina: 28 },
      ],
      roznjace: { '1': 17, '2': 16 },
    },
  ],
  '16': [
    {
      nosivost: 'Standardna',
      masa: 590,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 36 },
        { tip: '50x50', debljina: '3.8mm', duzina: 32 },
      ],
      roznjace: { '1': 18, '2': 18 },
    },
    { // novo
      nosivost: 'Veća',
      masa: 695,
      profili: [
        { tip: '120x80', debljina: '4.8mm', duzina: 36 },
        { tip: '50x50', debljina: '3.8mm', duzina: 32 },
      ],
      roznjace: { '1': 18, '2': 18 },
    },
    { // novo
      nosivost: 'Najveća',
      masa: 745,
      profili: [
        { tip: '140x80', debljina: '4.8mm', duzina: 36 },
        { tip: '50x50', debljina: '3.8mm', duzina: 32 },
      ],
      roznjace: { '1': 18, '2': 18 },
    },
  ],
  '17': [ // novo
    {
      nosivost: 'Standardna',
      masa: 600,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 36 },
        { tip: '50x50', debljina: '3.8mm', duzina: 34 },
      ],
      roznjace: { '1': 19, '2': 18 },
    },
    {
      nosivost: 'Veća',
      masa: 705,
      profili: [
        { tip: '120x80', debljina: '4.8mm', duzina: 36 },
        { tip: '50x50', debljina: '3.8mm', duzina: 34 },
      ],
      roznjace: { '1': 19, '2': 18 },
    },
    {
      nosivost: 'Najveća',
      masa: 760,
      profili: [
        { tip: '140x80', debljina: '4.8mm', duzina: 36 },
        { tip: '50x50', debljina: '3.8mm', duzina: 34 },
      ],
      roznjace: { '1': 19, '2': 18 },
    },
  ],
  '18': [ // novo
    {
      nosivost: 'Standardna',
      masa: 665,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 39 },
        { tip: '50x50', debljina: '3.8mm', duzina: 39 },
      ],
      roznjace: { '1': 20, '2': 20 },
    },
    {
      nosivost: 'Veća',
      masa: 775,
      profili: [
        { tip: '120x80', debljina: '4.8mm', duzina: 39 },
        { tip: '50x50', debljina: '3.8mm', duzina: 39 },
      ],
      roznjace: { '1': 20, '2': 20 },
    },
    {
      nosivost: 'Najveća',
      masa: 835,
      profili: [
        { tip: '140x80', debljina: '4.8mm', duzina: 39 },
        { tip: '50x50', debljina: '3.8mm', duzina: 39 },
      ],
      roznjace: { '1': 20, '2': 20 },
    },
  ],
}

// --- Paralelne rešetke na jednu vodu, od 9 m širine --- // novo, decembar 2026, statičkim proračunom
/*
 * Oba pojasa prate pad krova (8,5°), a stubovi na višoj strani su duži. visina = uspravno spolja do spolja, u cm (oko 1/14 širine).
 *   pojas  = kupljene šipke po binderu kad je rešetka zakačena sa strane stuba (od 10 m iz dva dela, kao gore);  ispuna = cik-cak dijagonale, sečene iz šipki od 6 m
 *   nosivost: sve podnose bar 1,5 kN/m² snega (na tlu) i vetar 23 m/s na razmaku bindera 4 m; veća i najveća 1,75–2,5 kN/m²
 */
export const BINDERI_PARALELNI = {
  '9': [
    {
      nosivost: 'Standardna',
      visina: 60,
      masa: 210,
      profili: [
        { tip: '80x60', debljina: '3.8mm', duzina: 21 },
        { tip: '40x40', debljina: '2.8mm', duzina: 14 },
      ],
      roznjace: { '1': 10 },
    },
    {
      nosivost: 'Veća',
      visina: 60,
      masa: 235,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 21 },
        { tip: '40x40', debljina: '2.8mm', duzina: 14 },
      ],
      roznjace: { '1': 10 },
    },
    {
      nosivost: 'Najveća',
      visina: 60,
      masa: 275,
      profili: [
        { tip: '100x80', debljina: '3.8mm', duzina: 21 },
        { tip: '40x40', debljina: '3.8mm', duzina: 14 },
      ],
      roznjace: { '1': 10 },
    },
  ],
  '10': [
    {
      nosivost: 'Standardna',
      visina: 70,
      masa: 250,
      profili: [
        { tip: '80x60', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '2.8mm', duzina: 18 },
      ],
      roznjace: { '1': 11 },
    },
    {
      nosivost: 'Veća',
      visina: 70,
      masa: 275,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '2.8mm', duzina: 18 },
      ],
      roznjace: { '1': 11 },
    },
    {
      nosivost: 'Najveća',
      visina: 70,
      masa: 320,
      profili: [
        { tip: '100x80', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '3.8mm', duzina: 17 },
      ],
      roznjace: { '1': 11 },
    },
  ],
  '11': [
    {
      nosivost: 'Standardna',
      visina: 80,
      masa: 285,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '2.8mm', duzina: 21 },
      ],
      roznjace: { '1': 12 },
    },
    {
      nosivost: 'Veća',
      visina: 80,
      masa: 335,
      profili: [
        { tip: '100x80', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '3.8mm', duzina: 20 },
      ],
      roznjace: { '1': 12 },
    },
    {
      nosivost: 'Najveća',
      visina: 80,
      masa: 360,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 24 },
        { tip: '40x40', debljina: '3.8mm', duzina: 20 },
      ],
      roznjace: { '1': 12 },
    },
  ],
  '12': [
    {
      nosivost: 'Standardna',
      visina: 80,
      masa: 310,
      profili: [
        { tip: '80x80', debljina: '3.8mm', duzina: 26 },
        { tip: '40x40', debljina: '2.8mm', duzina: 23 },
      ],
      roznjace: { '1': 13 },
    },
    {
      nosivost: 'Veća',
      visina: 80,
      masa: 360,
      profili: [
        { tip: '100x80', debljina: '3.8mm', duzina: 26 },
        { tip: '40x40', debljina: '3.8mm', duzina: 22 },
      ],
      roznjace: { '1': 13 },
    },
    {
      nosivost: 'Najveća',
      visina: 80,
      masa: 415,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 26 },
        { tip: '50x50', debljina: '3.8mm', duzina: 21 },
      ],
      roznjace: { '1': 13 },
    },
  ],
  '13': [
    {
      nosivost: 'Standardna',
      visina: 90,
      masa: 395,
      profili: [
        { tip: '100x80', debljina: '3.8mm', duzina: 27 },
        { tip: '40x40', debljina: '3.8mm', duzina: 27 },
      ],
      roznjace: { '1': 14 },
    },
    {
      nosivost: 'Veća',
      visina: 90,
      masa: 460,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 27 },
        { tip: '50x50', debljina: '3.8mm', duzina: 27 },
      ],
      roznjace: { '1': 14 },
    },
    {
      nosivost: 'Najveća',
      visina: 90,
      masa: 535,
      profili: [
        { tip: '120x80', debljina: '4.8mm', duzina: 27 },
        { tip: '50x50', debljina: '3.8mm', duzina: 27 },
      ],
      roznjace: { '1': 14 },
    },
  ],
  '14': [
    {
      nosivost: 'Standardna',
      visina: 100,
      masa: 450,
      profili: [
        { tip: '100x80', debljina: '3.8mm', duzina: 30 },
        { tip: '40x40', debljina: '3.8mm', duzina: 33 },
      ],
      roznjace: { '1': 16 },
    },
    {
      nosivost: 'Veća',
      visina: 100,
      masa: 510,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 30 },
        { tip: '50x50', debljina: '3.8mm', duzina: 30 },
      ],
      roznjace: { '1': 16 },
    },
    {
      nosivost: 'Najveća',
      visina: 100,
      masa: 595,
      profili: [
        { tip: '120x80', debljina: '4.8mm', duzina: 30 },
        { tip: '50x50', debljina: '3.8mm', duzina: 30 },
      ],
      roznjace: { '1': 16 },
    },
  ],
  '15': [
    {
      nosivost: 'Standardna',
      visina: 100,
      masa: 550,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 32 },
        { tip: '50x50', debljina: '3.8mm', duzina: 33 },
      ],
      roznjace: { '1': 17 },
    },
    {
      nosivost: 'Veća',
      visina: 100,
      masa: 640,
      profili: [
        { tip: '120x80', debljina: '4.8mm', duzina: 32 },
        { tip: '50x50', debljina: '3.8mm', duzina: 33 },
      ],
      roznjace: { '1': 17 },
    },
    {
      nosivost: 'Najveća',
      visina: 100,
      masa: 685,
      profili: [
        { tip: '140x80', debljina: '4.8mm', duzina: 32 },
        { tip: '50x50', debljina: '3.8mm', duzina: 32 },
      ],
      roznjace: { '1': 17 },
    },
  ],
  '16': [
    {
      nosivost: 'Standardna',
      visina: 120,
      masa: 645,
      profili: [
        { tip: '120x80', debljina: '3.8mm', duzina: 35 },
        { tip: '50x50', debljina: '3.8mm', duzina: 44 },
      ],
      roznjace: { '1': 18 },
    },
    {
      nosivost: 'Veća',
      visina: 120,
      masa: 745,
      profili: [
        { tip: '120x80', debljina: '4.8mm', duzina: 35 },
        { tip: '50x50', debljina: '3.8mm', duzina: 44 },
      ],
      roznjace: { '1': 18 },
    },
    {
      nosivost: 'Najveća',
      visina: 120,
      masa: 780,
      profili: [
        { tip: '140x80', debljina: '4.8mm', duzina: 35 },
        { tip: '50x50', debljina: '3.8mm', duzina: 41 },
      ],
      roznjace: { '1': 18 },
    },
  ],
  '17': [
    {
      nosivost: 'Standardna',
      visina: 120,
      masa: 770,
      profili: [
        { tip: '120x80', debljina: '4.8mm', duzina: 36 },
        { tip: '50x50', debljina: '3.8mm', duzina: 46 },
      ],
      roznjace: { '1': 19 },
    },
    {
      nosivost: 'Veća',
      visina: 120,
      masa: 850,
      profili: [
        { tip: '140x80', debljina: '4.8mm', duzina: 36 },
        { tip: '60x60', debljina: '3.8mm', duzina: 42 },
      ],
      roznjace: { '1': 19 },
    },
    {
      nosivost: 'Najveća',
      visina: 120,
      masa: 935,
      profili: [
        { tip: '150x100', debljina: '4.8mm', duzina: 36 },
        { tip: '60x60', debljina: '3.8mm', duzina: 42 },
      ],
      roznjace: { '1': 19 },
    },
  ],
  '18': [
    {
      nosivost: 'Standardna',
      visina: 130,
      masa: 885,
      profili: [
        { tip: '140x80', debljina: '4.8mm', duzina: 39 },
        { tip: '50x50', debljina: '3.8mm', duzina: 48 },
      ],
      roznjace: { '1': 20 },
    },
    {
      nosivost: 'Veća',
      visina: 130,
      masa: 940,
      profili: [
        { tip: '140x80', debljina: '4.8mm', duzina: 39 },
        { tip: '60x60', debljina: '3.8mm', duzina: 48 },
      ],
      roznjace: { '1': 20 },
    },
    {
      nosivost: 'Najveća',
      visina: 130,
      masa: 1030,
      profili: [
        { tip: '150x100', debljina: '4.8mm', duzina: 39 },
        { tip: '60x60', debljina: '3.8mm', duzina: 48 },
      ],
      roznjace: { '1': 20 },
    },
  ],
}

// --- Rešetkasti nosači - varijante od najslabije ka najjačoj (masa po metru nosača) ---
// Visina rešetke u cm (spoljna mera, od donje ivice donjeg do gornje ivice gornjeg pojasa)
export const RESETKA_VISINA = { min: 30, max: 100, korak: 5, podrazumevana: 50 }

export const RESETKE = [ // novo — masa se računa iz profila, dužine i visine
  {
    nosivost: 'Standardna',
    profili: [
      { tip: '80x60', debljina: '2.8mm', uloga: 'pojasevi' },
      { tip: '40x40', debljina: '2.8mm', uloga: 'ispuna' },
    ],
  },
  {
    nosivost: 'Veća',
    profili: [
      { tip: '80x60', debljina: '3.8mm', uloga: 'pojasevi' },
      { tip: '40x40', debljina: '2.8mm', uloga: 'ispuna' },
    ],
  },
  {
    nosivost: 'Najveća',
    profili: [
      { tip: '80x80', debljina: '3.8mm', uloga: 'pojasevi' },
      { tip: '40x40', debljina: '3.8mm', uloga: 'ispuna' },
    ],
  },
]

// --- Podaci rožnjača (masa u kg po metru), od najlakše ka najtežoj ---
export const ROZNJACE = {
  '60x40': { '2.8': { masa: 4, cenaPoMetru: 6.25 } },
  '80x40': { '2.8': { masa: 5.0, cenaPoMetru: 8.6 } },
  '80x60': { '2.8': { masa: 6.0, cenaPoMetru: 10.25 } },
  '100x50': { '2.8': { masa: 6.3, cenaPoMetru: 10.75 } }, // novo
  '100x60': { '2.8': { masa: 6.8, cenaPoMetru: 12.25 } },
  '120x60': { '2.8': { masa: 7.7, cenaPoMetru: 13.15 } }, // novo
  '120x80': { '2.8': { masa: 8.5, cenaPoMetru: 14.45 } }, // novo
}

// --- Cene anker ploča po dimenzijama stubova ---
export const ANKER_PLOCA_CENA = {
  '80x60': 17, // € // novo, kao za 100x100
  '80x80': 17, // € // novo, kao za 100x100
  '100x100': 17, // €
  '120x120': 20, // €
  '150x150': 30  // €
}

export const ANKER_PLOCA_OPIS = 'Navoj M18 8,8 kvalitet, 30cm dužina'

export const ANKER_SRAFO_CENA = [
  { tip: '80x60', debljina: '16mm', duzina: '300mm', cena: 10 }, // novo
  { tip: '80x80', debljina: '16mm', duzina: '300mm', cena: 10 }, // novo
  { tip: '100x100', debljina: '16mm', duzina: '300mm', cena: 10 },
  { tip: '120x120', debljina: '16mm', duzina: '300mm', cena: 14 },
  { tip: '150x150', debljina: '20mm', duzina: '300mm', cena: 20 },
]

export const formatAnkerSrafOpis = (ankerSrafData) => {
  if (!ankerSrafData) return 'M16 x 300mm'
  return `M${ankerSrafData.debljina.replace('mm', '')} x ${ankerSrafData.duzina}`
}

// Rešetka na vrhu stuba ima i krajnje vertikale od profila pojasa: koliko metara pojasa više po binderu
export const POJAS_NA_VRHU_STUBA = { '11': 2, '12': 1, '13': 2, '14': 1, '15': 1, '16': 1, '17': 2, '18': 1 }
