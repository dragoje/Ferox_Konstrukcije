/*
 * Metod konačnih elemenata za prostorne okvire (Euler–Bernoulli gredni element, 12 stepeni slobode).
 * Jedinice: kN, m, rad. Ose: x duž hale, y uvis, z po širini.
 *
 * Štap: { i, j, A, I1, I2, J, visina: [x,y,z], zglob: { i: [r1, r2], j: [r1, r2] }, q: po slučaju }
 *   I1 je inercija za savijanje u ravni pravca `visina` (visina profila), I2 za savijanje upravno na nju.
 *   zglob oslobađa obrtanje na kraju štapa: r1 savijanje u ravni visine, r2 bočno.
 *   spoj (kNm/rad) je popustljiva veza na oba kraja u ravni visine, umesto zgloba; samo za štap bez linijskog opterećenja.
 */
export const E = 210e6 // kN/m²
export const G = 81e6

const KRUTO = 1e-12

function lokalneOse(a, b, visina) {
  const d = [b.x - a.x, b.y - a.y, b.z - a.z]
  const L = Math.hypot(...d)
  const ex = d.map((v) => v / L)
  const s = visina[0] * ex[0] + visina[1] * ex[1] + visina[2] * ex[2]
  let ey = visina.map((v, k) => v - s * ex[k])
  const n = Math.hypot(...ey)
  ey = ey.map((v) => v / n)
  const ez = [ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]]
  return { L, R: [ex, ey, ez] }
}

// Lokalna matrica krutosti, redosled: u, v, w, θx, θy, θz na kraju i, pa na kraju j
function lokalnaKrutost({ A, I1, I2, J }, L) {
  const k = Array.from({ length: 12 }, () => new Float64Array(12))
  const set = (a, b, v) => { k[a][b] = v; k[b][a] = v }
  const ea = (E * A) / L
  const gj = (G * J) / L
  set(0, 0, ea); set(6, 6, ea); set(0, 6, -ea)
  set(3, 3, gj); set(9, 9, gj); set(3, 9, -gj)
  // savijanje u ravni x–y (I1, θz)
  const a = (E * I1) / L ** 3
  set(1, 1, 12 * a); set(7, 7, 12 * a); set(1, 7, -12 * a)
  set(1, 5, 6 * a * L); set(1, 11, 6 * a * L); set(5, 7, -6 * a * L); set(7, 11, -6 * a * L)
  set(5, 5, 4 * a * L * L); set(11, 11, 4 * a * L * L); set(5, 11, 2 * a * L * L)
  // savijanje u ravni x–z (I2, θy)
  const b = (E * I2) / L ** 3
  set(2, 2, 12 * b); set(8, 8, 12 * b); set(2, 8, -12 * b)
  set(2, 4, -6 * b * L); set(2, 10, -6 * b * L); set(4, 8, 6 * b * L); set(8, 10, 6 * b * L)
  set(4, 4, 4 * b * L * L); set(10, 10, 4 * b * L * L); set(4, 10, 2 * b * L * L)
  return k
}

// Sile na krajevima usled ravnomernog opterećenja q = [qx, qy, qz] u lokalnim osama (čvorno ekvivalentno opterećenje)
function ekvivalentnoOpterecenje([qx, qy, qz], L) {
  const f = new Float64Array(12)
  f[0] = f[6] = (qx * L) / 2
  f[1] = f[7] = (qy * L) / 2
  f[5] = (qy * L * L) / 12
  f[11] = -f[5]
  f[2] = f[8] = (qz * L) / 2
  f[4] = -(qz * L * L) / 12
  f[10] = -f[4]
  return f
}

// Statička kondenzacija oslobođenih obrtanja (zglobova): menja k i sva opterećenja f na mestu
function kondenzuj(k, fs, slobodni) {
  for (const r of slobodni) {
    const krr = k[r][r]
    if (Math.abs(krr) < KRUTO) continue
    const red = Float64Array.from(k[r])
    for (const f of fs) {
      const fr = f[r] / krr
      for (let i = 0; i < 12; i++) f[i] -= red[i] * fr
      f[r] = 0
    }
    for (let i = 0; i < 12; i++) {
      const m = red[i] / krr
      if (m === 0) continue
      for (let j = 0; j < 12; j++) k[i][j] -= m * red[j]
    }
    for (let i = 0; i < 12; i++) { k[r][i] = 0; k[i][r] = 0 }
  }
}

const uGlobalne = (R, v) => { // Tᵀ v
  const g = new Float64Array(12)
  for (let b = 0; b < 4; b++) for (let c = 0; c < 3; c++) {
    g[3 * b + c] = R[0][c] * v[3 * b] + R[1][c] * v[3 * b + 1] + R[2][c] * v[3 * b + 2]
  }
  return g
}
const uLokalne = (R, v) => { // T v
  const l = new Float64Array(12)
  for (let b = 0; b < 4; b++) for (let c = 0; c < 3; c++) {
    l[3 * b + c] = R[c][0] * v[3 * b] + R[c][1] * v[3 * b + 1] + R[c][2] * v[3 * b + 2]
  }
  return l
}

function globalnaKrutost(k, R) {
  const kT = Array.from({ length: 12 }, () => new Float64Array(12))
  for (let i = 0; i < 12; i++) for (let b = 0; b < 4; b++) for (let c = 0; c < 3; c++) {
    kT[i][3 * b + c] = k[i][3 * b] * R[0][c] + k[i][3 * b + 1] * R[1][c] + k[i][3 * b + 2] * R[2][c]
  }
  const kg = Array.from({ length: 12 }, () => new Float64Array(12))
  for (let j = 0; j < 12; j++) for (let b = 0; b < 4; b++) for (let c = 0; c < 3; c++) {
    kg[3 * b + c][j] = R[0][c] * kT[3 * b][j] + R[1][c] * kT[3 * b + 1][j] + R[2][c] * kT[3 * b + 2][j]
  }
  return kg
}

/** Simetrična trakasta matrica (skyline): za svaki red se pamti od prve kolone koja nije nula */
function napraviMatricu(n, spiskoviStepeni) {
  const prvi = Int32Array.from({ length: n }, (_, i) => i)
  for (const dofs of spiskoviStepeni) {
    const akt = dofs.filter((d) => d >= 0)
    const min = Math.min(...akt)
    for (const d of akt) if (min < prvi[d]) prvi[d] = min
  }
  const poc = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) poc[i + 1] = poc[i] + (i - prvi[i] + 1)
  const K = new Float64Array(poc[n])
  const na = (i, j) => poc[i] + (j - prvi[i])
  return {
    dodaj: (i, j, v) => { K[na(i, j)] += v },
    // y = K·x (samo pre razlaganja)
    mnozi: (x) => {
      const y = new Float64Array(n)
      for (let i = 0; i < n; i++) {
        const o = poc[i] - prvi[i]
        let z = K[o + i] * x[i]
        for (let k = prvi[i]; k < i; k++) { z += K[o + k] * x[k]; y[k] += K[o + k] * x[i] }
        y[i] += z
      }
      return y
    },
    // Cholesky K = L·Lᵀ po redovima
    razlozi: () => {
      let dijagMax = 0
      for (let i = 0; i < n; i++) dijagMax = Math.max(dijagMax, K[na(i, i)])
      for (let i = 0; i < n; i++) {
        const pi = prvi[i]
        const oi = poc[i] - pi
        for (let j = pi; j <= i; j++) {
          const pj = prvi[j]
          const oj = poc[j] - pj
          let zbir = K[oi + j]
          for (let k = Math.max(pi, pj); k < j; k++) zbir -= K[oi + k] * K[oj + k]
          if (j < i) K[oi + j] = zbir / K[oj + j]
          else {
            if (!(zbir > dijagMax * 1e-13)) throw new Error('Konstrukcija nije stabilna (mehanizam)')
            K[oi + i] = Math.sqrt(zbir)
          }
        }
      }
    },
    // Rešava K·x = f na mestu (posle razlaganja)
    resi: (f) => {
      for (let i = 0; i < n; i++) {
        const o = poc[i] - prvi[i]
        let zbir = f[i]
        for (let k = prvi[i]; k < i; k++) zbir -= K[o + k] * f[k]
        f[i] = zbir / K[o + i]
      }
      for (let i = n - 1; i >= 0; i--) {
        const o = poc[i] - prvi[i]
        f[i] /= K[o + i]
        const v = f[i]
        for (let k = prvi[i]; k < i; k++) f[k] -= K[o + k] * v
      }
      return f
    },
  }
}

/** Redni brojevi nepoznatih; čvorovi idu po dužini hale, pa je matrica uska */
function numerisi(cvorovi) {
  const red = cvorovi.map((_, i) => i).sort((a, b) => cvorovi[a].x - cvorovi[b].x || cvorovi[a].z - cvorovi[b].z || cvorovi[a].y - cvorovi[b].y)
  const dof = cvorovi.map(() => new Int32Array(6).fill(-1))
  let n = 0
  for (const i of red) for (let d = 0; d < 6; d++) if (!cvorovi[i].oslonac?.[d]) dof[i][d] = n++
  return { dof, n }
}

// Popustljiv spoj na oba kraja, u ravni visine: obrtna opruga između čvora i štapa (štap bez sopstvenog opterećenja)
function popustljivSpoj(k, kfi) {
  for (const r of [5, 11]) {
    const red = Float64Array.from(k[r])
    const z = red[r] + kfi
    for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) k[a][b] -= (red[a] * red[b]) / z
    for (let a = 0; a < 12; a++) { k[r][a] = (red[a] * kfi) / z; k[a][r] = k[r][a] }
    k[r][r] = kfi - (kfi * kfi) / z
  }
}

const slobodnaObrtanja = (zglob) => [[zglob?.i?.[0], 5], [zglob?.i?.[1], 4], [zglob?.j?.[0], 11], [zglob?.j?.[1], 10]].filter(([ima]) => ima).map(([, d]) => d)

// Uticaj normalne sile (zatezanje +) na krutost štapa na savijanje
function geometrijskaKrutost(N, L) {
  const k = Array.from({ length: 12 }, () => new Float64Array(12))
  const c = N / (30 * L)
  const set = (a, b, v) => { k[a][b] = v * c; k[b][a] = v * c }
  for (const [v1, t1, v2, t2, zn] of [[1, 5, 7, 11, 1], [2, 4, 8, 10, -1]]) {
    set(v1, v1, 36); set(v2, v2, 36); set(v1, v2, -36)
    for (const t of [t1, t2]) { set(v1, t, zn * 3 * L); set(v2, t, -zn * 3 * L) }
    set(t1, t1, 4 * L * L); set(t2, t2, 4 * L * L); set(t1, t2, -L * L)
  }
  return k
}

/**
 * Koliko puta sme da poraste opterećenje dok cela konstrukcija ne izvije: najmanje α > 0 iz [K + α·Kg(N)]·φ = 0.
 * N je sila po štapu (zatezanje +), opruge: [čvor, stepen, krutost]. Lanczosov postupak sa skalarnim proizvodom K.
 * Vraća i oblik izvijanja φ (φᵀKφ = 1, isti redosled nepoznatih kao resiModel) i sile koje taj oblik pravi u štapovima.
 */
export function kriticniMnozilac({ cvorovi, stapovi }, N, { opruge = [], koraka = 40 } = {}) {
  const { dof, n } = numerisi(cvorovi)
  const dofs = stapovi.map((s) => [...dof[s.i], ...dof[s.j]])
  const K = napraviMatricu(n, dofs)
  const Kg = napraviMatricu(n, dofs)
  const EPS = 1e-4
  const osnovno = []
  stapovi.forEach((st, e) => {
    const { L, R } = lokalneOse(cvorovi[st.i], cvorovi[st.j], st.visina)
    // Osobine štapa sa silom N·EPS i bez nje; razlika daje geometrijsku krutost i za štapove sa zglobom
    const napravi = (sila) => {
      const k = lokalnaKrutost(st, L)
      if (sila) { const g = geometrijskaKrutost(sila * EPS, L); for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) k[a][b] += g[a][b] }
      if (st.spoj) popustljivSpoj(k, st.spoj)
      kondenzuj(k, [], slobodnaObrtanja(st.zglob))
      if (!sila) osnovno[e] = { k, R }
      return globalnaKrutost(k, R)
    }
    const k0 = napravi(0)
    const k1 = N[e] ? napravi(N[e]) : null
    for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) {
      const [i, j] = [dofs[e][a], dofs[e][b]]
      if (i < 0 || j < 0 || j > i) continue
      K.dodaj(i, j, k0[a][b])
      if (k1) Kg.dodaj(i, j, (k1[a][b] - k0[a][b]) / EPS)
    }
  })
  for (const [c, d, k] of opruge) if (dof[c][d] >= 0) K.dodaj(dof[c][d], dof[c][d], k)
  K.razlozi()
  const puta = (a, b) => { let z = 0; for (let i = 0; i < n; i++) z += a[i] * b[i]; return z }
  // A = K⁻¹·(−Kg), simetrična u proizvodu K. Uz svaki vektor v čuva se i K·v.
  let kv = Float64Array.from({ length: n }, (_, i) => Math.sin(1 + i * 0.7))
  let v = K.resi(Float64Array.from(kv))
  let nor = Math.sqrt(puta(v, kv))
  const V = []
  const KV = []
  const alfa = []
  const beta = []
  for (let k = 0; k < Math.min(koraka, n); k++) {
    v = v.map((x) => x / nor); kv = kv.map((x) => x / nor)
    V.push(v); KV.push(kv)
    const kw = Kg.mnozi(v).map((x) => -x)
    alfa.push(puta(v, kw))
    for (let pon = 0; pon < 2; pon++) for (let q = 0; q < V.length; q++) { const c = puta(V[q], kw); for (let i = 0; i < n; i++) kw[i] -= c * KV[q][i] }
    const w = K.resi(Float64Array.from(kw))
    nor = Math.sqrt(Math.max(0, puta(w, kw)))
    if (!(nor > 1e-12)) break
    beta.push(nor)
    v = w; kv = kw
  }
  // Najveća sopstvena vrednost trodijagonalne matrice: broj negativnih članova Šturmovog niza
  const m = alfa.length
  let [lo, hi] = [0, Math.max(...alfa.map((x, i) => x + (beta[i - 1] || 0) + (i < m - 1 ? beta[i] : 0)))]
  const nema = { alfa: Infinity, oblik: null, sile: null }
  if (!(hi > 0)) return nema
  const iznad = (x) => { // ima li sopstvenih vrednosti većih od x
    let d = 1
    for (let i = 0; i < m; i++) { d = x - alfa[i] - (i ? beta[i - 1] ** 2 / d : 0); if (d <= 0) return true; if (d === 0) d = 1e-30 }
    return false
  }
  for (let i = 0; i < 60; i++) { const x = (lo + hi) / 2; if (iznad(x)) lo = x; else hi = x }
  if (!(hi > 1e-9)) return nema
  // Sopstveni vektor: dva koraka inverzne iteracije na trodijagonalnoj matrici
  let y = new Float64Array(m).fill(1)
  const pomak = hi * (1 + 1e-9)
  for (let kor = 0; kor < 3; kor++) {
    const [d, b] = [new Float64Array(m), Float64Array.from(y)]
    for (let i = 0; i < m; i++) {
      d[i] = pomak - alfa[i] - (i ? beta[i - 1] ** 2 / d[i - 1] : 0)
      if (i) b[i] += (beta[i - 1] * b[i - 1]) / d[i - 1]
    }
    for (let i = m - 1; i >= 0; i--) y[i] = (b[i] + (i < m - 1 ? beta[i] * y[i + 1] : 0)) / d[i]
    const duz = Math.sqrt(y.reduce((z, q) => z + q * q, 0))
    y = y.map((q) => q / duz)
  }
  const oblik = new Float64Array(n)
  V.forEach((v1, k) => { for (let i = 0; i < n; i++) oblik[i] += y[k] * v1[i] })
  const sile = osnovno.map(({ k, R }, e) => {
    const ul = uLokalne(R, dofs[e].map((i) => (i >= 0 ? oblik[i] : 0)))
    return Float64Array.from(k, (red) => red.reduce((z, q, b) => z + q * ul[b], 0))
  })
  return { alfa: 1 / hi, oblik, sile }
}

/**
 * model: { cvorovi: [{x,y,z, oslonac?: bool[6]}], stapovi, slucajevi: [{ naziv, cvorne: Map|[[cvor, [6]]], linijske: [[stap, [gx,gy,gz]]] }] }
 * linijsko opterećenje je u globalnim osama, kN po metru dužine štapa.
 * Vraća pomeranja, sile na krajevima štapova (lokalno) i reakcije po slučaju.
 */
export function resiModel({ cvorovi, stapovi, slucajevi }) {
  const { dof, n } = numerisi(cvorovi)

  const brojS = slucajevi.length
  const F = slucajevi.map(() => new Float64Array(n))
  const linijske = stapovi.map(() => slucajevi.map(() => null))
  slucajevi.forEach((sl, s) => {
    for (const [c, f] of sl.cvorne || []) for (let d = 0; d < 6; d++) if (f[d] && dof[c][d] >= 0) F[s][dof[c][d]] += f[d]
    for (const [e, q] of sl.linijske || []) {
      const p = linijske[e][s] || [0, 0, 0]
      linijske[e][s] = [p[0] + q[0], p[1] + q[1], p[2] + q[2]]
    }
  })

  const pre = stapovi.map((st, e) => {
    const { L, R } = lokalneOse(cvorovi[st.i], cvorovi[st.j], st.visina)
    if (!(L > 1e-6)) throw new Error(`Štap ${e} ima dužinu nula`)
    const k = lokalnaKrutost(st, L)
    const fe = slucajevi.map((_, s) => {
      const q = linijske[e][s]
      if (!q) return new Float64Array(12)
      return ekvivalentnoOpterecenje(R.map((r) => r[0] * q[0] + r[1] * q[1] + r[2] * q[2]), L)
    })
    if (st.spoj) popustljivSpoj(k, st.spoj)
    kondenzuj(k, fe, slobodnaObrtanja(st.zglob))
    return { L, R, k, fe, dofs: [...dof[st.i], ...dof[st.j]] }
  })

  const matrica = napraviMatricu(n, pre.map((p) => p.dofs))
  const elementi = pre.map((p) => globalnaKrutost(p.k, p.R))
  pre.forEach((p, e) => {
    const kg = elementi[e]
    const fg = p.fe.map((f) => uGlobalne(p.R, f))
    for (let a = 0; a < 12; a++) {
      const i = p.dofs[a]
      if (i < 0) continue
      for (let s = 0; s < brojS; s++) F[s][i] += fg[s][a]
      for (let b = 0; b < 12; b++) {
        const j = p.dofs[b]
        if (j >= 0 && j <= i) matrica.dodaj(i, j, kg[a][b])
      }
    }
  })
  const Fkopija = F.map((f) => Float64Array.from(f))
  matrica.razlozi()
  for (const f of F) matrica.resi(f)

  // Pomeranja po čvorovima, sile u štapovima, reakcije i ostatak ravnoteže K·u − F
  const pomeranja = F.map((f) => {
    const u = new Float64Array(cvorovi.length * 6)
    dof.forEach((d, c) => { for (let k = 0; k < 6; k++) if (d[k] >= 0) u[6 * c + k] = f[d[k]] })
    return u
  })
  const reakcije = slucajevi.map(() => new Map())
  const sile = slucajevi.map(() => new Array(stapovi.length))
  const ostatak = slucajevi.map(() => new Float64Array(n))
  pre.forEach((p, e) => {
    const { i, j } = stapovi[e]
    for (let s = 0; s < brojS; s++) {
      const ug = new Float64Array(12)
      for (let d = 0; d < 6; d++) { ug[d] = pomeranja[s][6 * i + d]; ug[6 + d] = pomeranja[s][6 * j + d] }
      const ul = uLokalne(p.R, ug)
      const fl = new Float64Array(12)
      for (let a = 0; a < 12; a++) {
        let z = -p.fe[s][a]
        for (let b = 0; b < 12; b++) z += p.k[a][b] * ul[b]
        fl[a] = z
      }
      sile[s][e] = fl
      const fg = uGlobalne(p.R, fl)
      for (let a = 0; a < 12; a++) {
        if (p.dofs[a] >= 0) { ostatak[s][p.dofs[a]] += fg[a]; continue }
        const c = a < 6 ? i : j
        const r = reakcije[s].get(c) || new Float64Array(6)
        r[a % 6] += fg[a]
        reakcije[s].set(c, r)
      }
    }
  })
  const cvornoF = slucajevi.map((sl) => {
    const f = new Float64Array(n)
    for (const [c, v] of sl.cvorne || []) for (let d = 0; d < 6; d++) if (v[d] && dof[c][d] >= 0) f[dof[c][d]] += v[d]
    return f
  })
  const greskaRavnoteze = slucajevi.map((_, s) => {
    let g = 0
    let m = 0
    for (let i = 0; i < n; i++) {
      g = Math.max(g, Math.abs(ostatak[s][i] - cvornoF[s][i]))
      m = Math.max(m, Math.abs(Fkopija[s][i]))
    }
    return m > 0 ? g / m : 0
  })
  // Sile direktno u oslonce (čvorno opterećenje na oslonjenom stepenu) idu u reakciju
  slucajevi.forEach((sl, s) => {
    for (const [c, v] of sl.cvorne || []) for (let d = 0; d < 6; d++) if (v[d] && dof[c][d] < 0) {
      const r = reakcije[s].get(c) || new Float64Array(6)
      r[d] -= v[d]
      reakcije[s].set(c, r)
    }
  })
  return { pomeranja, sile, reakcije, greskaRavnoteze, brojNepoznatih: n, duzine: pre.map((p) => p.L), ose: pre.map((p) => p.R), opterecenja: Fkopija }
}
