import { useMemo, useState } from 'react'
import BrDialog from './BrDialog'

// Rinomina di più cartelle insieme (dalla barra di selezione):
//  - prefisso facoltativo → "<prefisso> - <nome>" (saltato se il nome lo ha già)
//  - "Sistema maiuscole" → i nomi TUTTI MAIUSCOLI diventano "Tutti Maiuscoli"
//    (iniziali maiuscole, resto minuscolo). I nomi che hanno già delle minuscole
//    non vengono toccati, così sigle e nomi già corretti restano come sono.

const SEP = ' - '

export function fixCaps(name) {
  if (!/\p{Lu}/u.test(name) || /\p{Ll}/u.test(name)) return name // non è tutto maiuscolo
  return name
    .toLocaleLowerCase('it')
    .replace(/(^|[\s\-_(\[.,'’])(\p{L})/gu, (_, before, letter) => before + letter.toLocaleUpperCase('it'))
}

export default function BulkFolderRenameModal({ folders, onRename, onClose }) {
  const [prefix, setPrefix] = useState('')
  const [caps, setCaps] = useState(true)

  const plan = useMemo(() => folders.map(f => {
    let name = f.name
    if (caps) {
      // se c'è già un prefisso "X - nome", sistema solo la parte dopo
      const k = name.lastIndexOf(SEP)
      name = k > 0 ? name.slice(0, k + SEP.length) + fixCaps(name.slice(k + SEP.length)) : fixCaps(name)
    }
    const p = prefix.trim()
    if (p && !name.startsWith(p + SEP)) name = p + SEP + name
    return { folder: f, to: name }
  }), [folders, prefix, caps])

  const changes = plan.filter(x => x.to !== x.folder.name)

  return (
    <BrDialog
      title={`Rinomina ${folders.length} cartelle`}
      icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>}
      confirmLabel={changes.length ? `Rinomina ${changes.length}` : 'Nessuna modifica'}
      onConfirm={async () => {
        if (!changes.length) { onClose(); return }
        await onRename(changes)
      }}
      onCancel={onClose}
    >
      <div className="bfr">
        <label className="bfr-label">Prefisso</label>
        <div className="bfr-prefix">
          <input
            className="brd-input"
            value={prefix}
            onChange={e => setPrefix(e.target.value)}
            placeholder="Facoltativo — es. Cliente Rossi"
            autoFocus
            autoComplete="off"
            spellCheck={false}
          />
          <span className="bfr-sep">– nome</span>
        </div>
        <label className="bfr-check">
          <input type="checkbox" checked={caps} onChange={e => setCaps(e.target.checked)} />
          <span>Sistema maiuscole <em>(NOMI TUTTI MAIUSCOLI → Iniziali Maiuscole)</em></span>
        </label>
        <div className="bfr-list">
          {plan.map(({ folder, to }) => (
            <div key={folder.id} className={`bfr-row${to === folder.name ? ' same' : ''}`}>
              <span className="bfr-from">{folder.name}</span>
              <span className="bfr-arrow">→</span>
              <span className="bfr-to">{to}</span>
            </div>
          ))}
        </div>
      </div>
    </BrDialog>
  )
}
