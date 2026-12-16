export function split(text) {
  return text ? text.replaceAll('\r\n', '\n').replace(/\n$/, '').split('\n') : []
}

// Small exact line comparison. Large pairs fall back to an intact file view.
export function difference(latest, picked) {
  if (latest.length + picked.length > 200000) return null
  const a = split(latest),
    b = split(picked),
    m = a.length,
    n = b.length
  if (m + n > 5000 || m * n > 1500000) return null
  const rows = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      rows[i][j] = a[i] === b[j] ? 1 + rows[i + 1][j + 1] : Math.max(rows[i + 1][j], rows[i][j + 1])
  const out = []
  let i = 0,
    j = 0
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      out.push(['', j + 1, b[j]])
      i++
      j++
    } else if (i < m && (j >= n || rows[i + 1][j] >= rows[i][j + 1])) {
      out.push(['del', '', a[i]])
      i++
    } else {
      out.push(['add', j + 1, b[j]])
      j++
    }
  }
  return out
}
