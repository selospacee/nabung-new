import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import {
  HIDE_BALANCE_KEY,
  maskAmount,
  readHideBalance,
  writeHideBalance,
  useHideBalance,
} from './useHideBalance'

function fakeStorage(store: Map<string, string> = new Map()) {
  return {
    store,
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, String(v)) },
    removeItem: (k: string) => { store.delete(k) },
    clear: () => store.clear(),
    key: () => null,
    get length() { return store.size },
  }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('maskAmount', () => {
  it('mengembalikan nominal apa adanya bila tidak tersamar', () => {
    expect(maskAmount('Rp1.500.000,00', false)).toBe('Rp1.500.000,00')
  })

  it('mengganti nominal dengan placeholder tetap bila tersamar', () => {
    expect(maskAmount('Rp1.500.000,00', true)).toBe('••••••')
    expect(maskAmount('Rp0,00', true)).toBe('••••••')
    expect(maskAmount('-Rp12,00', true)).toBe('••••••')
  })
})

describe('readHideBalance / writeHideBalance', () => {
  it('default tampil bila belum ada preferensi', () => {
    vi.stubGlobal('localStorage', fakeStorage())
    expect(readHideBalance()).toBe(false)
  })

  it('membaca nilai tersimpan', () => {
    vi.stubGlobal('localStorage', fakeStorage(new Map([[HIDE_BALANCE_KEY, '1']])))
    expect(readHideBalance()).toBe(true)
  })

  it('menulis lalu membaca kembali dengan kunci nabung.hideBalance', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', fakeStorage(store))
    writeHideBalance(true)
    expect(store.get('nabung.hideBalance')).toBe('1')
    expect(readHideBalance()).toBe(true)
    writeHideBalance(false)
    expect(store.get('nabung.hideBalance')).toBe('0')
    expect(readHideBalance()).toBe(false)
  })

  it('gagal-aman bila localStorage melempar saat dibaca', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
    })
    expect(readHideBalance()).toBe(false)
  })

  it('gagal-aman bila localStorage melempar saat ditulis', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => { throw new Error('quota') },
    })
    expect(() => writeHideBalance(true)).not.toThrow()
  })
})

describe('useHideBalance', () => {
  it('toggle mengubah state dan menyimpan preferensi', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', fakeStorage(store))

    const { result } = renderHook(() => useHideBalance())
    expect(result.current.hidden).toBe(false)

    act(() => result.current.toggle())
    expect(result.current.hidden).toBe(true)
    expect(store.get('nabung.hideBalance')).toBe('1')

    act(() => result.current.toggle())
    expect(result.current.hidden).toBe(false)
    expect(store.get('nabung.hideBalance')).toBe('0')
  })

  it('membaca preferensi tersimpan saat mount', () => {
    vi.stubGlobal('localStorage', fakeStorage(new Map([[HIDE_BALANCE_KEY, '1']])))
    const { result } = renderHook(() => useHideBalance())
    expect(result.current.hidden).toBe(true)
  })
})
