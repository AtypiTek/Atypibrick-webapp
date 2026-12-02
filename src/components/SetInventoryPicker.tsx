import { useEffect, useRef, useState } from 'react'
import { Box } from 'lucide-react'
import { sparePartsApi } from '../api'
import type { SetInventoryPart } from '../types'
import { useNotifications } from './NotificationsProvider'

export function SetInventoryPicker({ setId, open, onOpenChange }: { setId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { notify } = useNotifications()
  const [parts, setParts] = useState<SetInventoryPart[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [retry, setRetry] = useState(0)
  const [color, setColor] = useState('')
  const [visible, setVisible] = useState(48)
  const [selected, setSelected] = useState<SetInventoryPart | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)

  useEffect(() => {
    if (!open || parts) return
    let active = true
    setLoadError('')
    sparePartsApi.inventory(setId).then((result) => {
      if (active) setParts(result)
    }).catch((error: Error) => {
      if (active) setLoadError(error.message)
    })
    return () => { active = false }
  }, [open, parts, retry, setId])

  async function addSelected() {
    if (!selected || pending.current) return
    pending.current = true
    setSaving(true)
    setSaveError('')
    try {
      await sparePartsApi.add(selected.elementId, quantity, setId, true)
      notify('Pièces supplémentaires ajoutées au stock.')
      setSelected(null)
      setQuantity(1)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Ajout impossible.')
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  const colors = [...new Set(parts?.map((part) => part.color))].sort()
  const matching = parts?.filter((part) => !color || part.color === color) ?? []

  return <section className="set-inventory-picker">
    <button type="button" className="button ghost" aria-expanded={open} onClick={() => onOpenChange(!open)}>
      {open ? 'Masquer les pièces du set' : 'Choisir parmi les pièces du set'}
    </button>
    {open && <>
      {!parts && !loadError && <p role="status">Chargement des pièces du set…</p>}
      {loadError && <div role="alert"><p>{loadError}</p><button className="button ghost" onClick={() => setRetry(retry + 1)}>Réessayer</button></div>}
      {parts?.length === 0 && <p>Aucune pièce avec une référence LEGO disponible pour ce set.</p>}
      {!!parts?.length && <>
        <label>Couleur <select aria-label="Couleur" value={color} onChange={(event) => {
          setColor(event.target.value)
          setVisible(48)
          setSelected(null)
        }}>
          <option value="">Toutes les couleurs</option>
          {colors.map((name) => <option key={name}>{name}</option>)}
        </select></label>
        {selected && <form className="part-lookup" onSubmit={(event) => { event.preventDefault(); void addSelected() }}>
          <div><strong>{selected.name} · {selected.color}</strong><p>Élément {selected.elementId}</p><button className="button primary" disabled={saving}>Ajouter la pièce sélectionnée</button></div>
          <label>Quantité sélectionnée<input type="number" min="1" max="999" required value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></label>
        </form>}
        {saveError && <p className="form-error" role="alert">{saveError}</p>}
        <div className="set-inventory-grid">
          {matching.slice(0, visible).map((part) => <button key={part.elementId} type="button" aria-pressed={selected?.elementId === part.elementId} disabled={saving} onClick={() => {
            setSelected(part)
            setQuantity(1)
            setSaveError('')
          }}>
            <span className="pick-part-image">{part.imageUrl ? <img src={part.imageUrl} alt="" loading="lazy" /> : <Box />}</span>
            <strong>{part.name}</strong><small>{part.color}{part.isSpare ? ' · En rab' : ''}</small>
          </button>)}
        </div>
        {matching.length > visible && <button className="button ghost" onClick={() => setVisible(visible + 48)}>Afficher plus de pièces</button>}
      </>}
    </>}
  </section>
}
