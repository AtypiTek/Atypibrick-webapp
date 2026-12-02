import { SetInventoryPicker } from './SetInventoryPicker'
import { useEffect, useRef, useState } from 'react'
import { Box, Check, PackagePlus, Search, Trash2 } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { missingPartsApi, sparePartsApi, STOCK_CHANGED } from '../api'
import type { PickABrickPart, SparePart, SparePartGroup, SparePartPage } from '../types'
import { useNotifications } from './NotificationsProvider'

function StockLotEdit({ item }: { item: SparePart }) {
  const { notify } = useNotifications()
  const [quantity, setQuantity] = useState(item.quantity)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  useEffect(() => setQuantity(item.quantity), [item.quantity, item.version])
  const save = async () => {
    if (pending.current) return
    pending.current = true; setBusy(true)
    try { await sparePartsApi.update(item.id, quantity, item.version) }
    catch (reason) { notify(reason instanceof Error ? reason.message : 'Modification impossible.', { error: true }); window.dispatchEvent(new Event(STOCK_CHANGED)) }
    finally { pending.current = false; setBusy(false) }
  }
  const action = quantity === 0 ? 'Retirer du stock' : 'Enregistrer'

  return (
      <form className="stock-card-edit" onSubmit={(event) => { event.preventDefault(); void save() }}>
        <label htmlFor={`stock-quantity-${item.id}`}>Quantité</label>
        <input id={`stock-quantity-${item.id}`} aria-label={`Quantité en stock pour ${item.elementId}`}
          type="number" required min="0" max="999" value={Number.isNaN(quantity) ? '' : quantity}
          onChange={(event) => setQuantity(event.target.valueAsNumber)} />
        <button type="submit" className="stock-save" aria-label={busy ? 'Enregistrement…' : action}
          title={action} disabled={busy || quantity === item.quantity}>
          {quantity === 0 ? <Trash2 size={15} /> : <Check size={16} />}
        </button>
      </form>
  )
}

function stockSource(item: SparePart) {
  return item.sourceSetNumber
    ? `Issu de #${item.sourceSetNumber} · ${item.sourceSetName}`
    : 'Stock personnel'
}

function StockCard({ item }: { item: SparePartGroup }) {
  const sources = [...new Set(item.lots.map(stockSource))]
  return <article className="stock-card">
    <div className="stock-visual">
      {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : <Box />}
      <span className="stock-quantity" aria-label={`${item.quantity} en stock`}>×{item.quantity}</span>
    </div>
    <div className="stock-card-body">
      <small>Élément {item.elementId} · Design {item.designId}</small>
      <h3 title={item.name}>{item.name}</h3>
      {item.lots.length === 1 ? <>
        <p title={sources[0]}>{sources[0]}</p>
        <StockLotEdit item={item.lots[0]} />
      </> : <details className="stock-lots">
        <summary>{sources.length > 1 ? `${sources.length} origines` : sources[0]} · {item.lots.length} lots</summary>
        {item.lots.map((lot) => <div key={lot.id} className="stock-lot">
          <small>{stockSource(lot)}</small>
          <StockLotEdit item={lot} />
        </div>)}
      </details>}
    </div>
  </article>
}

export default function SparePartsPage() {
  const [params, setParams] = useSearchParams()
  const sourceId = params.get('setId') || ''
  const sourceNumber = params.get('setNumber') || ''
  const [inventoryOpen, setInventoryOpen] = useState(false)
  const [setReferenceHint, setSetReferenceHint] = useState(false)
  const [page, setPage] = useState<SparePartPage | null>(null)
  const [query, setQuery] = useState('')
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const [reference, setReference] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [candidates, setCandidates] = useState<PickABrickPart[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [looking, setLooking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [moreBusy, setMoreBusy] = useState(false)
  const [addError, setAddError] = useState('')
  const pending = useRef(false)
  const generation = useRef(0)
  const { notify } = useNotifications()
  useEffect(() => { const reload = () => setRevision((value) => value + 1); window.addEventListener(STOCK_CHANGED, reload); return () => window.removeEventListener(STOCK_CHANGED, reload) }, [])
  useEffect(() => {
    const current = ++generation.current
    setError(''); setPage(null); setMoreBusy(false)
    const timer = setTimeout(() => void sparePartsApi.list(query.trim()).then((result) => { if (generation.current === current) setPage(result) }).catch((reason) => { if (generation.current === current) setError(reason instanceof Error ? reason.message : 'Chargement impossible.') }), 250)
    return () => { clearTimeout(timer); generation.current++ }
  }, [query, revision])
  useEffect(() => {
    let active = true
    setCandidates([]); setSelectedId(''); setAddError(''); setSetReferenceHint(false)
    if (!reference.trim()) { setLooking(false); return }
    setLooking(true)
    const timer = setTimeout(() => void missingPartsApi.lookup(reference.trim()).then((result) => {
      if (!active) return
      setCandidates(result); setSelectedId(result.find((part) => part.elementId === reference.trim())?.elementId || (result.length === 1 ? result[0].elementId : ''))
      if (!result.length) {
        const normalize = (value: string) => value.trim().replace(/-1$/, '').toUpperCase()
        if (sourceId && sourceNumber && normalize(reference) === normalize(sourceNumber)) {
          setSetReferenceHint(true); setInventoryOpen(true)
        } else setAddError('Aucune pièce trouvée pour cette référence. Utilisez le numéro d’élément ou de design de la pièce, et non le numéro du set.')
      }
    }).catch((reason) => { if (active) setAddError(reason instanceof Error ? reason.message : 'Recherche impossible.') }).finally(() => { if (active) setLooking(false) }), 500)
    return () => { active = false; clearTimeout(timer) }
  }, [reference, sourceId, sourceNumber])
  const add = async () => {
    if (!selectedId || pending.current) return
    pending.current = true; setSaving(true); setAddError('')
    try { await sparePartsApi.add(selectedId, quantity, sourceId); setReference(''); setQuantity(1); notify('Pièces supplémentaires ajoutées au stock.') }
    catch (reason) { setAddError(reason instanceof Error ? reason.message : 'Ajout impossible.') }
    finally { pending.current = false; setSaving(false) }
  }
  const more = async () => {
    if (moreBusy || page?.nextOffset == null) return
    const current = generation.current
    setMoreBusy(true); setError('')
    try { const result = await sparePartsApi.list(query.trim(), page.nextOffset); if (generation.current === current) setPage((previous) => ({ ...result, items: [...(previous?.items || []), ...result.items] })) }
    catch (reason) { if (generation.current === current) setError(reason instanceof Error ? reason.message : 'Chargement impossible.') }
    finally { if (generation.current === current) setMoreBusy(false) }
  }
  return <section className="spare-parts-page"><div className="pick-page-heading"><span className="eyebrow">MON STOCK LEGO</span><h1>Pièces <em>supplémentaires.</em></h1><p>Gardez les pièces restantes après un montage et utilisez-les pour compléter vos sets.</p></div>
    <section className="stock-add"><h2><PackagePlus size={20} /> Ajouter au stock</h2>{sourceId && <p>Pièces restantes du set #{params.get('setNumber') || ''}. <button type="button" className="filter-toggle" onClick={() => setParams({})}>Enregistrer sans set d’origine</button></p>}
      <div className="part-lookup"><label>Référence LEGO de la pièce<input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Ex. 300126" maxLength={40} /></label><label>Quantité<input type="number" min="1" max="999" value={quantity} onChange={(event) => setQuantity(Math.max(1, Math.min(999, Number(event.target.value) || 1)))} /></label></div>
      {looking && <p role="status">Recherche de la pièce…</p>}{candidates.length > 0 && <div className="part-candidates">{candidates.map((part) => <button key={part.elementId} className={selectedId === part.elementId ? 'selected' : ''} onClick={() => setSelectedId(part.elementId)}><span>{part.imageUrl ? <img src={part.imageUrl} alt="" /> : <Box />}</span><div><small>ÉLÉMENT {part.elementId} · DESIGN {part.designId}</small><strong>{part.name}</strong></div></button>)}</div>}
      {selectedId && !looking && <button className="button primary" disabled={saving} onClick={() => void add()}>{saving ? 'Enregistrement…' : 'Ajouter au stock'}</button>}{addError && <p className="form-error" role="alert">{addError}</p>}
      {setReferenceHint && <p role="status">{sourceNumber} est le numéro du set d’origine. Choisissez ci-dessous les pièces restantes de ce set pour les ajouter au stock.</p>}
      {sourceId && <SetInventoryPicker key={sourceId} setId={sourceId} open={inventoryOpen} onOpenChange={setInventoryOpen} />}
    </section><div className="stock-heading"><h2>Mes réserves {page && <small>· {page.totalQuantity} pièce{page.totalQuantity > 1 ? 's' : ''}</small>}</h2><label className="stock-search"><Search size={17} aria-hidden="true" /><input aria-label="Rechercher dans le stock" placeholder="Rechercher dans le stock…" type="search" value={query} onChange={(event) => setQuery(event.target.value)} maxLength={120} /></label></div>
    {error && <div className="form-error" role="alert">{error}<button className="button ghost" onClick={() => setRevision((value) => value + 1)}>Réessayer</button></div>}{!page && !error && <p role="status">Chargement du stock…</p>}{page?.items.length === 0 && <p className="parts-empty">{query ? 'Aucune pièce ne correspond à votre recherche.' : 'Votre stock est vide. Ajoutez les pièces restantes de vos montages.'}</p>}
    <div className="stock-grid">{page?.items.map((item) => <StockCard key={item.elementId} item={item} />)}</div>{page?.hasMore && <button className="button ghost" disabled={moreBusy} onClick={() => void more()}>Charger plus de pièces</button>}
  </section>
}
