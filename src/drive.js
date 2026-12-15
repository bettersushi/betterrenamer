import { driveCachedUrl } from './mediaStream'
export const searchFilesGlobal = async (accessToken, query) => {
  const allFiles = []
  let pageToken = null
  const escaped = query.replace(/'/g, "\\'")
  const q = `name contains '${escaped}' and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/' or mimeType = 'application/vnd.google-apps.folder')`

  do {
    const params = new URLSearchParams({
      q,
      spaces: 'drive',
      fields: 'files(id,name,mimeType,size,createdTime,modifiedTime,thumbnailLink,parents,videoMediaMetadata,folderColorRgb,appProperties),nextPageToken',
      pageSize: 100,
    })
    if (pageToken) params.set('pageToken', pageToken)

    const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (response.status === 401) throw Object.assign(new Error('Failed to search files'), { status: 401 })
    if (!response.ok) throw new Error('Failed to search files')
    const data = await response.json()
    allFiles.push(...(data.files || []))
    pageToken = data.nextPageToken || null
  } while (pageToken)

  return { files: allFiles }
}

export const listFiles = async (accessToken, folderId = 'root') => {
  const allFiles = []
  let pageToken = null

  do {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      spaces: 'drive',
      fields: 'files(id,name,mimeType,size,createdTime,modifiedTime,thumbnailLink,parents,videoMediaMetadata,imageMediaMetadata(width,height),folderColorRgb,appProperties),nextPageToken',
      pageSize: 1000,
      orderBy: 'folder,name',
    })
    if (pageToken) params.set('pageToken', pageToken)

    const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (response.status === 401) throw Object.assign(new Error('Failed to list files'), { status: 401 })
    if (!response.ok) throw new Error('Failed to list files')
    const data = await response.json()
    allFiles.push(...(data.files || []))
    pageToken = data.nextPageToken || null
  } while (pageToken)

  return { files: allFiles }
};

export const fetchFolderTooltipItems = async (accessToken, folderId, limit = 12) => {
  const data = await listFiles(accessToken, folderId)
  return (data.files || [])
    .filter(f => f.mimeType !== 'application/vnd.google-apps.folder')
    .sort((a, b) => new Date(b.modifiedTime || b.createdTime) - new Date(a.modifiedTime || a.createdTime))
    .slice(0, limit)
    .map(f => ({ id: f.id, name: f.name, thumb: f.thumbnailLink || null, mimeType: f.mimeType }))
};

const traverseFolder = async (accessToken, folderId, folderName, isRoot, includeRoot, results, onProgress) => {
  const data = await listFiles(accessToken, folderId)
  const allItems = data.files || []
  const subfolders = allItems.filter(f => f.mimeType === 'application/vnd.google-apps.folder')
  const files = allItems.filter(f => f.mimeType !== 'application/vnd.google-apps.folder').map(f => ({ ...f, _parentName: folderName }))

  if (!isRoot || includeRoot) {
    const sorted = [...files].sort((a, b) => new Date(a.modifiedTime) - new Date(b.modifiedTime))
    if (sorted.length > 0) results.push({ folderName, folderId, files: sorted })
  }

  if (onProgress) onProgress(folderName, results.reduce((n, f) => n + f.files.length, 0), subfolders.length)

  await Promise.all(subfolders.map(subfolder =>
    traverseFolder(accessToken, subfolder.id, subfolder.name, false, includeRoot, results, onProgress)
  ))
}

export const listFilesRecursive = async (accessToken, rootFolderId, rootFolderName, includeRoot, onProgress) => {
  const results = []
  await traverseFolder(accessToken, rootFolderId, rootFolderName, true, includeRoot, results, onProgress)
  return results
}

export const createFolder = async (accessToken, name, parentId) => {
  // Stessi campi di listFiles: senza folderColorRgb la cartella nuova appariva diversa
  // (icona a contorno) finché non si ricaricava la pagina
  const fields = 'id,name,mimeType,createdTime,modifiedTime,parents,folderColorRgb,appProperties'
  const response = await fetch(`https://www.googleapis.com/drive/v3/files?fields=${fields}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    }),
  })
  if (response.status === 401) throw Object.assign(new Error('Failed to create folder'), { status: 401 })
  if (!response.ok) throw new Error('Failed to create folder')
  return response.json()
}

export const findFolder = async (accessToken, name, parentId) => {
  const params = new URLSearchParams({
    q: `'${parentId}' in parents and name = '${name.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: 'files(id,name)',
    pageSize: 1,
  })
  const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (response.status === 401) throw Object.assign(new Error('Failed to search folder'), { status: 401 })
  if (!response.ok) throw new Error('Failed to search folder')
  const data = await response.json()
  return data.files?.[0] || null
}

export const getOrCreateFolder = async (accessToken, name, parentId) => {
  const existing = await findFolder(accessToken, name, parentId)
  if (existing) return existing
  return createFolder(accessToken, name, parentId)
}

export const moveFile = async (accessToken, fileId, newParentId, oldParentId) => {
  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?addParents=${newParentId}&removeParents=${oldParentId}&fields=id,name`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    }
  )
  if (response.status === 401) throw Object.assign(new Error('Failed to move file'), { status: 401 })
  if (!response.ok) throw new Error('Failed to move file')
  return response.json()
}

export const renameFile = async (accessToken, fileId, newName) => {
  const maxRetries = 3
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,name`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: newName }),
      }
    );

    if (response.ok) return response.json();

    if (response.status === 401) throw Object.assign(new Error('Failed to rename file'), { status: 401 })
    const isRateLimited = response.status === 403 || response.status === 429
    if (!isRateLimited || attempt === maxRetries) throw new Error('Failed to rename file');
    await new Promise(r => setTimeout(r, 1000 * 2 ** attempt));
  }
};

export const getFolderAncestors = async (accessToken, startFolderId, maxLevels = 5) => {
  const ancestors = []
  let currentId = startFolderId
  for (let i = 0; i < maxLevels; i++) {
    if (!currentId || currentId === 'root') break
    const params = new URLSearchParams({ fields: 'id,name,parents' })
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${currentId}?${params}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (!res.ok) break
    const data = await res.json()
    ancestors.push({ id: data.id, name: data.name })
    currentId = data.parents?.[0] || null
  }
  return ancestors // [immediate parent, grandparent, ...]
}

export const countFolderFiles = async (accessToken, folderId) => {
  const params = new URLSearchParams({
    q: `'${folderId}' in parents and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')`,
    fields: 'files(id)',
    pageSize: 1000,
  })
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) return null
  const data = await res.json()
  return data.files?.length ?? null
}

export const getFileMetadata = async (accessToken, fileId) => {
  const params = new URLSearchParams({ fields: 'id,name,thumbnailLink,mimeType,size,modifiedTime,appProperties' })
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (response.status === 401) throw Object.assign(new Error('Failed to get file metadata'), { status: 401 })
  if (!response.ok) throw new Error('Failed to get file metadata')
  return response.json()
}

// Solo id, nome e cartella madre: usato per ricostruire il percorso (breadcrumb)
export const getFolderParentInfo = async (accessToken, folderId) => {
  const params = new URLSearchParams({ fields: 'id,name,parents', supportsAllDrives: 'true' })
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${folderId}?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (response.status === 401) throw Object.assign(new Error('Failed to get folder info'), { status: 401 })
  if (!response.ok) throw new Error('Failed to get folder info')
  return response.json()
}

export const trashFile = async (accessToken, fileId) =>
  patchFileMetadata(accessToken, fileId, { trashed: true })

export const restoreFile = async (accessToken, fileId) =>
  patchFileMetadata(accessToken, fileId, { trashed: false })

export const copyFile = async (accessToken, fileId) => {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}/copy?fields=id,name,mimeType,size,modifiedTime,thumbnailLink,parents,videoMediaMetadata`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
  if (!res.ok) throw new Error('Failed to copy file')
  return res.json()
}

export const patchFileMetadata = async (accessToken, fileId, fields) => {
  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,modifiedTime`,
    {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    }
  )
  if (response.status === 401) throw Object.assign(new Error('Failed to patch file metadata'), { status: 401 })
  if (!response.ok) throw new Error('Failed to patch file metadata')
  return response.json()
}

export const updateFileContent = async (accessToken, fileId, blob, mimeType) => {
  const response = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`,
    {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': mimeType || 'image/jpeg' },
      body: blob,
    }
  )
  if (!response.ok) throw new Error('Failed to update file')
  return response.json()
}

export const uploadFile = async (accessToken, blob, name, mimeType, parentId) => {
  const meta = JSON.stringify({ name, mimeType, parents: [parentId] })
  const form = new FormData()
  form.append('metadata', new Blob([meta], { type: 'application/json' }))
  form.append('file', new Blob([blob], { type: mimeType }))
  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: form }
  )
  if (response.status === 401) throw Object.assign(new Error('Upload su Drive fallito'), { status: 401 })
  if (!response.ok) throw new Error('Upload su Drive fallito')
  return response.json()
}

// Nome e cartella genitore di una cartella (o file): serve a trovare dove creare "<base> Gif"
export const getFolderInfo = async (accessToken, folderId) => {
  const params = new URLSearchParams({ fields: 'id,name,parents' })
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${folderId}?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) throw Object.assign(new Error('Lettura cartella fallita'), { status: response.status })
  return response.json()
}

// ── Anteprime video salvate da BR ──────────────────────────────────────────
// Drive ignora contentHints.thumbnail sui video (li considera "anteprimabili"), quindi BR salva
// le proprie anteprime come JPEG in "Zzz/_thumbs" e collega il video con appProperties:
//   brThumb = id del JPEG, brThumbV = versione (cache-buster).
// Sul video si scrivono SOLO appProperties (metadati, invisibili): contenuto, nome e cartella restano intatti.
let thumbsFolderPromise = null
export const getThumbsFolderId = (accessToken) => {
  if (!thumbsFolderPromise) {
    thumbsFolderPromise = (async () => {
      // "Zzz" ovunque nel Drive (la prima trovata), altrimenti creata nella root
      const params = new URLSearchParams({
        q: "name = 'Zzz' and mimeType = 'application/vnd.google-apps.folder' and trashed = false and 'me' in owners",
        fields: 'files(id,name)', pageSize: 1, spaces: 'drive',
      })
      const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, { headers: { Authorization: `Bearer ${accessToken}` } })
      if (res.status === 401) throw Object.assign(new Error('Ricerca cartella Zzz fallita'), { status: 401 })
      if (!res.ok) throw new Error('Ricerca cartella Zzz fallita')
      const data = await res.json()
      const zzz = data.files?.[0] || await createFolder(accessToken, 'Zzz', 'root')
      const thumbs = await getOrCreateFolder(accessToken, '_thumbs', zzz.id)
      return thumbs.id
    })().catch(err => { thumbsFolderPromise = null; throw err })
  }
  return thumbsFolderPromise
}

export const brThumbUrl = (file, accessToken) => {
  const id = file?.appProperties?.brThumb
  if (!id || !accessToken) return null
  const v = file.appProperties.brThumbV || ''
  // diretta da Google via service worker (e messa in cache); ripiego: proxy Vercel
  return driveCachedUrl(id, v, accessToken)
}

/**
 * Salva/aggiorna l'anteprima BR di un video. video: { id, modifiedTime?, appProperties? }
 * Ritorna le nuove appProperties del video.
 */
export const saveBrVideoThumb = async (accessToken, video, jpegBlob) => {
  if (!jpegBlob || jpegBlob.size === 0) throw new Error('Anteprima vuota')
  const folderId = await getThumbsFolderId(accessToken)
  let thumbId = video.appProperties?.brThumb || null
  if (thumbId) {
    // SICUREZZA: sovrascrivo solo se il file è davvero un'anteprima BR di QUESTO video
    const check = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(thumbId)}?fields=id,trashed,mimeType,appProperties`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (check.status === 401) throw Object.assign(new Error('Verifica anteprima fallita'), { status: 401 })
    const info = check.ok ? await check.json() : null
    const isOurThumb = info && !info.trashed && info.mimeType === 'image/jpeg' && info.appProperties?.brThumbFor === video.id
    if (isOurThumb) {
      try { await updateFileContent(accessToken, thumbId, jpegBlob, 'image/jpeg') } catch { thumbId = null }
    } else {
      thumbId = null // JPEG sparito, cestinato o non nostro: ne creo uno nuovo, senza toccare quello
    }
  }
  if (!thumbId) {
    const meta = JSON.stringify({ name: `${video.id}.jpg`, mimeType: 'image/jpeg', parents: [folderId], appProperties: { brThumbFor: video.id } })
    const form = new FormData()
    form.append('metadata', new Blob([meta], { type: 'application/json' }))
    form.append('file', jpegBlob)
    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: form,
    })
    if (res.status === 401) throw Object.assign(new Error('Upload anteprima fallito'), { status: 401 })
    if (!res.ok) throw new Error(`Upload anteprima fallito (${res.status})`)
    thumbId = (await res.json()).id
  }
  // Collega il video al JPEG: SOLO appProperties (+ modifiedTime originale per non alterare l'ordinamento)
  const appProperties = { brThumb: thumbId, brThumbV: String(Date.now()) }
  const body = { appProperties }
  if (video.modifiedTime) body.modifiedTime = video.modifiedTime
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(video.id)}?fields=id,appProperties`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (res.status === 401) throw Object.assign(new Error('Collegamento anteprima fallito'), { status: 401 })
  if (res.status === 403) throw Object.assign(new Error('Permesso negato: non puoi modificare questo video'), { status: 403 })
  if (!res.ok) throw new Error(`Collegamento anteprima fallito (${res.status})`)
  return { ...(video.appProperties || {}), ...appProperties }
}

// Scarica il contenuto binario di un file Drive
export const downloadFileBlob = async (accessToken, fileId) => {
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (response.status === 401) throw Object.assign(new Error('Download fallito'), { status: 401 })
  if (!response.ok) throw new Error(`Download fallito (${response.status})`)
  return response.blob()
}

export const listSubfolders = async (accessToken, parentId) => {
  const params = new URLSearchParams({
    q: `'${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: 'files(id,name,folderColorRgb)',
    pageSize: 200,
  })
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (res.status === 401) throw Object.assign(new Error('Failed to list subfolders'), { status: 401 })
  if (!res.ok) throw new Error('Failed to list subfolders')
  return (await res.json()).files || []
}


/**
 * Conta foto e video/GIF dentro più cartelle, includendo le sottocartelle fino a maxDepth livelli.
 * Visita per livelli: a ogni livello una sola query per gruppi di 40 cartelle
 * ("'a' in parents or 'b' in parents ..."), e ogni file viene attribuito alla cartella di partenza.
 * Ritorna { [rootId]: { total, photos, videos, deep } } (deep = c'erano livelli oltre maxDepth).
 */
export const countMediaRecursive = async (accessToken, rootIds, maxDepth = 3) => {
  const FOLDER = 'application/vnd.google-apps.folder'
  const isGif = f => f.mimeType === 'image/gif' || /\.gif$/i.test(f.name || '')
  const result = {}
  const owner = {} // cartella → cartella di partenza
  rootIds.forEach(id => { owner[id] = id; result[id] = { total: 0, photos: 0, videos: 0, deep: false } })
  let frontier = [...rootIds]
  for (let depth = 0; depth <= maxDepth && frontier.length; depth++) {
    const next = []
    const chunks = []
    for (let i = 0; i < frontier.length; i += 40) chunks.push(frontier.slice(i, i + 40))
    await Promise.all(chunks.map(async chunk => {
      const q = `(${chunk.map(id => `'${id}' in parents`).join(' or ')}) and trashed = false`
      let pageToken
      do {
        const params = new URLSearchParams({
          q, pageSize: '1000', fields: 'nextPageToken,files(id,name,mimeType,parents)',
          supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
        })
        if (pageToken) params.set('pageToken', pageToken)
        const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, { headers: { Authorization: `Bearer ${accessToken}` } })
        if (!res.ok) throw Object.assign(new Error('Conteggio cartelle fallito'), { status: res.status })
        const data = await res.json()
        for (const f of data.files || []) {
          const parent = (f.parents || []).find(p => owner[p])
          if (!parent) continue
          const root = owner[parent]
          if (f.mimeType === FOLDER) {
            if (depth === maxDepth) { result[root].deep = true; continue }
            if (!owner[f.id]) { owner[f.id] = root; next.push(f.id) }
            continue
          }
          const r = result[root]
          r.total++
          if ((f.mimeType || '').startsWith('video/') || isGif(f)) r.videos++
          else if ((f.mimeType || '').startsWith('image/')) r.photos++
        }
        pageToken = data.nextPageToken
      } while (pageToken)
    }))
    frontier = next
  }
  return result
}
