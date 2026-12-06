/**
 * Custom lyric themes, stored in Documents\BHCF Presenter\Themes (themes.json plus a media
 * folder for video/image backgrounds). That folder belongs to the user, not to the app, so
 * installing an update — or uninstalling — never removes it.
 */
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { normalizeCustomTheme, type CustomTheme, type CustomThemeEntry } from '../../shared/model/customThemes'
import { isValidMediaFileName, mediaBaseName } from '../../shared/media'
import { AppError, isInside, readJson, sanitizeFileName, writeFileAtomic } from '../util/fsx'
import { log } from '../util/log'

const THEMES_FILE = 'themes.json'
const MEDIA_DIR = 'media'

export class ThemeStore {
  /** Serialises writes so two quick saves can't overwrite each other. */
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly dir: () => string) {}

  private mediaDir(): string {
    return path.join(this.dir(), MEDIA_DIR)
  }

  private async read(): Promise<CustomTheme[]> {
    let raw: unknown
    try {
      raw = await readJson(path.join(this.dir(), THEMES_FILE))
    } catch (err) {
      // Missing (no themes yet, or a write was interrupted) or damaged: fall back to the backup.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') log('warn', 'Could not read custom themes; trying the backup', err)
      try {
        raw = await readJson(path.join(this.dir(), `${THEMES_FILE}.bak`))
      } catch {
        return []
      }
    }
    const list = raw && typeof raw === 'object' && Array.isArray((raw as { themes?: unknown }).themes) ? (raw as { themes: unknown[] }).themes : []
    return list.map((t) => normalizeCustomTheme(t)).filter((t): t is CustomTheme => !!t)
  }

  private async write(themes: CustomTheme[]): Promise<void> {
    await fs.mkdir(this.dir(), { recursive: true })
    // Keep the previous file as a backup in case something goes wrong mid-write.
    await writeFileAtomic(path.join(this.dir(), THEMES_FILE), JSON.stringify({ version: 1, themes }, null, 2), path.join(this.dir(), `${THEMES_FILE}.bak`))
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn)
    this.queue = run.catch(() => undefined)
    return run
  }

  private entry(t: CustomTheme): CustomThemeEntry {
    return { ...t, mediaPath: t.backgroundMedia ? path.join(this.mediaDir(), t.backgroundMedia.file) : null }
  }

  async list(): Promise<CustomThemeEntry[]> {
    return (await this.read()).map((t) => this.entry(t))
  }

  /**
   * Saves a new theme. A video/image background is copied from the open project's media folder
   * (`projectMediaDir`) into the Themes folder, so the theme works in every project.
   */
  save(input: unknown, projectMediaDir: string | null): Promise<CustomThemeEntry> {
    return this.serial(async () => {
      const theme = normalizeCustomTheme(input, false)
      if (!theme) throw new AppError('INVALID_THEME', 'The theme could not be saved.')
      theme.id = randomUUID()
      theme.createdAt = new Date().toISOString()
      if (theme.backgroundMedia) {
        const fileName = theme.backgroundMedia.file
        if (!projectMediaDir || !isValidMediaFileName(fileName)) throw new AppError('INVALID_THEME', 'The background file of this slide could not be found.')
        const source = path.join(projectMediaDir, ...fileName.split('/'))
        if (!isInside(projectMediaDir, source)) throw new AppError('INVALID_THEME', 'Invalid background file.')
        const base = mediaBaseName(fileName)
        const ext = path.extname(base)
        const target = `${theme.id.slice(0, 8)}-${sanitizeFileName(path.basename(base, ext), 'background').slice(0, 60)}${ext.toLowerCase()}`
        await fs.mkdir(this.mediaDir(), { recursive: true })
        await fs.copyFile(source, path.join(this.mediaDir(), target))
        theme.backgroundMedia = { ...theme.backgroundMedia, file: target }
      }
      const themes = await this.read()
      themes.push(theme)
      await this.write(themes)
      return this.entry(theme)
    })
  }

  rename(id: string, name: string): Promise<void> {
    return this.serial(async () => {
      const themes = await this.read()
      const t = themes.find((x) => x.id === id)
      const clean = name.trim().slice(0, 80)
      if (!t || !clean) return
      t.name = clean
      await this.write(themes)
    })
  }

  remove(id: string): Promise<void> {
    return this.serial(async () => {
      const themes = await this.read()
      const t = themes.find((x) => x.id === id)
      if (!t) return
      await this.write(themes.filter((x) => x.id !== id))
      // Its background file is only used by this theme.
      if (t.backgroundMedia) {
        const file = path.join(this.mediaDir(), t.backgroundMedia.file)
        if (isInside(this.mediaDir(), file)) await fs.rm(file, { force: true }).catch(() => undefined)
      }
    })
  }
}
