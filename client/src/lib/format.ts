export const num = (n: number) => Intl.NumberFormat('en').format(n)
export const compact = (n: number | null) => (n === null ? '—' : Intl.NumberFormat('en', { notation: 'compact' }).format(n))
export const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'never')

export function bytes(n: number | null) {
  if (n === null) return ''
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`
  return `${(n / 1024 ** 3).toFixed(2)} GB`
}
