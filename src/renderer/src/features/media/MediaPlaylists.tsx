/**
 * The playlist column of the Media tab: "All Media" plus the project's media playlists (Images,
 * Backgrounds, Videos, Audio and any the user adds).
 * Selecting one shows only its items in the grid; media dragged from the grid drops onto a row.
 */
import { ArrowDown, ArrowUp, Film, GripVertical, Image as ImageIcon, LayoutGrid, Music, Pencil, Play, Plus, Presentation, Sparkles, Trash2, Wallpaper } from 'lucide-react'
import { useState, type ReactElement } from 'react'
import { MEDIA_PLAYLIST_KINDS, mediaPlaylistAccepts, type Id, type MediaPlaylistKind, type Project } from '@shared/model/types'
import { beginDrag, currentDrag, dropPositionFor, endDrag, isFileDrag } from '../../services/dragState'
import { contextMenu, toast, type MenuItem } from '../../store/overlayStore'
import { ui, useUiStore } from '../../store/uiStore'
import { playMedia } from '../../live/liveActions'
import { addToMediaPlaylistWithToast, deleteMediaPlaylistAction, KIND_LABEL, moveMediaPlaylistAction, newMediaPlaylist, renameMediaPlaylistAction, shiftMediaPlaylist } from './mediaPlaylistActions'
import { importMedia } from './mediaActions'
import { activeProfile } from '../../engine/tree'
import { hiddenFromAllMedia } from '../../engine/projectOps'

export const PLAYLIST_ICON: Record<MediaPlaylistKind, typeof Film> = { image: ImageIcon, background: Wallpaper, video: Film, audio: Music }

export function newPlaylistMenu(): MenuItem[] {
  return MEDIA_PLAYLIST_KINDS.map((kind) => {
    const Icon = PLAYLIST_ICON[kind]
    return { label: `New ${KIND_LABEL[kind]} Playlist…`, icon: <Icon size={14} />, onSelect: () => void newMediaPlaylist(kind) }
  })
}

export function MediaPlaylists({ project }: { project: Project }): ReactElement {
  const activeId = useUiStore((s) => s.mediaPlaylistId)
  const [dropId, setDropId] = useState<Id | null>(null)
  /** Where a dragged playlist would land while reordering */
  const [reorder, setReorder] = useState<{ id: Id; position: 'before' | 'after' } | null>(null)
  const order = activeProfile(project).mediaPlaylistOrder
  const active = activeId && activeProfile(project).mediaPlaylistOrder.includes(activeId) ? activeId : null
  const hidden = hiddenFromAllMedia(project)

  /** Media ids being dragged that this playlist accepts. */
  const acceptedIds = (id: Id): Id[] => {
    const payload = currentDrag()
    const kind = project.mediaPlaylists[id]?.kind
    if (payload?.type !== 'media' || !kind) return []
    return payload.ids.filter((m) => mediaPlaylistAccepts(kind, project.media[m]?.kind))
  }

  /** Files dropped from Explorer onto a playlist are imported and added to it. */
  const importInto = async (id: Id, e: React.DragEvent): Promise<void> => {
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => window.bhcf.media.pathForFile(f))
      .filter(Boolean)
    if (paths.length === 0) return
    const imported = await importMedia(paths)
    const kind = project.mediaPlaylists[id]?.kind
    const ids = kind ? imported.filter((m) => mediaPlaylistAccepts(kind, m.kind)).map((m) => m.id) : []
    if (ids.length) addToMediaPlaylistWithToast(id, ids)
    else if (imported.length && kind) toast.info(`Not added to "${project.mediaPlaylists[id]?.name}"`, `This playlist only holds ${KIND_LABEL[kind].toLowerCase()} items; the files are in All Media.`)
  }

  const clearDrop = (): void => {
    setDropId(null)
    setReorder(null)
  }

  const onContext = (e: React.MouseEvent, id: Id): void => {
    e.preventDefault()
    e.stopPropagation()
    const pl = project.mediaPlaylists[id]
    if (!pl) return
    const first = pl.mediaIds.find((m) => project.media[m])
    const index = order.indexOf(id)
    contextMenu.fromEvent(e, [
      {
        label: 'Play from Start',
        icon: <Play size={14} />,
        disabled: !first,
        onSelect: () => first && playMedia(first, { playlistId: id, entryId: first })
      },
      { type: 'separator' },
      { label: 'Move Up', icon: <ArrowUp size={14} />, disabled: index <= 0, onSelect: () => shiftMediaPlaylist(id, -1) },
      { label: 'Move Down', icon: <ArrowDown size={14} />, disabled: index < 0 || index >= order.length - 1, onSelect: () => shiftMediaPlaylist(id, 1) },
      { type: 'separator' },
      { label: 'Rename…', icon: <Pencil size={14} />, onSelect: () => void renameMediaPlaylistAction(id) },
      { label: 'Delete Playlist…', icon: <Trash2 size={14} />, danger: true, onSelect: () => void deleteMediaPlaylistAction(id) }
    ])
  }

  return (
    <aside className="media-lists" onContextMenu={(e) => contextMenu.fromEvent(e, newPlaylistMenu())}>
      <div className={`media-list-row${active ? '' : ' selected'}`} onClick={() => ui.set({ mediaPlaylistId: null })}>
        <LayoutGrid size={14} className="media-list-icon" />
        <span className="media-list-name">All Media</span>
        <span className="media-list-count">{activeProfile(project).mediaIds.filter((id) => !hidden.has(id)).length}</span>
      </div>
      <div className="media-lists-head">
        <span>Playlists</span>
        <button className="icon-btn" title="New playlist" aria-label="New playlist" onClick={(e) => contextMenu.fromEvent(e, newPlaylistMenu())}>
          <Plus size={13} />
        </button>
      </div>
      {order.map((id) => {
        const pl = project.mediaPlaylists[id]
        if (!pl) return null
        const Icon = pl.role === 'pw-backgrounds' ? Sparkles : pl.role === 'slide-pictures' ? Presentation : PLAYLIST_ICON[pl.kind]
        return (
          <div
            key={id}
            className={`media-list-row${active === id ? ' selected' : ''}${dropId === id ? ' drop-inside' : ''}${reorder?.id === id ? ` drop-${reorder.position}` : ''}`}
            title={pl.role === 'pw-backgrounds' ? 'Backgrounds from Templates (hidden from All Media)' : pl.role === 'slide-pictures' ? 'Pictures from imported PowerPoint files (hidden from All Media)' : `${KIND_LABEL[pl.kind]} playlist`}
            draggable
            onDragStart={(e) => beginDrag(e, { type: 'mediaPlaylist', id }, pl.name)}
            onDragEnd={() => {
              endDrag()
              clearDrop()
            }}
            onClick={() => ui.set({ mediaPlaylistId: id })}
            onContextMenu={(e) => onContext(e, id)}
            onDragOver={(e) => {
              const payload = currentDrag()
              // Reordering playlists: drop above or below this row.
              if (payload?.type === 'mediaPlaylist') {
                if (payload.id === id) return clearDrop()
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                const position = dropPositionFor(e, false) as 'before' | 'after'
                if (reorder?.id !== id || reorder.position !== position) setReorder({ id, position })
                if (dropId) setDropId(null)
                return
              }
              // Files from Explorer, or media from the grid that this playlist takes.
              const files = isFileDrag(e)
              if (!files && acceptedIds(id).length === 0) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
              if (dropId !== id) setDropId(id)
            }}
            onDragLeave={clearDrop}
            onDrop={(e) => {
              const payload = currentDrag()
              clearDrop()
              if (payload?.type === 'mediaPlaylist') {
                if (payload.id === id) return
                const position = dropPositionFor(e, false)
                e.preventDefault()
                const i = order.indexOf(id)
                moveMediaPlaylistAction(payload.id, position === 'before' ? id : (order[i + 1] ?? null))
                endDrag()
                return
              }
              if (isFileDrag(e)) {
                // preventDefault tells the Media panel's own drop handler these files are taken care of.
                e.preventDefault()
                void importInto(id, e)
                return
              }
              const ids = acceptedIds(id)
              if (ids.length === 0) return
              e.preventDefault()
              addToMediaPlaylistWithToast(id, ids)
              endDrag()
            }}
          >
            <GripVertical size={12} className="media-list-grip" />
            <Icon size={14} className="media-list-icon" />
            <span className="media-list-name">{pl.name}</span>
            <span className="media-list-count">{pl.mediaIds.length}</span>
          </div>
        )
      })}
      {activeProfile(project).mediaPlaylistOrder.length === 0 && <div className="media-lists-empty">No playlists. Click + to create one.</div>}
    </aside>
  )
}
