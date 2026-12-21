import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from './fixtures'
import { login, deleteLibraryTrack, uploadTrack, openUploadDialog, navigate, audioFixture, dropAudioPaths, addExistingTrack, tagLibraryTrack } from './helpers'

test('GM selects a required track type and receives a bottom upload toast on mobile', async ({ page, recordFlow }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await login(page)
  await navigate(page, 'Library')
  let uploads = 0
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/files') uploads += 1
  })
  recordFlow.start()
  await uploadTrack(page, 'Mobile Forest')
  const toast = page.getByRole('status').filter({ hasText: 'Track added' })
  await expect.poll(async () => {
    const bounds = await toast.boundingBox()
    const viewport = page.viewportSize()
    if (!bounds || !viewport) return false
    return bounds.y > viewport.height * 0.75
      && bounds.y + bounds.height <= viewport.height
      && bounds.x >= 0
      && bounds.x + bounds.width <= viewport.width
      && bounds.height <= 80
      && bounds.width <= 400
  }).toBe(true)
  recordFlow.stop()
  expect(uploads).toBe(1)
  await expect(page.getByRole('status').filter({ hasText: 'Track added' })).toBeHidden()
  await openUploadDialog(page)
  await expect(page.getByRole('combobox', { name: 'Track Type', exact: true })).toHaveValue('')
  await expect(page.getByText('Select a track type before uploading.', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Upload', exact: true })).toBeDisabled()
  const dialog = page.getByRole('dialog')
  const fileInput = dialog.getByLabel('Select a file', { exact: true })
  const audio = audioFixture(440, 2)
  await fileInput.setInputFiles({ name: 'First.mp3', mimeType: 'audio/mpeg', buffer: audio })
  const summary = dialog.getByText('First.mp3', { exact: true })
  await expect(summary).toHaveCSS('user-select', 'none')
  const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true })
  await cancel.click({ trial: true })
  const bounds = await summary.boundingBox()
  if (!bounds) throw new Error('Selected filename is not visible')
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 5000 }),
    page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2),
  ])
  await chooser.setFiles({ name: 'Replacement.mp3', mimeType: 'audio/mpeg', buffer: audio })
  await expect(dialog.getByLabel('Track Name', { exact: true })).toHaveValue('Replacement')
  await dialog.getByRole('button', { name: /clear/i }).click()
  await expect(dialog.getByText('Replacement.mp3', { exact: true })).toBeHidden()
  await expect(dialog.getByLabel('Track Name', { exact: true })).toHaveValue('')
  await cancel.click()
  await deleteLibraryTrack(page, 'Mobile Forest', 0)
})

test('GM uploads, renames, persists, and deletes an audio track', async ({ page }) => {
  await login(page)
  await navigate(page, 'Library')
  await uploadTrack(page, 'Forest')
  const row = page.getByRole('row').filter({ hasText: 'Forest' })
  await expect(row).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Name', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Type', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Added', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Playback', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Track library', exact: true })).toHaveCount(0)
  await expect(page.getByText('Tracks can be shared by multiple tables.', { exact: false })).toHaveCount(0)
  await expect(page.getByText('Click a row to preview a track locally.', { exact: false })).toHaveCount(0)
  await expect(row.getByText('Music', { exact: true })).toBeVisible()
  await expect(row.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/)
  await row.getByRole('button', { name: 'Edit Forest' }).click()
  await expect(page.locator('video')).toHaveCount(1)
  await expect.poll(() => page.locator('video').evaluate((media: HTMLVideoElement) => media.paused)).toBe(true)
  await page.getByLabel('Track Name', { exact: true }).fill('Rain')
  await page.getByRole('combobox', { name: 'Track Type', exact: true }).press('ArrowDown')
  await page.getByRole('option', { name: 'One-Shot', exact: true }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Rain' }).getByText('One-Shot', { exact: true })).toBeVisible()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save Changes' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Close track controls' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Rain' })).toBeVisible()
  await page.reload()
  const renamed = page.getByRole('row').filter({ hasText: 'Rain' })
  await expect(renamed).toBeVisible()
  await expect(renamed.getByText('One-Shot', { exact: true })).toBeVisible()
  await renamed.getByText('Rain', { exact: true }).click()
  await expect.poll(() => page.locator('video').evaluate(
    (el: HTMLVideoElement) => !el.paused && el.currentTime > 0,
  )).toBe(true)
  await renamed.getByRole('button', { name: 'Edit Rain' }).click()
  await page.getByRole('button', { name: 'Delete track', exact: true }).click()
  await expect(renamed).toHaveCount(0)
  await expect(page.locator('video')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('No tracks in the library yet.', { exact: true })).toBeVisible()
})

test('GM drops a folder to import nested audio into the library', async ({ page, recordFlow }) => {
  const folder = await mkdtemp(join(tmpdir(), 'rpg-audio-folder-drop-'))
  try {
    const subfolder = join(folder, 'Nested')
    await mkdir(subfolder)
    await writeFile(join(folder, 'Campfire.mp3'), audioFixture(440, 2))
    await writeFile(join(subfolder, 'Night Rain.mp3'), audioFixture(880, 2))
    await writeFile(join(folder, 'notes.txt'), 'Not audio')
    await login(page)
    await navigate(page, 'Library')
    await expect(page.getByRole('button', { name: 'Upload Track', exact: true })).toBeVisible()
    recordFlow.start()
    await dropAudioPaths(page, page.getByRole('row', { name: 'No tracks in the library yet.' }),
      [folder], 'Drop audio to upload to the library')

    const dialog = page.getByRole('dialog')
    const table = dialog.getByRole('table', { name: 'Tracks to upload' })
    for (const name of ['Campfire.mp3', 'Night Rain.mp3']) {
      await expect(table.getByText(name, { exact: true })).toBeVisible()
    }
    await expect(dialog.getByText('Skipped 1 non-audio or unreadable item.')).toBeVisible()
    const upload = dialog.getByRole('button', { name: 'Upload 2 tracks', exact: true })
    await expect(upload).toBeDisabled()
    await table.getByRole('checkbox', { name: 'Select all tracks' }).check()
    const bulkActions = dialog.getByRole('group', { name: 'Bulk track actions' })
    await expect(bulkActions.getByRole('status')).toHaveText('2 selected')
    await bulkActions.getByRole('button', { name: 'Set track type' }).click()
    await page.getByRole('menuitem', { name: 'Music', exact: true }).click()
    await upload.click()
    await expect(page.getByRole('status').filter({ hasText: '2 tracks added' })).toBeVisible()
    for (const name of ['Campfire', 'Night Rain']) {
      const row = page.getByRole('row').filter({ hasText: name })
      await expect(row).toHaveAttribute('aria-busy', 'false')
      await expect(row.getByText('Music', { exact: true })).toBeVisible()
    }
    recordFlow.stop()
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})

test('GM changes the type of selected library tracks', async ({ page, recordFlow }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await login(page)
  await navigate(page, 'Library')
  for (const name of ['Forest', 'Rain', 'Thunder']) await uploadTrack(page, name, 'Music', 2)

  const row = (name: string) => page.getByRole('row').filter({ hasText: name })
  const actions = page.getByRole('group', { name: 'Bulk track actions' })
  recordFlow.start()
  await expect(actions).toBeHidden()
  await page.getByRole('checkbox', { name: 'Select all library tracks' }).check()
  await expect(actions.getByRole('status')).toHaveText('3 selected')
  await row('Thunder').getByRole('checkbox', { name: 'Select Thunder' }).uncheck()
  await expect(actions.getByRole('status')).toHaveText('2 selected')
  await expect(page.locator('video')).toHaveCount(0)
  await actions.getByRole('button', { name: 'Edit selected tracks' }).click()
  const sheet = page.getByRole('dialog', { name: 'Edit selected tracks' })
  await expect(sheet.getByRole('menuitem', { name: 'One-Shot', exact: true })).toHaveCount(0)
  await sheet.getByRole('button', { name: 'Track type', exact: true }).click()
  await sheet.getByRole('menuitem', { name: 'One-Shot', exact: true }).click()
  for (const name of ['Forest', 'Rain']) {
    await expect(row(name).getByText('One-Shot', { exact: true })).toBeVisible()
  }
  await expect(actions).toBeHidden()
  recordFlow.stop()
  await page.reload()
  for (const name of ['Forest', 'Rain']) {
    await expect(row(name).getByText('One-Shot', { exact: true })).toBeVisible()
  }
  await expect(row('Thunder').getByText('Music', { exact: true })).toBeVisible()
})

test('GM reviews table usage before deleting selected library tracks', async ({ page, recordFlow }) => {
  await login(page)
  await navigate(page, 'Library')
  for (const name of ['Forest', 'Rain', 'Thunder']) await uploadTrack(page, name, 'Music', 2)
  await navigate(page, 'Tables')
  await page.getByRole('link', { name: 'Open My Table', exact: true }).click()
  await addExistingTrack(page, 'Forest')
  await addExistingTrack(page, 'Thunder')
  await navigate(page, 'Library')

  const row = (name: string) => page.getByRole('row').filter({ hasText: name })
  const deleteSelected = page.getByRole('button', { name: 'Delete selected tracks', exact: true })
  const confirmation = page.getByRole('dialog', { name: 'Delete selected tracks?' })
  recordFlow.start()
  await row('Forest').getByRole('checkbox', { name: 'Select Forest' }).check()
  await row('Rain').getByRole('checkbox', { name: 'Select Rain' }).check()
  await deleteSelected.click()
  await expect(confirmation).toContainText('Permanently delete 2 tracks')
  await expect(confirmation).toContainText('Forest: 1 table')
  await expect(confirmation).not.toContainText('Rain:')
  await confirmation.getByRole('button', { name: 'Cancel' }).click()
  await expect(row('Forest')).toBeVisible()
  await expect(row('Rain')).toBeVisible()
  await deleteSelected.click()
  await confirmation.getByRole('button', { name: 'Delete 2 tracks', exact: true }).click()
  await expect(row('Forest')).toHaveCount(0)
  await expect(row('Rain')).toHaveCount(0)
  await expect(row('Thunder')).toBeVisible()
  recordFlow.stop()
  await page.reload()
  await expect(row('Thunder')).toBeVisible()
  await expect(row('Forest')).toHaveCount(0)
  await expect(row('Rain')).toHaveCount(0)
  await navigate(page, 'Tables')
  await page.getByRole('link', { name: 'Open My Table', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Thunder', exact: true })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Forest', exact: true })).toHaveCount(0)
})

test('GM can retry a bulk deletion after table usage changes', async ({ page, recordFlow }) => {
  await login(page)
  const tableURL = page.url()
  await navigate(page, 'Library')
  for (const name of ['Forest', 'Rain']) await uploadTrack(page, name, 'Music', 2)
  const table = await page.context().newPage()
  await table.goto(tableURL)
  await expect(table.getByRole('button', { name: 'Add Track', exact: true })).toBeVisible()

  const confirmation = page.getByRole('dialog', { name: 'Delete selected tracks?' })
  const deleteSelected = page.getByRole('button', { name: 'Delete selected tracks', exact: true })
  recordFlow.start()
  await page.getByRole('checkbox', { name: 'Select all library tracks' }).check()
  await deleteSelected.click()
  await expect(confirmation).toContainText('Permanently delete 2 tracks')
  await expect(confirmation).not.toContainText('removed from their tables')
  await addExistingTrack(table, 'Forest')

  await confirmation.getByRole('button', { name: 'Delete 2 tracks', exact: true }).click()
  await expect(confirmation).toBeHidden()
  await expect(page.getByRole('alert').filter({ hasText: 'Table usage changed' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Select Rain', exact: true })).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Select Forest', exact: true })).toBeChecked()
  await deleteSelected.click()
  await expect(confirmation).toContainText('Forest: 1 table')
  await confirmation.getByRole('button', { name: 'Delete 1 track', exact: true }).click()
  await expect(page.getByText('No tracks in the library yet.', { exact: true })).toBeVisible()
  recordFlow.stop()
})

test('GM tags library tracks with new and existing tags', async ({ page, recordFlow }) => {
  await login(page)
  await navigate(page, 'Library')
  for (const name of ['Forest', 'Rain']) await uploadTrack(page, name, 'Music', 2)
  const tags = (name: string) => page.getByRole('group', { name: `Tags for ${name}`, exact: true })

  recordFlow.start()
  await expect(page.getByRole('columnheader', { name: 'Tags', exact: true })).toBeVisible()
  await tagLibraryTrack(page, 'Forest', 'Combat')
  const pill = tags('Forest').locator('.v-chip', { hasText: 'Combat' })
  const pillBounds = await pill.boundingBox()
  expect(pillBounds?.height).toBeLessThanOrEqual(20)
  expect(parseFloat(await pill.evaluate(el => getComputedStyle(el).borderRadius))).toBeGreaterThan(4)
  await expect(tags('Rain').getByRole('button', { name: 'Add tag to Rain', exact: true })).toHaveCount(0)
  await tagLibraryTrack(page, 'Rain', 'Combat')
  await expect(tags('Rain').getByText('Combat', { exact: true })).toBeVisible()
  await expect.poll(() => page.locator('video').evaluateAll(
    videos => videos.every(video => video instanceof HTMLVideoElement && video.paused),
  )).toBe(true)
  recordFlow.stop()

  await page.reload()
  for (const name of ['Forest', 'Rain']) await expect(tags(name).getByText('Combat', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Edit Rain', exact: true }).click()
  const editor = page.getByRole('dialog').filter({ has: page.getByLabel('Track Name', { exact: true }) })
  await editor.getByRole('button', { name: 'Remove tag Combat from Rain', exact: true }).click()
  await editor.getByRole('button', { name: 'Close track controls' }).click()
  await expect(editor).toBeHidden()
  await expect(tags('Rain').getByText('Combat', { exact: true })).toHaveCount(0)
  await page.reload()
  await expect(tags('Rain').getByText('Combat', { exact: true })).toHaveCount(0)
  await expect(tags('Forest').getByText('Combat', { exact: true })).toBeVisible()
})

test('GM edits a tag name and color for every tagged track', async ({ page, recordFlow }) => {
  await login(page)
  await navigate(page, 'Library')
  for (const name of ['Forest', 'Rain']) await uploadTrack(page, name, 'Music', 2)
  await tagLibraryTrack(page, 'Forest', 'Combat')
  await tagLibraryTrack(page, 'Rain', 'Combat')
  await tagLibraryTrack(page, 'Rain', 'Calm')
  const otherTab = await page.context().newPage()
  await otherTab.goto('/library')
  const otherForest = otherTab.getByRole('group', { name: 'Tags for Forest', exact: true })
  await expect(otherForest.getByText('Combat', { exact: true })).toBeVisible()
  const forest = page.getByRole('group', { name: 'Tags for Forest', exact: true })

  recordFlow.start()
  await page.getByRole('tab', { name: 'Tags', exact: true }).click()
  await page.getByRole('button', { name: 'Edit tag Combat', exact: true }).click()
  const name = page.getByLabel('Tag name', { exact: true })
  await expect(name).toHaveValue('Combat')
  await name.fill('calm')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('A tag with this name already exists.', { exact: true })).toBeVisible()
  await name.fill('Battle')
  await page.getByRole('radio', { name: 'Blue', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Blue', exact: true })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(name).toHaveCount(0)
  await page.getByRole('tab', { name: 'Tracks', exact: true }).click()
  for (const track of ['Forest', 'Rain']) {
    const chip = page.getByRole('group', { name: `Tags for ${track}`, exact: true }).locator('.v-chip', { hasText: 'Battle' })
    await expect(chip).toHaveCSS('--tag-color', '#1E88E5')
  }
  recordFlow.stop()

  await expect(otherForest.getByText('Battle', { exact: true })).toBeVisible()
  await page.reload()
  await expect(forest.getByText('Battle', { exact: true })).toBeVisible()
})

test('GM bulk tags and untags selected library tracks', async ({ page, recordFlow }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await login(page)
  await navigate(page, 'Library')
  for (const name of ['Forest', 'Rain', 'Thunder']) await uploadTrack(page, name, 'Music', 2)
  await tagLibraryTrack(page, 'Forest', 'Combat')
  const tags = (name: string) => page.getByRole('group', { name: `Tags for ${name}`, exact: true })
  const actions = page.getByRole('group', { name: 'Bulk track actions' })
  const sheet = page.getByRole('dialog', { name: 'Edit selected tracks' })
  const combat = sheet.getByRole('menuitemcheckbox', { name: 'Combat', exact: true })

  recordFlow.start()
  await page.getByRole('checkbox', { name: 'Select all library tracks' }).check()
  await page.getByRole('checkbox', { name: 'Select Thunder', exact: true }).uncheck()
  await expect(actions.getByRole('status')).toHaveText('2 selected')
  await actions.getByRole('button', { name: 'Edit selected tracks', exact: true }).click()
  await expect(combat).toHaveCount(0)
  await sheet.getByRole('button', { name: 'Tags', exact: true }).click()
  await expect(combat).toHaveAttribute('aria-checked', 'mixed')
  const [sheetBounds, viewport] = [await sheet.boundingBox(), page.viewportSize()]
  if (!sheetBounds || !viewport) throw new Error('Bulk edit sheet is not visible')
  expect(sheetBounds.x).toBeGreaterThanOrEqual(0)
  expect(sheetBounds.x + sheetBounds.width).toBeLessThanOrEqual(viewport.width)
  await combat.click()
  await expect(combat).toHaveAttribute('aria-checked', 'true')
  for (const name of ['Forest', 'Rain']) await expect(tags(name).getByText('Combat', { exact: true })).toBeVisible()
  await expect(tags('Thunder').getByText('Combat', { exact: true })).toHaveCount(0)
  await expect(actions.getByRole('status')).toHaveText('2 selected')
  await combat.click()
  await expect(combat).toHaveAttribute('aria-checked', 'false')
  for (const name of ['Forest', 'Rain']) await expect(tags(name).getByText('Combat', { exact: true })).toHaveCount(0)
  recordFlow.stop()

  await page.reload()
  for (const name of ['Forest', 'Rain', 'Thunder']) {
    await expect(tags(name).getByText('Combat', { exact: true })).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'Edit Thunder', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add tag to Thunder', exact: true }).click()
  const retained = page.getByRole('menuitemcheckbox', { name: 'Combat', exact: true })
  await expect(retained).toHaveAttribute('aria-checked', 'false')
  await retained.click()
  await expect(page.getByRole('dialog').getByText('Combat', { exact: true })).toBeVisible()
})

for (const mobile of [false, true]) {
  test(`GM creates a bulk tag ${mobile ? 'on mobile' : 'on desktop'}`, async ({ page, recordFlow }) => {
    if (mobile) await page.setViewportSize({ width: 375, height: 812 })
    await login(page)
    await navigate(page, 'Library')
    for (const name of ['Forest', 'Rain', 'Thunder']) await uploadTrack(page, name, 'Music', 2)
    const tags = (name: string) => page.getByRole('group', { name: `Tags for ${name}`, exact: true })
    const actions = page.getByRole('group', { name: 'Bulk track actions' })

    recordFlow.start()
    await page.getByRole('checkbox', { name: 'Select Forest', exact: true }).check()
    await page.getByRole('checkbox', { name: 'Select Rain', exact: true }).check()
    if (mobile) {
      await actions.getByRole('button', { name: 'Edit selected tracks' }).click()
      await page.getByRole('dialog', { name: 'Edit selected tracks' }).getByRole('button', { name: 'Tags', exact: true }).click()
    } else {
      await actions.getByRole('button', { name: 'Tag selected tracks' }).click()
    }
    const search = page.getByLabel('Find or create a tag', { exact: true })
    await search.fill('Battle')
    await search.press('Enter')
    const createDialog = page.getByRole('dialog', { name: 'Create tag', exact: true })
    await expect(createDialog.getByLabel('Tag name', { exact: true })).toHaveValue('Battle')
    await createDialog.getByRole('radio', { name: 'Blue', exact: true }).click()
    await createDialog.getByRole('button', { name: 'Create', exact: true }).click()
    for (const name of ['Forest', 'Rain']) await expect(tags(name).getByText('Battle', { exact: true })).toBeVisible()
    for (const name of ['Forest', 'Rain']) {
      await expect(tags(name).locator('.v-chip', { hasText: 'Battle' })).toHaveCSS('--tag-color', '#1E88E5')
    }
    await expect(tags('Thunder').getByText('Battle', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('menuitemcheckbox', { name: 'Battle', exact: true })).toHaveAttribute('aria-checked', 'true')
    recordFlow.stop()

    await page.reload()
    for (const name of ['Forest', 'Rain']) await expect(tags(name).getByText('Battle', { exact: true })).toBeVisible()
    await expect(tags('Thunder').getByText('Battle', { exact: true })).toHaveCount(0)
  })
}

test('GM scrolls a long bulk tag list on a short mobile screen', async ({ page, recordFlow }) => {
  await page.setViewportSize({ width: 375, height: 400 })
  await login(page)
  await navigate(page, 'Library')
  for (const name of ['Forest', 'Rain']) await uploadTrack(page, name, 'Music', 2)
  for (const name of ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Zulu']) {
    await tagLibraryTrack(page, 'Forest', name)
  }
  const sheet = page.getByRole('dialog', { name: 'Edit selected tracks' })
  const scrollArea = sheet.locator('.bulk-edit-sheet-content')

  recordFlow.start()
  await page.getByRole('checkbox', { name: 'Select all library tracks' }).check()
  await page.getByRole('button', { name: 'Edit selected tracks' }).click()
  await sheet.getByRole('button', { name: 'Tags', exact: true }).click()
  await expect.poll(() => scrollArea.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true)
  await sheet.getByRole('menuitemcheckbox', { name: 'Zulu', exact: true }).click()
  await expect(sheet.getByRole('menuitemcheckbox', { name: 'Zulu', exact: true })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('group', { name: 'Tags for Rain' }).getByText('Zulu', { exact: true })).toBeVisible()
  recordFlow.stop()
})

test('GM chooses a color before creating a tag in the track editor', async ({ page, recordFlow }) => {
  await login(page)
  await navigate(page, 'Library')
  await uploadTrack(page, 'Forest', 'Music', 2)
  await tagLibraryTrack(page, 'Forest', 'Existing')
  await page.getByRole('button', { name: 'Edit Forest', exact: true }).click()
  const editor = page.getByRole('dialog').filter({ has: page.getByLabel('Track Name', { exact: true }) })
  const tags = editor.getByRole('group', { name: 'Tags for Forest', exact: true })
  const createDialog = page.getByRole('dialog', { name: 'Create tag', exact: true })

  recordFlow.start()
  await tags.getByRole('button', { name: 'Add tag to Forest', exact: true }).click()
  const search = page.getByLabel('Find or create a tag', { exact: true })
  await search.fill('Battle')
  await search.press('Enter')
  await expect(createDialog.getByLabel('Tag name', { exact: true })).toHaveValue('Battle')
  await createDialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(createDialog).toHaveCount(0)
  await expect(tags.getByText('Battle', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('menuitemcheckbox', { name: 'Battle', exact: true })).toHaveCount(0)
  await expect(page.getByText('Create “Battle”', { exact: true })).toBeVisible()
  await search.press('Enter')
  await createDialog.getByLabel('Tag name', { exact: true }).fill('Existing')
  await createDialog.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(createDialog.getByText('A tag with this name already exists.', { exact: true })).toBeVisible()
  await createDialog.getByLabel('Tag name', { exact: true }).fill('Battle')
  await createDialog.getByRole('radio', { name: 'Blue', exact: true }).click()
  await createDialog.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(tags.locator('.v-chip', { hasText: 'Battle' })).toHaveCSS('--tag-color', '#1E88E5')
  recordFlow.stop()

  await editor.getByRole('button', { name: 'Close track controls' }).click()
  await page.reload()
  await expect(page.getByRole('group', { name: 'Tags for Forest' }).getByText('Battle', { exact: true })).toBeVisible()
})

test('GM adds and removes tags in the table track editor', async ({ page, recordFlow }) => {
  await login(page)
  const tableURL = page.url()
  await navigate(page, 'Library')
  for (const name of ['Forest', 'Rain']) await uploadTrack(page, name, 'Music', 2)
  await tagLibraryTrack(page, 'Rain', 'Combat')
  await page.goto(tableURL)
  await addExistingTrack(page, 'Forest')
  await page.getByRole('button', { name: 'Edit Forest', exact: true }).click()
  const editor = page.getByRole('dialog').filter({ has: page.getByLabel('Track Name', { exact: true }) })
  const tags = editor.getByRole('group', { name: 'Tags for Forest', exact: true })

  recordFlow.start()
  await tags.getByRole('button', { name: 'Add tag to Forest', exact: true }).click()
  const combat = page.getByRole('menuitemcheckbox', { name: 'Combat', exact: true })
  await combat.click()
  await expect(tags.getByText('Combat', { exact: true })).toBeVisible()
  await combat.click()
  await expect(tags.getByText('Combat', { exact: true })).toHaveCount(0)
  recordFlow.stop()

  await page.keyboard.press('Escape')
  await editor.getByRole('button', { name: 'Close track controls' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Edit Forest', exact: true }).click()
  await expect(tags.getByText('Combat', { exact: true })).toHaveCount(0)
})

test('GM removes a tag by clicking its pill', async ({ page, recordFlow }) => {
  await login(page)
  await navigate(page, 'Library')
  for (const name of ['Forest', 'Rain']) await uploadTrack(page, name, 'Music', 2)
  await tagLibraryTrack(page, 'Forest', 'Combat')
  await tagLibraryTrack(page, 'Rain', 'Combat')
  const tags = (name: string) => page.getByRole('group', { name: `Tags for ${name}`, exact: true })
  const pill = tags('Forest').locator('.v-chip', { hasText: 'Combat' })

  recordFlow.start()
  await expect(tags('Forest').getByRole('button')).toHaveCount(0)
  await pill.hover()
  await expect(pill).toHaveCSS('opacity', '1')
  await expect(pill.locator('.v-chip__content')).toHaveCSS('text-decoration-line', 'none')
  await pill.click()
  await expect(pill).toBeVisible()
  await page.getByRole('button', { name: 'Edit Forest', exact: true }).click()
  const forestEditor = page.getByRole('dialog').filter({ has: page.getByLabel('Track Name', { exact: true }) })
  const remove = forestEditor.getByRole('button', { name: 'Remove tag Combat from Forest', exact: true })
  await remove.hover()
  await expect(remove.locator('.track-tag-name')).toHaveCSS('text-decoration-line', 'line-through')
  await expect(remove.locator('.track-tag-name')).toHaveCSS('text-decoration-color', 'rgb(244, 67, 54)')
  await expect(remove.locator('.track-tag-name')).toHaveCSS('text-decoration-thickness', '2px')
  await expect(remove).toHaveCSS('opacity', '0.75')
  await remove.click()
  await expect(remove).toHaveCount(0)
  await expect(tags('Rain').getByText('Combat', { exact: true })).toBeVisible()
  await forestEditor.getByRole('button', { name: 'Close track controls' }).click()
  await expect(forestEditor).toBeHidden()
  recordFlow.stop()

  await page.reload()
  await expect(tags('Forest').getByText('Combat', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Edit Rain', exact: true }).click()
  const editor = page.getByRole('dialog').filter({ has: page.getByLabel('Track Name', { exact: true }) })
  await editor.getByRole('button', { name: 'Remove tag Combat from Rain', exact: true }).press('Enter')
  await expect(editor.getByText('Combat', { exact: true })).toHaveCount(0)
  await editor.getByRole('button', { name: 'Close track controls' }).click()
  await page.reload()
  await expect(tags('Rain').getByText('Combat', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Edit Rain', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add tag to Rain', exact: true }).click()
  const retained = page.getByRole('menuitemcheckbox', { name: 'Combat', exact: true })
  await expect(retained).toHaveAttribute('aria-checked', 'false')
  await retained.click()
  await expect(editor.getByText('Combat', { exact: true })).toBeVisible()
})

test('GM creates a shared tag from the library', async ({ page, recordFlow }) => {
  await login(page)
  await navigate(page, 'Library')
  recordFlow.start()
  await page.getByRole('tab', { name: 'Tags', exact: true }).click()
  await page.getByRole('button', { name: 'Create tag', exact: true }).click()
  const create = page.getByRole('dialog', { name: 'Create tag', exact: true })
  await create.getByLabel('Tag name', { exact: true }).fill('Combat')
  await create.getByRole('radio', { name: 'Blue', exact: true }).click()
  await create.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit tag Combat', exact: true })).toBeVisible()
  recordFlow.stop()
  await page.reload()
  await page.getByRole('tab', { name: 'Tags', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit tag Combat', exact: true })).toBeVisible()
})

test('GM deletes a shared tag from all tracks', async ({ page, recordFlow }) => {
  await login(page)
  await navigate(page, 'Library')
  for (const name of ['Forest', 'Rain']) await uploadTrack(page, name, 'Music', 2)
  const tags = (name: string) => page.getByRole('group', { name: `Tags for ${name}`, exact: true })
  const otherTab = await page.context().newPage()
  await otherTab.goto('/library')
  await page.getByRole('tab', { name: 'Tracks', exact: true }).click()
  await tagLibraryTrack(page, 'Forest', 'Combat')
  await tagLibraryTrack(page, 'Rain', 'Combat')
  await expect(otherTab.getByRole('group', { name: 'Tags for Forest' }).getByText('Combat', { exact: true })).toBeVisible()

  recordFlow.start()
  await page.getByRole('tab', { name: 'Tags', exact: true }).click()
  await page.getByRole('button', { name: 'Delete tag Combat', exact: true }).click()
  const confirmation = page.getByRole('dialog', { name: 'Delete tag?', exact: true })
  await expect(confirmation).toContainText('remove it from all tracks')
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit tag Combat', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Delete tag Combat', exact: true }).click()
  await confirmation.getByRole('button', { name: 'Delete tag', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit tag Combat', exact: true })).toHaveCount(0)
  await expect(otherTab.getByRole('group', { name: 'Tags for Forest' }).getByText('Combat', { exact: true })).toHaveCount(0)
  await page.getByRole('tab', { name: 'Tracks', exact: true }).click()
  for (const name of ['Forest', 'Rain']) await expect(tags(name).getByText('Combat', { exact: true })).toHaveCount(0)
  recordFlow.stop()
  await page.reload()
  for (const name of ['Forest', 'Rain']) await expect(tags(name).getByText('Combat', { exact: true })).toHaveCount(0)
})

test('GM sees aligned library creation actions on desktop and mobile', async ({ page }) => {
  await login(page)
  await navigate(page, 'Library')
  await page.getByRole('tab', { name: 'Tags', exact: true }).click()
  await page.getByRole('button', { name: 'Create tag', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Create tag', exact: true })
  await dialog.getByLabel('Tag name', { exact: true }).fill('Combat')
  await dialog.getByRole('button', { name: 'Create', exact: true }).click()
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }]) {
    await page.setViewportSize(viewport)
    await page.getByRole('tab', { name: 'Tracks', exact: true }).click()
    const upload = page.getByRole('button', { name: 'Upload Track', exact: true })
    await expect(upload).toBeVisible()
    const uploadBounds = await upload.boundingBox()
    const tableBounds = await page.getByRole('table').boundingBox()
    const uploadColor = await upload.evaluate(el => getComputedStyle(el).backgroundColor)
    await page.getByRole('tab', { name: 'Tags', exact: true }).click()
    const create = page.getByRole('button', { name: 'Create tag', exact: true })
    await expect(create).toBeVisible()
    const createBounds = await create.boundingBox()
    const tagListBounds = await page.locator('[aria-label="Library tags"]').boundingBox()
    if (!uploadBounds || !createBounds || !tableBounds || !tagListBounds) {
      throw new Error('Library creation action or list is not visible')
    }
    expect(createBounds).toEqual(uploadBounds)
    expect(tagListBounds.y - createBounds.y - createBounds.height)
      .toBe(tableBounds.y - uploadBounds.y - uploadBounds.height)
    expect(await create.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(uploadColor)
    expect(createBounds.x + createBounds.width).toBeLessThanOrEqual(viewport.width)
    expect(createBounds.x).toBeGreaterThan(viewport.width / 3)
  }
})

test('GM can read tag pills in every palette color', async ({ page, recordFlow }) => {
  await login(page)
  await navigate(page, 'Library')
  await uploadTrack(page, 'Forest', 'Music', 2)
  await page.getByRole('button', { name: 'Edit Forest', exact: true }).click()
  const editor = page.getByRole('dialog').filter({ has: page.getByLabel('Track Name', { exact: true }) })
  await editor.getByRole('button', { name: 'Add tag to Forest', exact: true }).click()
  const search = page.getByLabel('Find or create a tag', { exact: true })
  const colors = ['Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Indigo', 'Purple', 'Pink', 'Brown']
  for (const color of colors) {
    await search.fill(color)
    await search.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Create tag', exact: true })
    await dialog.getByRole('radio', { name: color, exact: true }).click()
    await dialog.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(dialog).toHaveCount(0)
  }
  await page.keyboard.press('Escape')
  await editor.getByRole('button', { name: 'Close track controls' }).click()
  await expect(editor).toBeHidden()
  const tags = page.getByRole('group', { name: 'Tags for Forest', exact: true })

  recordFlow.start()
  for (const color of colors) {
    const pill = tags.locator('.v-chip', { hasText: color })
    await expect(pill).toHaveCSS('font-size', '12px')
    await page.mouse.move(0, 0)
    await expect.poll(() => pillContrast(pill)).toBeGreaterThanOrEqual(4.5)
    await pill.hover()
    await expect.poll(() => pillContrast(pill)).toBeGreaterThanOrEqual(4.5)
  }
  await page.getByRole('button', { name: 'Edit Forest', exact: true }).click()
  for (const color of colors) {
    const pill = editor.getByRole('button', { name: `Remove tag ${color} from Forest`, exact: true })
    await pill.hover()
    await expect.poll(() => pillContrast(pill)).toBeGreaterThanOrEqual(4.5)
  }
  recordFlow.stop()
})

async function pillContrast(pill: import('@playwright/test').Locator) {
  return pill.evaluate(element => {
    const style = getComputedStyle(element)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable')
    context.fillStyle = `rgb(${style.getPropertyValue('--v-theme-surface')})`
    context.fillRect(0, 0, 1, 1)
    context.globalAlpha = Number(style.opacity)
    context.fillStyle = style.backgroundColor
    context.fillRect(0, 0, 1, 1)
    const background = context.getImageData(0, 0, 1, 1).data
    context.fillStyle = style.color
    context.fillRect(0, 0, 1, 1)
    const foreground = context.getImageData(0, 0, 1, 1).data
    const luminance = (pixel: Uint8ClampedArray) => {
      const channel = (value: number) => {
        const normalized = value / 255
        return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
      }

      return 0.2126 * channel(pixel[0]!) + 0.7152 * channel(pixel[1]!) + 0.0722 * channel(pixel[2]!)
    }

    return (luminance(foreground) + 0.05) / (luminance(background) + 0.05)
  })
}

test('GM can reuse a tag after deleting its last track', async ({ page, recordFlow }) => {
  await login(page)
  await navigate(page, 'Library')
  for (const name of ['Forest', 'Rain']) await uploadTrack(page, name, 'Music', 2)
  await tagLibraryTrack(page, 'Forest', 'Combat')

  recordFlow.start()
  await deleteLibraryTrack(page, 'Forest', 0)
  await page.reload()
  await page.getByRole('tab', { name: 'Tags', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit tag Combat', exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Tracks', exact: true }).click()
  await tagLibraryTrack(page, 'Rain', 'Combat')
  await expect(page.getByRole('group', { name: 'Tags for Rain', exact: true }).getByText('Combat', { exact: true })).toBeVisible()
  recordFlow.stop()
})
