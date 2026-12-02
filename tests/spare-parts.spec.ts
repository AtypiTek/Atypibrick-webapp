import { test, expect, type Page } from '@playwright/test'

async function setup(page: Page, conflict = false) {
  const set = { id: 's1', name: 'Falcon', brand: 'LEGO', setNumber: '75192', theme: 'Star Wars', imageUrl: '/favicon.svg', numParts: 100, purchasePrice: '50', totalInvested: '50', condition: 'Neuf', missingPartsCount: 0, notes: '', isGift: false }
  const candidate = { elementId: '300126', designId: '3001', name: 'Brique noire', imageUrl: '/favicon.svg', inStock: false, price: null, currency: 'EUR', deliveryChannel: null }
  let stock = 0
  let version = 1
  let part: Record<string, unknown> | null = null
  const history: Record<string, unknown>[] = []
  const requests: { path: string; body: Record<string, unknown> }[] = []
  await page.route('**/api/atypibrick/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace('/api/atypibrick/v1', '')
    const method = route.request().method()
    const body = method === 'GET' ? {} : route.request().postDataJSON() || {}
    if (method !== 'GET') requests.push({ path, body })
    if (path === '/auth/me') return route.fulfill({ json: { email: 'stock@example.org' } })
    if (path === '/collection/summary') return route.fulfill({ json: { itemCount: 1, setCount: 1, totalParts: 100, totalInvested: '50', brands: [], themes: [], conditions: [], purchaseYears: [] } })
    if (path === '/collection') return route.fulfill({ json: { items: [set], hasMore: false, nextCursor: null } })
    if (path === '/spare-parts/sets/s1/inventory') return route.fulfill({ json: [
      { ...candidate, color: 'Black', isSpare: true },
      { ...candidate, elementId: '300121', name: 'Brique rouge', color: 'Red', isSpare: false },
    ] })
    if (path === '/parts/lookup') return route.fulfill({ json: [candidate] })
    if (path === '/spare-parts' && method === 'POST') { stock += Number(body.quantity); return route.fulfill({ status: 201, json: { ok: true } }) }
    if (path === '/spare-parts/lot' && method === 'PUT') { stock = Number(body.quantity); version++; return route.fulfill({ status: 204 }) }
    if (path === '/spare-parts/grouped') {
      const lot = { ...candidate, id: 'lot', quantity: stock, version, sourceSetId: 's1', sourceSetNumber: '75192', sourceSetName: 'Falcon' }
      return route.fulfill({ json: { items: stock ? [{ ...lot, lots: [lot] }] : [], hasMore: false, nextOffset: null, totalQuantity: stock } })
    }
    if (path === '/parts/sets/s1' && method === 'POST') {
      part = { ...candidate, id: 'p1', legoSetId: 's1', quantity: Number(body.quantity), status: 'missing', stockQuantity: stock, availabilityCheckedAt: '2026-11-20T10:00:00Z', replacementPrice: null, replacedAt: null }
      return route.fulfill({ status: 201, json: part })
    }
    if (path === '/parts/sets/s1') return route.fulfill({ json: [...(part ? [{ ...part, stockQuantity: stock }] : []), ...history] })
    if (path === '/parts/p1/use-stock') {
      if (conflict) return route.fulfill({ status: 409, json: { detail: 'Stock insuffisant. Actualisez les disponibilités.' } })
      const used = Number(body.quantity)
      stock -= used; version++
      history.push({ ...part, id: 'h' + history.length, status: 'replaced', quantity: used, replacementSource: 'stock', replacementPrice: '0', replacedAt: '2026-11-20T10:00:00Z' })
      if (part && Number(part.quantity) === used) part = null
      else if (part) part.quantity = Number(part.quantity) - used
      return route.fulfill({ status: 204 })
    }
    if (path === '/parts') return route.fulfill({ json: part ? [{ setId: 's1', setName: 'Falcon', setNumber: '75192', totalQuantity: part.quantity, parts: [{ ...part, stockQuantity: stock }] }] : [] })
    return route.fulfill({ status: 404, json: {} })
  })
  return { requests }
}

async function seedStock(page: Page) {
  await page.goto('/sets')
  await page.locator('.set-card').getByRole('link', { name: 'Pièces supplémentaires' }).click()
  await expect(page).toHaveURL(/pieces-supplementaires\?setId=s1/)
  await page.getByLabel('Référence LEGO de la pièce', { exact: true }).fill('300126')
  await page.getByLabel('Quantité', { exact: true }).fill('2')
  await page.getByRole('button', { name: 'Ajouter au stock', exact: true }).click()
  await expect(page.locator('.stock-card')).toHaveCount(1)
  await expect(page.locator('.stock-heading')).toContainText('2 pièces')
}

async function addShortage(page: Page) {
  await page.goto('/sets')
  await page.locator('.set-card').getByRole('button', { name: 'Gérer les pièces manquantes' }).click()
  await page.getByLabel('Référence LEGO de la pièce', { exact: true }).fill('300126')
  await page.getByLabel('Quantité', { exact: true }).fill('3')
  await page.getByRole('button', { name: 'Ajouter 3 pièces manquantes' }).click()
  await expect(page.locator('.stock-suggestion')).toContainText('2 disponibles dans votre stock')
}

test('stock is linked to a set, editable and usable on mobile without overflow', async ({ page }) => {
  const { requests } = await setup(page)
  await seedStock(page)
  expect(requests.find((request) => request.path === '/spare-parts')?.body).toEqual({ elementId: '300126', quantity: 2, sourceSetId: 's1' })
  await expect(page.locator('.stock-card')).toContainText('Issu de #75192')
  await page.getByLabel('Quantité en stock pour 300126').fill('1')
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await expect(page.locator('.stock-heading')).toContainText('1 pièce')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByLabel('Quantité en stock pour 300126').fill('0')
  await page.getByRole('button', { name: 'Retirer du stock', exact: true }).click()
  await expect(page.locator('.stock-card')).toHaveCount(0)
})

test('adding a shortage offers existing stock, consumes it partially and records zero-cost history', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await setup(page); await seedStock(page); await addShortage(page)
  await page.getByRole('button', { name: 'Récupérer du stock', exact: true }).click()
  await expect(page.getByText('Récupérée du stock le', { exact: false })).toBeVisible()
  await expect(page.locator('.missing-parts-list h3')).toContainText('1 manquante')
  await expect(page.locator('.stock-suggestion')).toHaveCount(0)
  await page.goto('/pieces-supplementaires')
  await expect(page.locator('.stock-card')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('Pick a Brick can recover stock and reports a concurrent stock conflict clearly', async ({ page }) => {
  await setup(page, true); await seedStock(page); await addShortage(page)
  await page.goto('/pick-a-brick')
  await expect(page.locator('.stock-suggestion')).toBeVisible()
  await page.getByRole('button', { name: 'Récupérer du stock', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Stock insuffisant')
  await expect(page.locator('.pick-part-card')).toContainText('× 3')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})


test('choose a spare by picture and color without typing its reference', async ({ page }) => {
  const { requests } = await setup(page)
  await page.goto('/pieces-supplementaires?setId=s1&setNumber=75192')
  await page.getByRole('button', { name: 'Choisir parmi les pièces du set' }).click()
  const grid = page.locator('.set-inventory-grid')
  await expect(grid.getByRole('button').first()).toContainText('En rab')
  await page.getByLabel('Couleur', { exact: true }).selectOption('Red')
  await expect(grid.getByRole('button')).toHaveCount(1)
  await grid.getByRole('button', { name: /Brique rouge/ }).click()
  await page.getByLabel('Quantité sélectionnée').fill('3')
  await page.getByRole('button', { name: 'Ajouter la pièce sélectionnée' }).click()
  await expect(page.locator('.stock-heading')).toContainText('3 pièces')
  expect(requests.find((request) => request.path === '/spare-parts')?.body).toEqual({
    elementId: '300121', quantity: 3, sourceSetId: 's1', fromInventory: true,
  })
})

test('a set number entered as a piece reference explains the difference and opens its inventory', async ({ page }) => {
  const { requests } = await setup(page)
  await page.route('**/parts/lookup?reference=10252', (route) => route.fulfill({ json: [] }))
  await page.goto('/pieces-supplementaires?setId=s1&setNumber=10252')
  await page.getByLabel('Référence LEGO de la pièce', { exact: true }).fill('10252')
  await expect(page.getByRole('status').filter({ hasText: '10252 est le numéro du set' })).toBeVisible()
  await expect(page.locator('.set-inventory-grid')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.locator('.set-inventory-grid').getByRole('button', { name: /Brique noire/ }).click()
  await page.getByRole('button', { name: 'Ajouter la pièce sélectionnée' }).click()
  expect(requests.find((request) => request.path === '/spare-parts')?.body).toEqual({
    elementId: '300126', quantity: 1, sourceSetId: 's1', fromInventory: true,
  })
  await page.getByLabel('Référence LEGO de la pièce', { exact: true }).fill('300126')
  await expect(page.getByText('10252 est le numéro du set', { exact: false })).toHaveCount(0)
})
