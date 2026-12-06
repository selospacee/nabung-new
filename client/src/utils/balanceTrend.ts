import type { Transaction } from '../types'

export interface BalancePoint {
  /** Label bulan 'YYYY-MM', sama dengan computeMonthlyTrend */
  month: string
  /** Total saldo semua akun di akhir bulan, dalam cents */
  balance: number
}

function ymOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/**
 * Saldo total dari waktu ke waktu untuk `months` bulan terakhir.
 *
 * Aturan saldo mengikuti useAccountBalances + totalBalance di Dashboard:
 * - saldo awal tiap akun 0 (tidak ada field initialBalance)
 * - income menambah, expense mengurangi, transfer netral
 * - transaksi terhapus (deletedAt) diabaikan
 * - hanya transaksi di akun yang ada di `accountIds` (termasuk akun terhapus lunak)
 *
 * Titik terakhir mencakup seluruh transaksi (termasuk tanggal setelah bulan ini)
 * supaya sama dengan Total Balance yang tampil di kartu.
 */
export function computeBalanceTrend(
  transactions: Transaction[],
  accountIds: readonly string[],
  months: number,
  now: Date,
): BalancePoint[] {
  if (months <= 0) return []

  const ids = new Set(accountIds)
  const deltas = transactions
    .filter(t => !t.deletedAt && ids.has(t.accountId) && (t.type === 'income' || t.type === 'expense'))
    .map(t => ({ date: t.date, delta: t.type === 'income' ? t.amount : -t.amount }))

  const yms: string[] = []
  for (let i = months - 1; i >= 0; i--) {
    yms.push(ymOf(new Date(now.getFullYear(), now.getMonth() - i, 1)))
  }

  // Saldo awal jendela = semua transaksi sebelum bulan pertama
  const firstStart = `${yms[0]}-01`
  let running = 0
  for (const x of deltas) {
    if (x.date < firstStart) running += x.delta
  }

  const points: BalancePoint[] = yms.map(ym => {
    const prefix = ym + '-'
    for (const x of deltas) {
      if (x.date.startsWith(prefix)) running += x.delta
    }
    return { month: ym, balance: running }
  })

  // Titik terakhir = saldo sekarang: tambahkan transaksi setelah akhir bulan terakhir
  const nextStart = `${ymOf(new Date(now.getFullYear(), now.getMonth() + 1, 1))}-01`
  const future = deltas
    .filter(x => x.date >= nextStart)
    .reduce((sum, x) => sum + x.delta, 0)
  points[points.length - 1].balance += future

  return points
}
