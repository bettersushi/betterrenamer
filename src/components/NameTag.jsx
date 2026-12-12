// Nome con l'eventuale parte finale tra parentesi — "(…)" o "[…]" — in monospace,
// più piccola e più tenue: es. "Esterni [RAW]", "Giorno 1 (bis)".
const TAIL = /^(.*?\S)\s*([([][^()[\]]*[)\]])\s*$/

export default function NameTag({ text }) {
  const m = TAIL.exec(text || '')
  if (!m) return text
  return <>{m[1]} <span className="name-tag">{m[2]}</span></>
}
