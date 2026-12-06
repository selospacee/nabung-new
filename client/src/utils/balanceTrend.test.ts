import { describe, it, expect } from 'vitest'
import { computeBalanceTrend } from './balanceTrend'
import type { Transaction } from '../types'

let seq = 0
function tx(p: Pick<Transaction, 'accountId' | 'type' | 'amount' | 'date'> & Partial<Transaction>): Transaction {
  seq += 1
  return {
    id: `t${seq}`,
    userId: 'u1',
    categoryId: null,
    cashierId: null,
    currency: 'IDR',
    description: '',
    notes: '',
    receiptImage: null,
    receiptOcrText: null,
    location: null,
    latitude: null,
    longitude: null,
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
    ...p,
  }
}

// "Sekarang" = Juni 2026
const NOW = new Date(2026, 5, 15)

describe('computeBalanceTrend', () => {
  it('tanpa transaksi: semua titik bernilai 0 dengan label bulan', () => {
    const r = computeBalanceTrend([], ['a1'], 3, NOW)
    expect(r).toEqual([
      { month: '2026-04', balance: 0 },
      { month: '2026-05', balance: 0 },
      { month: '2026-06', balance: 0 },
    ])
  })

  it('income dan expense terakumulasi lintas bulan', () => {
    const txs = [
      tx({ accountId: 'a1', type: 'income', amount: 1_000_000, date: '2026-04-05' }),
      tx({ accountId: 'a1', type: 'expense', amount: 200_000, date: '2026-04-20' }),
      tx({ accountId: 'a1', type: 'expense', amount: 300_000, date: '2026-05-10' }),
      tx({ accountId: 'a1', type: 'income', amount: 500_000, date: '2026-06-02' }),
    ]
    const r = computeBalanceTrend(txs, ['a1'], 3, NOW)
    expect(r.map(p => p.balance)).toEqual([800_000, 500_000, 1_000_000])
  })

  it('transfer netral dan transaksi terhapus tidak mengubah saldo', () => {
    const txs = [
      tx({ accountId: 'a1', type: 'income', amount: 100_000, date: '2026-05-01' }),
      tx({ accountId: 'a1', type: 'transfer', amount: 999_999, date: '2026-05-02' }),
      tx({ accountId: 'a2', type: 'transfer', amount: 40_000, date: '2026-06-03' }),
      tx({ accountId: 'a1', type: 'expense', amount: 50_000, date: '2026-06-04', deletedAt: '2026-06-05' }),
    ]
    const r = computeBalanceTrend(txs, ['a1', 'a2'], 2, NOW)
    expect(r).toEqual([
      { month: '2026-05', balance: 100_000 },
      { month: '2026-06', balance: 100_000 },
    ])
  })

  it('transaksi sebelum jendela masuk ke saldo awal jendela', () => {
    const txs = [
      tx({ accountId: 'a1', type: 'income', amount: 100_000, date: '2026-03-10' }),
      tx({ accountId: 'a1', type: 'expense', amount: 30_000, date: '2026-05-03' }),
    ]
    const r = computeBalanceTrend(txs, ['a1'], 2, NOW)
    expect(r).toEqual([
      { month: '2026-05', balance: 70_000 },
      { month: '2026-06', balance: 70_000 },
    ])
  })

  it('titik terakhir sama dengan total saldo semua akun (termasuk akun terhapus, tanpa akun asing dan transaksi masa depan)', () => {
    const txs = [
      tx({ accountId: 'a1', type: 'income', amount: 1_000_000, date: '2026-01-10' }),
      tx({ accountId: 'a2', type: 'expense', amount: 250_000, date: '2026-06-20' }), // a2 terhapus lunak, tetap dihitung
      tx({ accountId: 'x9', type: 'income', amount: 999_999, date: '2026-02-01' }), // akun tidak dikenal, diabaikan
      tx({ accountId: 'a1', type: 'expense', amount: 50_000, date: '2026-07-02' }), // masa depan, tetap masuk saldo sekarang
    ]
    const accountIds = ['a1', 'a2']

    // Referensi: aturan useAccountBalances + totalBalance di Dashboard
    const balances: Record<string, number> = {}
    for (const t of txs) {
      if (t.deletedAt) continue
      if (t.type === 'income') balances[t.accountId] = (balances[t.accountId] ?? 0) + t.amount
      else if (t.type === 'expense') balances[t.accountId] = (balances[t.accountId] ?? 0) - t.amount
    }
    const totalBalance = accountIds.reduce((sum, id) => sum + (balances[id] ?? 0), 0)

    const r = computeBalanceTrend(txs, accountIds, 6, NOW)
    expect(r).toHaveLength(6)
    expect(r[r.length - 1].balance).toBe(totalBalance)
    expect(totalBalance).toBe(700_000)
  })
})
