import { useRef, useState } from 'react'
import { sparePartsApi } from '../api'
import type { MissingPart } from '../types'

export function StockSuggestion({ part, onUsed, disabled = false }: { part: MissingPart; onUsed: () => Promise<void>; disabled?: boolean }) {
  const maximum = Math.min(part.stockQuantity || 0, part.quantity)
  const [quantity, setQuantity] = useState(maximum)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const selectedQuantity = Math.max(1, Math.min(quantity || maximum, maximum))
  if (!maximum || part.status !== 'missing') return null
  const use = async () => {
    if (pending.current) return
    pending.current = true; setBusy(true); setError('')
    try { await sparePartsApi.use(part.id, selectedQuantity); await onUsed() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Récupération impossible.'); await onUsed().catch(() => {}) }
    finally { pending.current = false; setBusy(false) }
  }
  return <div className="stock-suggestion"><strong>{part.stockQuantity} disponible{(part.stockQuantity || 0) > 1 ? 's' : ''} dans votre stock</strong><label>Quantité à récupérer<input aria-label={`Quantité à récupérer pour ${part.elementId}`} type="number" min="1" max={maximum} value={selectedQuantity} onChange={(event) => setQuantity(Math.max(1, Math.min(maximum, Number(event.target.value) || 1)))} disabled={busy || disabled} /></label><button className="button primary" disabled={busy || disabled} onClick={() => void use()}>{busy ? 'Récupération…' : 'Récupérer du stock'}</button>{error && <p className="form-error" role="alert">{error}</p>}</div>
}
