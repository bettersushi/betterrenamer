import { useEffect, useState } from 'react'

// Palette dei colori cartella di Google Drive.
// La fonte vera è l'API (about.folderColorPalette): sono esattamente i colori che Drive
// accetta e mostra. Si scarica una volta per sessione e si ricorda in localStorage;
// FOLDER_COLORS resta solo come ripiego finché la risposta non arriva.
const STORE_KEY = 'br_drive_folder_palette'

export const FOLDER_COLORS = [
  '#ac725e', '#d06b64', '#f83a22', '#ff7537', '#ffad46',
  '#16a765', '#7bd148', '#42d692', '#4986e7', '#9a9cff',
  '#b99aff', '#cd74e6',
]

let palette = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')
    return Array.isArray(v) && v.length ? v : FOLDER_COLORS
  } catch { return FOLDER_COLORS }
})()
const listeners = new Set()
let loading = null

/** Chiede a Drive la palette ufficiale (una volta per sessione). */
export function loadFolderColorPalette(accessToken) {
  if (!accessToken || loading) return loading
  loading = fetch('https://www.googleapis.com/drive/v3/about?fields=folderColorPalette', {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
    .then(r => (r.ok ? r.json() : null))
    .then(data => {
      const p = data?.folderColorPalette
      if (Array.isArray(p) && p.length) {
        palette = p.map(c => c.toLowerCase())
        try { localStorage.setItem(STORE_KEY, JSON.stringify(palette)) } catch { /* pieno: pazienza */ }
        listeners.forEach(fn => fn(palette))
      } else loading = null // riprova la prossima volta
    })
    .catch(() => { loading = null })
  return loading
}

/** Palette corrente, aggiornata quando arriva quella di Drive. */
export function useFolderColors() {
  const [p, setP] = useState(palette)
  useEffect(() => {
    listeners.add(setP)
    setP(palette)
    return () => listeners.delete(setP)
  }, [])
  return p
}
