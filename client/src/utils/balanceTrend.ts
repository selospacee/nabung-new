import type { Transaction } from '../types'

export interface DailyBalancePoint {
  /** Tanggal kalender 'YYYY-MM-DD' */
  date: string
  /** Total saldo semua akun di akhir hari tersebut, dalam cents */
  balance: number
}

/** Batas jumlah titik; rentang lebih panjang dipotong ke N hari terakhir. */
export const MAX_DAILY_POINTS = 366

const DAY_MS = 24 * 60 * 60 * 1000

/** 'YYYY-MM-DD' (atau ISO berwaktu, dipotong 10 karakter) -> epoch ms tengah malam UTC. */
function isoToUtcDay(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function utcDayToIso(ms: number): string {
  const d = new Date(ms)
  const y = String(d.getUTCFullYear()).padStart(4, '0')
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Saldo total per hari kalender dari `startDate` sampai `endDate` (inklusif).
 *
 * Aturan saldo mengikuti useAccountBalances + totalBalance di Dashboard:
 * - saldo awal tiap akun 0 (tidak ada field initialBalance)
 * - income menambah, expense mengurangi, transfer netral
 * - transaksi terhapus (deletedAt) diabaikan
 * - hanya transaksi di akun yang ada di `accountIds` (termasuk akun terhapus lunak)
 *
 * Saldo hari D = semua delta sebelum `startDate` + delta sampai akhir hari D.
 * Bila `endDate` tidak sebelum tanggal transaksi terakhir, titik terakhir sama
 * dengan Total Balance yang tampil di kartu.
 */
export function computeDailyBalance(
  transactions: Transaction[],
  accountIds: readonly string[],
  startDate: string,
  endDate: string,
): DailyBalancePoint[] {
  let startMs = isoToUtcDay(startDate)
  const endMs = isoToUtcDay(endDate)
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return []

  const maxSpanMs = (MAX_DAILY_POINTS - 1) * DAY_MS
  if (endMs - startMs > maxSpanMs) startMs = endMs - maxSpanMs

  const startIso = utcDayToIso(startMs)
  const endIso = utcDayToIso(endMs)

  const ids = new Set(accountIds)
  const deltas = transactions
    .filter(t => !t.deletedAt && ids.has(t.accountId) && (t.type === 'income' || t.type === 'expense'))
    .map(t => ({ day: t.date.slice(0, 10), delta: t.type === 'income' ? t.amount : -t.amount }))

  // Saldo awal = semua delta sebelum hari pertama rentang
  let running = 0
  const perDay = new Map<string, number>()
  for (const x of deltas) {
    if (x.day < startIso) {
      running += x.delta
    } else if (x.day <= endIso) {
      perDay.set(x.day, (perDay.get(x.day) ?? 0) + x.delta)
    }
  }

  const points: DailyBalancePoint[] = []
  for (let ms = startMs; ms <= endMs; ms += DAY_MS) {
    const day = utcDayToIso(ms)
    running += perDay.get(day) ?? 0
    points.push({ date: day, balance: running })
  }
  return points
}
