import { useState } from 'react'

export const HIDE_BALANCE_KEY = 'nabung.hideBalance'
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

  const toggle = () => {
    const next = !hidden
    setHidden(next)
    writeHideBalance(next)
  }

  return { hidden, toggle }
}
