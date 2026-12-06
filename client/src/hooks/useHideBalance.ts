import { useState, useEffect } from 'react'

export const HIDE_BALANCE_KEY = 'nabung.hideBalance'
/** Event window agar semua instance hook (Dashboard, Reports) ikut berubah bersamaan. */
const HIDE_BALANCE_EVENT = 'nabung:hide-balance'
const MASK = '••••••'

/** Ganti nominal yang terformat dengan placeholder bila tersamar. */
export function maskAmount(formatted: string, hidden: boolean): string {
  return hidden ? MASK : formatted
}

/** Baca preferensi per perangkat. Default: tampil. Gagal-aman bila localStorage tidak bisa dibaca. */
export function readHideBalance(): boolean {
  try {
    return localStorage.getItem(HIDE_BALANCE_KEY) === '1'
  } catch {
    return false
  }
}

/** Simpan preferensi per perangkat. Diam bila localStorage tidak tersedia. */
export function writeHideBalance(hidden: boolean): void {
  try {
    localStorage.setItem(HIDE_BALANCE_KEY, hidden ? '1' : '0')
  } catch {
    /* penyimpanan tidak tersedia */
  }
}

export function useHideBalance(): { hidden: boolean; toggle: () => void } {
  const [hidden, setHidden] = useState<boolean>(readHideBalance)

  // Sinkron antar-instance: toggle di satu tempat langsung memperbarui semua yang tampil.
  useEffect(() => {
    const onChange = (e: Event) => setHidden((e as CustomEvent<boolean>).detail)
    window.addEventListener(HIDE_BALANCE_EVENT, onChange)
    return () => window.removeEventListener(HIDE_BALANCE_EVENT, onChange)
  }, [])

  const toggle = () => {
    const next = !hidden
    writeHideBalance(next)
    window.dispatchEvent(new CustomEvent<boolean>(HIDE_BALANCE_EVENT, { detail: next }))
  }

  return { hidden, toggle }
}
