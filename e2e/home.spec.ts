import { test, expect } from '@playwright/test'

test.describe('Homepage', () => {
  test('loads with status 200', async ({ page }) => {
    const response = await page.goto('/fr/')
    expect(response).not.toBeNull()
    expect(response!.status()).toBe(200)
  })

  test('has a visible main heading', async ({ page }) => {
    await page.goto('/fr/', { waitUntil: 'networkidle' })
    const heading = page.locator('h1').first()
    await expect(heading).toBeVisible()
    await expect(heading).toContainText('artisan')
  })

  test('header navigation is present', async ({ page }) => {
    await page.goto('/fr/', { waitUntil: 'networkidle' })
    // Wait for React hydration
    await page.waitForSelector('header', { timeout: 15_000 })
    const header = page.locator('header')
    await expect(header).toBeVisible()

    // VITFIX logo / brand name should be in the header
    await expect(header.getByText('VITFIX', { exact: true }).first()).toBeVisible({ timeout: 10_000 })

    // Desktop nav with role="navigation" exists
    const nav = header.locator('nav')
    await expect(nav.first()).toBeAttached()
  })

  test('cookie consent banner appears', async ({ page }) => {
    // Clear localStorage to ensure cookie consent has not been dismissed
    await page.goto('/fr/', { waitUntil: 'networkidle' })
    await page.evaluate(() => localStorage.removeItem('vitfix_cookie_consent'))
    await page.reload()

    // The banner appears after a 1500ms delay
    const banner = page.locator('[role="dialog"][aria-label="Consentement cookies"]')
    await expect(banner).toBeVisible({ timeout: 5000 })

    // Has accept and refuse buttons
    const acceptButton = banner.getByRole('button', { name: /accepter/i })
    const refuseButton = banner.getByRole('button', { name: /refuser/i })
    await expect(acceptButton).toBeVisible()
    await expect(refuseButton).toBeVisible()
  })

  test('services section lists artisan categories', async ({ page }) => {
    await page.goto('/fr/', { waitUntil: 'networkidle' })
    // Wait for content to hydrate
    await page.waitForSelector('h1', { timeout: 15_000 })

    // The homepage displays service cards as headings (avoid matching hidden <option> in <select>)
    await expect(page.getByRole('heading', { name: 'Plomberie' }).first()).toBeVisible({ timeout: 10_000 })
    await expect(page.getByRole('heading', { name: 'Serrurerie' }).first()).toBeVisible({ timeout: 10_000 })
  })

  test('cards are not clipped on a phone screen', async ({ page }) => {
    for (const path of ['/fr/', '/pt/']) {
      await page.goto(path)
      await page.evaluate(() => document.fonts.ready)
      // On a phone, the scrollbar takes no room; no transition, so that no card is measured halfway through a resize
      await page.addStyleTag({ content: 'html { scrollbar-width: none } * { transition: none !important }' })
      // The last services only show after a click
      await page.locator('[class*="servicesToggle"] button').click()
      await expect(page.locator('[class*="extraServices"]')).toBeVisible()
      for (const width of [320, 344, 352, 360, 390, 430]) {
        await page.setViewportSize({ width, height: 800 })
        // A card wider than its grid, or a price wider than its card: the page clips both, without any scroll
        const overflow = await page.locator('[class*="pricingGrid"]').evaluate((grid) => [...grid.children].map((card) =>
          Math.max(card.getBoundingClientRect().width - grid.getBoundingClientRect().width, card.scrollWidth - card.clientWidth)))
        expect(overflow, `${path} at ${width}px`).toHaveLength(3)
        expect(Math.max(...overflow), `${path} at ${width}px`).toBeLessThanOrEqual(0)
        // Same for the other cards, against the edge of the screen
        for (const cards of ['[class*="serviceCard"]', '[data-reveal-id="pro-left"]', '[class*="artisanCard"]']) {
          const clipped = await page.locator(cards).evaluateAll((els) => Math.max(...els.map((el) =>
            Math.max(el.getBoundingClientRect().right - document.documentElement.clientWidth, el.scrollWidth - el.clientWidth))))
          expect.soft(clipped, `${path} at ${width}px, ${cards}`).toBe(0)
        }
      }
    }
  })
})
