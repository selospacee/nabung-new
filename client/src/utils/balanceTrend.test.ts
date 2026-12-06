import { describe, it, expect } from 'vitest'
import { computeDailyBalance, MAX_DAILY_POINTS } from './balanceTrend'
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

describe('computeDailyBalance', () => {
  it('tanpa transaksi: satu titik per hari, semua 0', () => {
    const r = computeDailyBalance([], ['a1'], '2026-06-01', '2026-06-03')
    expect(r).toEqual([
      { date: '2026-06-01', balance: 0 },
      { date: '2026-06-02', balance: 0 },
      { date: '2026-06-03', balance: 0 },
    ])
  })

  it('saldo awal diambil dari transaksi sebelum rentang', () => {
    const txs = [
      tx({ accountId: 'a1', type: 'income', amount: 100_000, date: '2026-05-20' }),
      tx({ accountId: 'a1', type: 'expense', amount: 30_000, date: '2026-05-31' }),
      tx({ accountId: 'a1', type: 'income', amount: 5_000, date: '2026-06-02' }),
    ]
    const r = computeDailyBalance(txs, ['a1'], '2026-06-01', '2026-06-03')
    expect(r.map(p => p.balance)).toEqual([70_000, 75_000, 75_000])
  })

  it('banyak transaksi dalam satu hari dijumlahkan', () => {
    const txs = [
      tx({ accountId: 'a1', type: 'income', amount: 1_000_000, date: '2026-06-10' }),
      tx({ accountId: 'a1', type: 'expense', amount: 250_000, date: '2026-06-10' }),
      tx({ accountId: 'a1', type: 'expense', amount: 50_000, date: '2026-06-10T18:30:00Z' }),
    ]
    const r = computeDailyBalance(txs, ['a1'], '2026-06-09', '2026-06-10')
    expect(r).toEqual([
      { date: '2026-06-09', balance: 0 },
      { date: '2026-06-10', balance: 700_000 },
    ])
  })

  it('hari tanpa transaksi mempertahankan saldo sebelumnya', () => {
    const txs = [
      tx({ accountId: 'a1', type: 'income', amount: 200_000, date: '2026-06-01' }),
      tx({ accountId: 'a1', type: 'expense', amount: 80_000, date: '2026-06-04' }),
    ]
    const r = computeDailyBalance(txs, ['a1'], '2026-06-01', '2026-06-05')
    expect(r.map(p => p.balance)).toEqual([200_000, 200_000, 200_000, 120_000, 120_000])
  })

  it('transfer netral, transaksi terhapus, dan akun asing diabaikan', () => {
    const txs = [
      tx({ accountId: 'a1', type: 'income', amount: 100_000, date: '2026-06-01' }),
      tx({ accountId: 'a1', type: 'transfer', amount: 999_999, date: '2026-06-01' }),
      tx({ accountId: 'a2', type: 'transfer', amount: 40_000, date: '2026-06-02' }),
      tx({ accountId: 'a1', type: 'expense', amount: 50_000, date: '2026-06-02', deletedAt: '2026-06-03' }),
      tx({ accountId: 'x9', type: 'income', amount: 777_777, date: '2026-06-02' }),
    ]
    const r = computeDailyBalance(txs, ['a1', 'a2'], '2026-06-01', '2026-06-02')
    expect(r).toEqual([
      { date: '2026-06-01', balance: 100_000 },
      { date: '2026-06-02', balance: 100_000 },
    ])
  })

  it('rentang lebih dari 366 hari dipotong ke 366 hari terakhir, saldo awal tetap utuh', () => {
    const txs = [
      tx({ accountId: 'a1', type: 'income', amount: 100_000, date: '2025-01-10' }), // sebelum potongan
      tx({ accountId: 'a1', type: 'expense', amount: 30_000, date: '2025-06-15' }), // hari pertama potongan
    ]
    const r = computeDailyBalance(txs, ['a1'], '2025-01-01', '2026-06-15')
    expect(r).toHaveLength(MAX_DAILY_POINTS)
    expect(r[0]).toEqual({ date: '2025-06-15', balance: 70_000 })
    expect(r[r.length - 1].date).toBe('2026-06-15')
  })

  it('batas akhir bulan dan tahun, serta 29 Februari, memakai tanggal kalender yang benar', () => {
    const txs = [
      tx({ accountId: 'a1', type: 'income', amount: 10_000, date: '2025-12-31' }),
      tx({ accountId: 'a1', type: 'expense', amount: 4_000, date: '2026-01-01' }),
    ]
    const r = computeDailyBalance(txs, ['a1'], '2025-12-30', '2026-01-02')
    expect(r).toEqual([
      { date: '2025-12-30', balance: 0 },
      { date: '2025-12-31', balance: 10_000 },
      { date: '2026-01-01', balance: 6_000 },
      { date: '2026-01-02', balance: 6_000 },
    ])

    const leap = computeDailyBalance([], ['a1'], '2028-02-28', '2028-03-01')
    expect(leap.map(p => p.date)).toEqual(['2028-02-28', '2028-02-29', '2028-03-01'])
  })

  it('titik terakhir sama dengan Total Balance bila rentang mencakup transaksi terakhir', () => {
    const txs = [
      tx({ accountId: 'a1', type: 'income', amount: 1_000_000, date: '2026-01-10' }),
      tx({ accountId: 'a2', type: 'expense', amount: 250_000, date: '2026-06-20' }), // akun terhapus lunak, tetap dihitung
      tx({ accountId: 'x9', type: 'income', amount: 999_999, date: '2026-02-01' }), // akun tidak dikenal
      tx({ accountId: 'a1', type: 'expense', amount: 50_000, date: '2026-06-22', deletedAt: '2026-06-23' }),
    ]
    const accountIds = ['a1', 'a2']
    const balances: Record<string, number> = {}
    for (const t of txs) {
      if (t.deletedAt) continue
      if (t.type === 'income') balances[t.accountId] = (balances[t.accountId] ?? 0) + t.amount
      else if (t.type === 'expense') balances[t.accountId] = (balances[t.accountId] ?? 0) - t.amount
    }
    const totalBalance = accountIds.reduce((sum, id) => sum + (balances[id] ?? 0), 0)

    const r = computeDailyBalance(txs, accountIds, '2026-06-01', '2026-06-30')
    expect(r).toHaveLength(30)
    expect(r[r.length - 1].balance).toBe(totalBalance)
    expect(totalBalance).toBe(750_000)
  })
})
