// Karakteristike kutijastih hladno oblikovanih profila po EN 10219-2 (sa zaobljenim ivicama). Ulaz mm, izlaz m, m², m⁴, m³.
const MEMO = new Map()

export function presekKutije(tip, debljina) {
  const kljuc = `${tip}|${debljina}`
  if (MEMO.has(kljuc)) return MEMO.get(kljuc)
  const [H, b] = String(tip).split('x').map(Number)
  const B = b || H
  const t = parseFloat(debljina)
  const ro = 2 * t
  const ri = t
  const kA = 1 - Math.PI / 4
  const kh = (10 - 3 * Math.PI) / (12 - 3 * Math.PI)
  const kI = 1 / 3 - Math.PI / 16 - 1 / (3 * (12 - 3 * Math.PI))
  const A = 2 * t * (B + H - 2 * t) - (4 - Math.PI) * (ro ** 2 - ri ** 2)
  const oko = (h, w) => { // savijanje gde je h visina preseka
    const hz = h / 2 - kh * ro
    const hx = (h - 2 * t) / 2 - kh * ri
    const I = (w * h ** 3) / 12 - ((w - 2 * t) * (h - 2 * t) ** 3) / 12
      - 4 * (kI * ro ** 4 + kA * ro ** 2 * hz ** 2) + 4 * (kI * ri ** 4 + kA * ri ** 2 * hx ** 2)
    const Wpl = (w * h ** 2) / 4 - ((w - 2 * t) * (h - 2 * t) ** 2) / 4 - 4 * kA * ro ** 2 * hz + 4 * kA * ri ** 2 * hx
    return { I, Wel: (2 * I) / h, Wpl }
  }
  const x = oko(H, B)
  const y = oko(B, H)
  const rs = (ro + ri) / 2
  const obim = 2 * (B - t + H - t) - 2 * rs * (4 - Math.PI)
  const Ah = (B - t) * (H - t) - rs ** 2 * (4 - Math.PI)
  const J = (t ** 3 * obim) / 3 + (4 * Ah ** 2 * t) / obim
  // Klasa preseka: pritisnut zid c/t, c = strana − 3t (S235, ε = 1)
  const ct = (Math.max(H, B) - 3 * t) / t
  const rez = {
    tip, t: t / 1e3, H: H / 1e3, B: B / 1e3, A: A / 1e6,
    I1: x.I / 1e12, Wel1: x.Wel / 1e9, Wpl1: x.Wpl / 1e9,
    I2: y.I / 1e12, Wel2: y.Wel / 1e9, Wpl2: y.Wpl / 1e9,
    J: J / 1e12, klasa: ct <= 33 ? 1 : ct <= 38 ? 2 : ct <= 42 ? 3 : 4,
  }
  MEMO.set(kljuc, rez)
  return rez
}
