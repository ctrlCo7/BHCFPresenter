import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { IPC, type BhcfApi, type IpcResult, type Unsubscribe } from '../shared/ipc'

async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<T>
  if (result.ok) return result.value
  const err = new Error(result.error.message) as Error & { code?: string }
  if (result.error.code) err.code = result.error.code
  throw err
}

function on<T>(channel: string, handler: (payload: T) => void): Unsubscribe {
  const listener = (_e: IpcRendererEvent, payload: T): void => handler(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: BhcfApi = {
  app: {
    info: () => call(IPC.appInfo),
    onFlushRequest(handler) {
      return on<number>(IPC.appFlushRequest, (requestId) => {
        void handler()
          .catch((err: unknown) => console.error('Flush before close failed', err))
          .finally(() => ipcRenderer.send(IPC.appFlushDone, requestId))
      })
    },
    toggleDevtools: () => call(IPC.windowToggleDevtools),
    log: (level, message) => ipcRenderer.send(IPC.appLog, level, String(message).slice(0, 8000)),
    openLogs: () => call(IPC.appOpenLogs),
    getTheme: () => call(IPC.appGetTheme),
    setTheme: (theme) => call(IPC.appSetTheme, theme),
    graphics: () => call(IPC.appGraphicsInfo),
    setSafeGraphics: (safeMode, restart) => call(IPC.appSetSafeGraphics, safeMode, restart),
    dismissSafeGraphics: () => call(IPC.appDismissSafeGraphics)
  },
  project: {
    recent: () => call(IPC.projectRecent),
    removeRecent: (path) => call(IPC.projectRemoveRecent, path),
    create: (name, parentDir) => call(IPC.projectCreate, name, parentDir),
    open: (path) => call(IPC.projectOpen, path),
    openLast: () => call(IPC.projectOpenLast),
    save: (project) => call(IPC.projectSave, project),
    saveAs: (project) => call(IPC.projectSaveAs, project),
    close: () => call(IPC.projectClose),
    reveal: () => call(IPC.projectReveal),
    backup: (project, reason) => call(IPC.projectBackup, project, reason),
    listBackups: () => call(IPC.projectListBackups),
    restoreBackup: (backupId, current) => call(IPC.projectRestoreBackup, backupId, current)
  },
  presentation: {
    export: (presentation, media) => call(IPC.presentationExport, presentation, media),
    import: () => call(IPC.presentationImport),
    importPowerPoint: (paths) => call(IPC.presentationImportPowerPoint, paths)
  },
  media: {
    import: (paths) => call(IPC.mediaImport, paths),
    pathForFile: (file) => webUtils.getPathForFile(file),
    moveToBackgrounds: (fileNames) => call(IPC.mediaMoveToBackgrounds, fileNames),
    saveThumbnail: (assetId, dataUrl) => call(IPC.mediaSaveThumbnail, assetId, dataUrl),
    listFiles: () => call(IPC.mediaListFiles),
    deleteFiles: (names) => call(IPC.mediaDeleteFiles, names)
  },
  library: {
    list: () => call(IPC.libraryList),
    chooseDir: () => call(IPC.libraryChooseDir),
    openDir: () => call(IPC.libraryOpenDir),
    import: (name, source = 'folder') => call(IPC.libraryImport, name, source),
    addFiles: () => call(IPC.libraryAddFiles),
    addFolder: () => call(IPC.libraryAddFolder)
  },
  displays: {
    list: () => call(IPC.displaysList),
    onChanged: (handler) => on(IPC.displaysChanged, handler)
  },
  live: {
    publish: (state) => ipcRenderer.send(IPC.livePublish, state)
  },
  outputs: {
    getConfig: () => call(IPC.outputsGetConfig),
    setConfig: (outputs) => call(IPC.outputsSetConfig, outputs),
    setActive: (active) => call(IPC.outputsSetActive, active),
    status: () => call(IPC.outputsStatus),
    onStatus: (handler) => on(IPC.outputsStatus, handler),
    identify: () => call(IPC.outputsIdentify)
  },
  bible: {
    list: () => call(IPC.bibleList),
    books: (id) => call(IPC.bibleBooks, id),
    chapter: (id, book, chapter) => call(IPC.bibleChapter, id, book, chapter),
    search: (id, query, limit) => call(IPC.bibleSearch, id, query, limit),
    import: () => call(IPC.bibleImport),
    remove: (id) => call(IPC.bibleRemove, id)
  },
  capture: {
    sources: () => call(IPC.captureSources)
  },
  themes: {
    list: () => call(IPC.themesList),
    save: (theme) => call(IPC.themesSave, theme),
    rename: (id, name) => call(IPC.themesRename, id, name),
    remove: (id) => call(IPC.themesRemove, id)
  },
  updates: {
    status: () => call(IPC.updatesGet),
    check: () => call(IPC.updatesCheck),
    install: () => call(IPC.updatesInstall),
    download: () => call(IPC.updatesDownload),
    onStatus: (handler) => on(IPC.updatesStatus, handler),
    releaseNotes: (since) => call(IPC.updatesReleaseNotes, since)
  },
  online: {
    keys: () => call(IPC.onlineKeys),
    setKey: (provider, key) => call(IPC.onlineSetKey, provider, key),
    search: (provider, query, page) => call(IPC.onlineSearch, provider, query, page),
    download: (resultId) => call(IPC.onlineDownload, resultId),
    onProgress: (handler) => on(IPC.onlineProgress, handler),
    openPage: (provider, resultId) => call(IPC.onlineOpenPage, provider, resultId)
  },
  songs: {
    importFiles: () => call(IPC.songsImport)
  },
  remote: {
    status: () => call(IPC.remoteGetStatus),
    setConfig: (config) => call(IPC.remoteSetConfig, config),
    publish: (snapshot) => ipcRenderer.send(IPC.remoteSnapshot, snapshot),
    onCommand: (handler) => on(IPC.remoteCommand, handler),
    onStatus: (handler) => on(IPC.remoteStatus, handler)
  }
}

contextBridge.exposeInMainWorld('bhcf', api)
