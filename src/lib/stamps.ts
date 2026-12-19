import type { Stamp } from '../types'

const DB_NAME = 'light-table'
const STORE = 'stamps'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('project')) db.createObjectStore('project')
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Could not open stamps'))
  })
}

export async function listStamps(): Promise<Stamp[]> {
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
      request.onsuccess = () => {
        const rows = (request.result as Stamp[]) || []
        rows.sort((a, b) => b.createdAt - a.createdAt)
        resolve(rows)
      }
      request.onerror = () => reject(request.error || new Error('Could not read stamps'))
    })
  } finally {
    db.close()
  }
}

export async function saveStamp(stamp: Stamp): Promise<void> {
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(stamp, stamp.id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error || new Error('Could not save the stamp'))
    })
  } finally {
    db.close()
  }
}

export async function deleteStamp(id: string): Promise<void> {
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error || new Error('Could not delete the stamp'))
    })
  } finally {
    db.close()
  }
}
