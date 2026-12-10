export const searchFilesGlobal = async (accessToken, query) => {
  const allFiles = []
  let pageToken = null
  const escaped = query.replace(/'/g, "\\'")
  const q = `name contains '${escaped}' and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/' or mimeType = 'application/vnd.google-apps.folder')`

  do {
    const params = new URLSearchParams({
      q,
      spaces: 'drive',
      fields: 'files(id,name,mimeType,size,createdTime,modifiedTime,thumbnailLink,parents,videoMediaMetadata,folderColorRgb),nextPageToken',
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
      fields: 'files(id,name,mimeType,size,createdTime,modifiedTime,thumbnailLink,parents,videoMediaMetadata,folderColorRgb),nextPageToken',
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

export const fetchFolderTooltipItems = async (accessToken, folderId) => {
  const data = await listFiles(accessToken, folderId)
  return (data.files || [])
    .filter(f => f.mimeType !== 'application/vnd.google-apps.folder')
    .sort((a, b) => new Date(b.modifiedTime || b.createdTime) - new Date(a.modifiedTime || a.createdTime))
    .slice(0, 12)
    .map(f => ({ name: f.name, thumb: f.thumbnailLink || null }))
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
  const response = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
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
  const params = new URLSearchParams({ fields: 'id,name,thumbnailLink,mimeType,size,modifiedTime' })
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) throw new Error('Failed to get file metadata')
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
  if (response.status === 401) throw Object.assign(new Error('Lettura cartella fallita'), { status: 401 })
  if (!response.ok) throw new Error('Lettura cartella fallita')
  return response.json()
}

// Imposta un'anteprima personalizzata (contentHints.thumbnail) su un file Drive.
// SICUREZZA: endpoint di soli metadati (non /upload) e body con il SOLO campo contentHints:
// contenuto, nome, cartella e permessi del file non vengono toccati. Drive usa questa immagine
// solo quando non riesce a generare un'anteprima propria.
const THUMB_MAX_BYTES = 2 * 1024 * 1024
export const setFileThumbnail = async (accessToken, fileId, imageBlob) => {
  if (!imageBlob || imageBlob.size === 0) throw new Error('Anteprima vuota')
  if (imageBlob.size > THUMB_MAX_BYTES) throw new Error('Anteprima oltre 2 MB')
  const bytes = new Uint8Array(await imageBlob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  const image = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_') // base64 URL-safe (RFC 4648 §5)
  const body = JSON.stringify({ contentHints: { thumbnail: { image, mimeType: imageBlob.type || 'image/jpeg' } } })
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,thumbnailLink,hasThumbnail`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body,
  })
  if (response.status === 401) throw Object.assign(new Error('Impostazione anteprima fallita'), { status: 401 })
  if (response.status === 403) throw Object.assign(new Error('Permesso negato: non puoi modificare questo file'), { status: 403 })
  if (!response.ok) throw new Error(`Impostazione anteprima fallita (${response.status})`)
  return response.json()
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

