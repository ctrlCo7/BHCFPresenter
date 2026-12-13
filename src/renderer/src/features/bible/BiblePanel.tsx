import { BookOpen, ListPlus, Radio, Search, Trash2, Upload } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { formatReference, parseReference, type BibleBook, type BibleInfo, type Verse } from '@shared/bible'
import { matchingBook, scripturePresentation, type ParallelLayout } from '@shared/model/scripture'
import type { Id, Presentation, Project } from '@shared/model/types'
import { IconButton, PanelHeader } from '../../components/ui/Panel'
import { sessionValue, useSessionState } from '../../components/hooks'
import { Select, Toggle } from '../../components/ui/fields'
import { addFolder, addPlaylistEntries, addPresentation } from '../../engine/projectOps'
import { take } from '../../live/liveActions'
import { contextMenu, dialogs, errorMessage, toast } from '../../store/overlayStore'
import { applyChange, useProjectStore } from '../../store/projectStore'
import { ui, useUiStore } from '../../store/uiStore'
import { profilePlaylists, rootList } from '../../engine/tree'
import './bible.css'

const SCRIPTURE_FOLDER = 'Scripture'

/** Adds a scripture presentation to the library's "Scripture" folder (created on first use). */
function addScripture(pres: Presentation, playlistId?: Id): void {
  applyChange('Add scripture', (d) => {
    let folderId = rootList(d, 'library').find((id) => d.folders[id]?.name === SCRIPTURE_FOLDER)
    folderId ??= addFolder(d, 'library', SCRIPTURE_FOLDER).id
    addPresentation(d, pres, folderId)
    if (playlistId) addPlaylistEntries(d, playlistId, [{ kind: 'presentation', presentationId: pres.id }])
  })
}

export function BiblePanel(): ReactElement {
  const project = useProjectStore((s) => s.project) as Project
  const bibleId = useUiStore((s) => s.bibleId)
  const bibleId2 = useUiStore((s) => s.bibleId2)
  const layout = useUiStore((s) => s.bibleLayout)
  const [bibles, setBibles] = useState<BibleInfo[]>([])
  const [books, setBooks] = useState<BibleBook[]>([])
  // Where the operator was (book, chapter, selection, search) survives switching tabs and modes.
  const [book, setBook] = useSessionState('bible.book', 42) // John
  const [chapter, setChapter] = useSessionState('bible.chapter', 3)
  const [verses, setVerses] = useState<Verse[]>([])
  const [books2, setBooks2] = useState<BibleBook[]>([])
  const [verses2, setVerses2] = useState<Verse[]>([])
  const [selected, setSelected] = useSessionState<number[]>('bible.selected', [])
  const [anchor, setAnchor] = useSessionState<number | null>('bible.anchor', null)
  const [reference, setReference] = useSessionState('bible.reference', '')
  const [query, setQuery] = useSessionState('bible.query', '')
  const [results, setResults] = useSessionState<Verse[] | null>('bible.results', null)
  /** Verse to bring into view once its chapter is showing (after Go to, a search result or a new chapter). */
  const [scrollTarget, setScrollTarget] = useState<{ book: number; chapter: number; verse: number } | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [perSlide, setPerSlide] = useSessionState('bible.perSlide', '1')
  const [numbers, setNumbers] = useSessionState('bible.numbers', true)

  // Remember the scroll position when the panel goes away; put it back once the verses are showing.
  const restoreScroll = useRef(sessionValue.get<number>('bible.scroll') ?? null)
  useEffect(() => {
    const body = bodyRef.current
    return () => {
      if (body) sessionValue.set('bible.scroll', body.scrollTop)
    }
  }, [])

  const bible = bibles.find((b) => b.id === bibleId) ?? bibles[0]
  // Second translation for bilingual slides (never the same as the first).
  const bible2 = bibles.find((b) => b.id === bibleId2 && b.id !== bible?.id)

  useEffect(() => {
    void window.bhcf.bible
      .list()
      .then(setBibles)
      .catch((err: unknown) => toast.error('Bible unavailable', errorMessage(err)))
  }, [])

  useEffect(() => {
    if (!bible) return
    void window.bhcf.bible
      .books(bible.id)
      .then((b) => {
        setBooks(b)
        setBook((cur) => Math.min(cur, b.length - 1))
      })
      .catch((err: unknown) => toast.error('Could not load books', errorMessage(err)))
  }, [bible])

  useEffect(() => {
    if (!bible || books.length === 0) return
    const max = books[book]?.verseCounts.length ?? 1
    const ch = Math.min(Math.max(1, chapter), max)
    void window.bhcf.bible
      .chapter(bible.id, book, ch)
      .then(setVerses)
      .catch(() => setVerses([]))
  }, [bible, books, book, chapter])

  useEffect(() => {
    if (!bible2) return setBooks2([])
    void window.bhcf.bible
      .books(bible2.id)
      .then(setBooks2)
      .catch(() => setBooks2([]))
  }, [bible2])

  // The same chapter in the second translation (empty when it lacks the book or chapter).
  const book2 = bible2 && books2.length ? matchingBook(books, books2, book) : null
  useEffect(() => {
    if (!bible2 || book2 === null) return setVerses2([])
    void window.bhcf.bible
      .chapter(bible2.id, book2, chapter)
      .then(setVerses2)
      .catch(() => setVerses2([]))
  }, [bible2, book2, chapter])
  const alt = useMemo(() => new Map(verses2.map((v) => [v.verse, v.text])), [verses2])

  useLayoutEffect(() => {
    const top = restoreScroll.current
    if (top === null || scrollTarget) return
    if (!results && verses.length === 0) return
    restoreScroll.current = null
    bodyRef.current?.scrollTo({ top })
  }, [verses, results, scrollTarget])

  // Scroll the verse list once the wanted chapter has loaded (it loads asynchronously).
  useLayoutEffect(() => {
    if (!scrollTarget || results) return
    const first = verses[0]
    if (!first || first.book !== scrollTarget.book || first.chapter !== scrollTarget.chapter) return
    setScrollTarget(null)
    const body = bodyRef.current
    if (!body) return
    if (scrollTarget.verse <= 1) {
      body.scrollTo({ top: 0 })
      return
    }
    const el = body.querySelector<HTMLElement>(`[data-verse="${scrollTarget.verse}"]`)
    if (!el) return
    // A third of the way down, so the verses before it are still in sight.
    const top = body.scrollTop + el.getBoundingClientRect().top - body.getBoundingClientRect().top - body.clientHeight / 3
    body.scrollTo({ top: Math.max(0, top) })
  }, [scrollTarget, verses, results])

  const bookInfo = books[book]
  // Verses some translations omit (empty text) are never put on slides.
  const chosen = useMemo(() => verses.filter((v) => selected.includes(v.verse) && v.text), [verses, selected])

  const goTo = (input: string): void => {
    const ref = parseReference(books, input)
    if (!ref) {
      toast.warning('Reference not recognised', 'Try e.g. "John 3:16", "Ps 23", "1 Cor 13:4-7".')
      return
    }
    setResults(null)
    setBook(ref.book)
    setChapter(ref.chapter)
    setScrollTarget({ book: ref.book, chapter: ref.chapter, verse: ref.verseStart ?? 1 })
    if (ref.verseStart !== null) {
      const end = ref.verseEnd ?? ref.verseStart
      setSelected(Array.from({ length: end - ref.verseStart + 1 }, (_, i) => (ref.verseStart as number) + i))
      setAnchor(ref.verseStart)
    } else setSelected([])
  }

  const runSearch = (): void => {
    if (!bible || !query.trim()) return setResults(null)
    // A reference typed into the search box ("John 3:16") goes straight to the verse.
    if (/\d/.test(query) && parseReference(books, query)) return goTo(query)
    void window.bhcf.bible
      .search(bible.id, query, 300)
      .then(setResults)
      .catch((err: unknown) => toast.error('Search failed', errorMessage(err)))
  }

  const clickVerse = (e: React.MouseEvent, v: number): void => {
    if (e.shiftKey && anchor !== null) {
      const [a, b] = anchor < v ? [anchor, v] : [v, anchor]
      setSelected(Array.from({ length: b - a + 1 }, (_, i) => a + i))
    } else if (e.ctrlKey || e.metaKey) {
      setSelected((s) => (s.includes(v) ? s.filter((x) => x !== v) : [...s, v].sort((x, y) => x - y)))
      setAnchor(v)
    } else {
      setSelected([v])
      setAnchor(v)
    }
  }

  const build = (list: Verse[] = chosen): Presentation | null => {
    if (!bookInfo || list.length === 0 || !bible) return null
    return scripturePresentation(bookInfo.name, list, project.settings.canvas, {
      versesPerSlide: Number(perSlide),
      showVerseNumbers: numbers,
      translation: bible.abbreviation,
      baseStyle: project.settings.defaultTextStyle,
      ...(bible2 ? { parallel: { translation: bible2.abbreviation, verses: verses2.filter((v) => v.chapter === chapter), layout } } : {})
    })
  }

  const goLive = (list: Verse[] = chosen): void => {
    const pres = build(list)
    if (!pres?.slides[0]) return
    addScripture(pres)
    ui.openPresentation(pres.id)
    take(pres.id, pres.slides[0].id, null)
  }

  const addToLibrary = (): void => {
    const pres = build()
    if (!pres) return
    addScripture(pres)
    ui.openPresentation(pres.id)
    toast.success('Added to library', pres.name)
  }

  const addToPlaylistMenu = (e: React.MouseEvent<HTMLElement>): void => {
    const r = e.currentTarget.getBoundingClientRect()
    const playlists = profilePlaylists(project)
    contextMenu.open({
      x: r.left,
      y: r.top - 8 - Math.min(6, Math.max(1, playlists.length)) * 26,
      items: playlists.length
        ? playlists.map((pl) => ({
            label: pl.name,
            onSelect: () => {
              const pres = build()
              if (pres) {
                addScripture(pres, pl.id)
                toast.success(`Added to ${pl.name}`, pres.name)
              }
            }
          }))
        : [{ label: 'No playlists yet', disabled: true, onSelect: () => undefined }]
    })
  }

  const importBible = (): void => {
    void window.bhcf.bible
      .import()
      .then((info) => {
        if (!info) return
        toast.success('Translation installed', info.name)
        void window.bhcf.bible.list().then(setBibles)
        ui.set({ bibleId: info.id })
      })
      .catch((err: unknown) => toast.error('Import failed', errorMessage(err)))
  }

  /** Deletes the shown translation when it is one the user imported. */
  const removeBible = async (): Promise<void> => {
    if (!bible || bible.builtIn) return
    const ok = await dialogs.confirm({
      title: 'Delete translation',
      message: `Delete "${bible.name}" (${bible.abbreviation}) from this computer? Scripture slides already made with it stay as they are. You can import the file again later.`,
      confirmLabel: 'Delete',
      danger: true
    })
    if (!ok) return
    try {
      await window.bhcf.bible.remove(bible.id)
      const list = await window.bhcf.bible.list()
      setBibles(list)
      const s = ui.get()
      ui.set({ bibleId: list.some((b) => b.id === s.bibleId) ? s.bibleId : (list[0]?.id ?? s.bibleId), bibleId2: list.some((b) => b.id === s.bibleId2) ? s.bibleId2 : null })
      toast.success('Translation deleted', bible.name)
    } catch (err) {
      toast.error('Could not delete the translation', errorMessage(err))
    }
  }

  const selectionLabel = bookInfo && chosen.length ? formatReference(bookInfo.name, chapter, chosen.map((v) => v.verse)) : null

  return (
    <section className="bible-panel">
      <PanelHeader title="Bible" icon={<BookOpen size={13} />}>
        <Select
          value={bible?.id ?? ''}
          options={bibles.map((b) => ({ value: b.id, label: `${b.abbreviation} — ${b.name}` }))}
          onChange={(id) => ui.set({ bibleId: id })}
          width={200}
        />
        <Select
          value={bible2?.id ?? ''}
          options={[{ value: '', label: '+ Second translation…' }, ...bibles.filter((b) => b.id !== bible?.id).map((b) => ({ value: b.id, label: `+ ${b.abbreviation} — ${b.name}` }))]}
          onChange={(id) => ui.set({ bibleId2: id || null })}
          width={190}
        />
        <IconButton icon={<Upload size={14} />} title="Import a translation (BHCF Bible JSON)" onClick={importBible} />
        {bible && !bible.builtIn && <IconButton icon={<Trash2 size={14} />} title={`Delete ${bible.abbreviation} (imported translation)`} onClick={() => void removeBible()} />}
      </PanelHeader>
      <div className="bible-bar">
        <input
          className="input bible-ref"
          placeholder="Go to… e.g. John 3:16-18"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') goTo(reference)
          }}
        />
        <div className="bible-search">
          <Search size={13} />
          <input
            className="input"
            placeholder="Search words…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') runSearch()
              if (e.key === 'Escape') {
                setQuery('')
                setResults(null)
              }
            }}
          />
        </div>
        <Select value={String(book)} options={books.map((b) => ({ value: String(b.index), label: b.name }))} onChange={(v) => { setBook(Number(v)); setChapter(1); setSelected([]); setResults(null); setScrollTarget({ book: Number(v), chapter: 1, verse: 1 }) }} width={150} />
        <Select
          value={String(chapter)}
          options={(bookInfo?.verseCounts ?? []).map((_, i) => ({ value: String(i + 1), label: `Chapter ${i + 1}` }))}
          onChange={(v) => { setChapter(Number(v)); setSelected([]); setResults(null); setScrollTarget({ book, chapter: Number(v), verse: 1 }) }}
          width={120}
        />
      </div>

      <div ref={bodyRef} className="bible-body">
        {results ? (
          <div className="bible-results">
            <div className="muted bible-results-head">
              {results.length} result{results.length === 1 ? '' : 's'} for “{query}”{results.length >= 300 ? ' (first 300)' : ''} ·{' '}
              <button className="link" onClick={() => setResults(null)}>
                back to chapter
              </button>
            </div>
            {results.map((v) => (
              <button
                key={`${v.book}:${v.chapter}:${v.verse}`}
                className="bible-result"
                onClick={() => {
                  setResults(null)
                  setBook(v.book)
                  setChapter(v.chapter)
                  setScrollTarget({ book: v.book, chapter: v.chapter, verse: v.verse })
                  setSelected([v.verse])
                  setAnchor(v.verse)
                }}
              >
                <b>{formatReference(books[v.book]?.name ?? '', v.chapter, [v.verse])}</b> {v.text}
              </button>
            ))}
          </div>
        ) : (
          <div className="bible-verses" role="listbox" aria-multiselectable>
            {verses.map((v) => (
              <div
                key={v.verse}
                data-verse={v.verse}
                role="option"
                aria-selected={selected.includes(v.verse)}
                className={`verse${selected.includes(v.verse) ? ' selected' : ''}`}
                onClick={(e) => clickVerse(e, v.verse)}
                onDoubleClick={() => {
                  setSelected([v.verse])
                  goLive([v])
                }}
              >
                <span className="verse-num">{v.verse}</span>
                <span>
                  {v.text || <i className="muted">Not included in this translation (see footnotes of other versions)</i>}
                  {bible2 && alt.get(v.verse) && <span className="verse-alt">{alt.get(v.verse)}</span>}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bible-footer">
        <span className="bible-selection">{selectionLabel ? `${selectionLabel} · ${chosen.length} verse${chosen.length === 1 ? '' : 's'}` : 'Click verses (Shift = range, Ctrl = add). Double-click to go live.'}</span>
        <label className="bible-opt">
          Verses / slide
          <Select
            value={perSlide}
            options={[
              { value: '1', label: '1' },
              { value: '2', label: '2' },
              { value: '3', label: '3' },
              { value: '4', label: '4' }
            ]}
            onChange={setPerSlide}
            width={52}
          />
        </label>
        <Toggle checked={numbers} label="Verse numbers" onChange={setNumbers} />
        {bible2 && (
          <label className="bible-opt" title={`${bible?.abbreviation ?? ''} with ${bible2.abbreviation} on each slide`}>
            {bible2.abbreviation}
            <Select<ParallelLayout>
              value={layout}
              options={[
                { value: 'side', label: 'Side by side' },
                { value: 'stacked', label: 'Top / bottom' }
              ]}
              onChange={(v) => ui.set({ bibleLayout: v })}
              width={120}
            />
          </label>
        )}
        <button className="btn" disabled={!chosen.length} onClick={addToPlaylistMenu}>
          <ListPlus size={14} /> Playlist
        </button>
        <button className="btn" disabled={!chosen.length} onClick={() => addToLibrary()}>
          Add to Library
        </button>
        <button className="btn primary" disabled={!chosen.length} onClick={() => goLive()}>
          <Radio size={14} /> Go Live
        </button>
      </div>
      {bible?.copyright && <div className="bible-copy muted">{bible.name} · {bible.copyright}</div>}
    </section>
  )
}
