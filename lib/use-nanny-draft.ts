'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { DRAFT_KEY, parseNannyDraft, type NannyDraft } from './application-draft'

const listeners = new Set<() => void>()
const memory = new Map<string, string>()
const failed = new Set<string>()
function read(key: string) {
  if (typeof window === 'undefined') return ''
  if (memory.has(key)) return memory.get(key)!
  try {
    const saved = localStorage.getItem(key)
    if (saved) return saved
    // Preserve contact information from the previous tab-only form.
    const oldKey = key.replace(DRAFT_KEY, 'vn_nanny_form_v2')
    return sessionStorage.getItem(oldKey) || (key === DRAFT_KEY ? sessionStorage.getItem('vn_nanny_form') : '') || ''
  } catch { return '' }
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  const changed = (event: StorageEvent) => { if (event.key?.startsWith(DRAFT_KEY)) { memory.delete(event.key); listener() } }
  window.addEventListener('storage', changed)
  return () => { listeners.delete(listener); window.removeEventListener('storage', changed) }
}
function notify() { listeners.forEach(listener => listener()) }

// Move a matching guest draft only after email verification. An existing account
// draft always wins; another person's browser draft must never be imported.
export async function resumeNannyDraft(accountId:string,email:string,existingApplicationId?:string){
  const target=`${DRAFT_KEY}:${existingApplicationId||accountId}`
  if(read(target))return
  const candidates=existingApplicationId?[`${DRAFT_KEY}:${accountId}`,DRAFT_KEY]:[DRAFT_KEY]
  for(const source of candidates){
    const raw=read(source)
    if(!raw)continue
    const draft=parseNannyDraft(raw)
    if(draft.submitted||!email.trim()||draft.email.trim().toLowerCase()!==email.trim().toLowerCase())continue
    await copyDraftFiles(source,target)
    // Recheck after the asynchronous document copy, so another tab cannot have
    // its newer answers overwritten while this tab is restoring documents.
    if(read(target))return
    localStorage.setItem(target,JSON.stringify(draft))
    memory.set(target,JSON.stringify(draft));notify()
    // Keep the source until both its answers and documents have been copied.
    await fileTransaction(source,'readwrite',{})
    localStorage.removeItem(source)
    sessionStorage.removeItem(source.replace(DRAFT_KEY,'vn_nanny_form_v2'))
    if(source===DRAFT_KEY)sessionStorage.removeItem('vn_nanny_form')
    memory.delete(source);notify()
    return
  }
}

export function seedNannyDraft(fullName: string, email: string) {
  const current = parseNannyDraft(read(DRAFT_KEY))
  const [firstName, ...lastName] = fullName.trim().split(/\s+/)
  const next = { ...current, ...(fullName.trim() ? { firstName, lastName: lastName.join(' ') } : {}), ...(email.trim() ? { email: email.trim() } : {}) }
  const raw = JSON.stringify(next)
  // This tab is also a fallback when persistent storage is unavailable.
  try { sessionStorage.setItem('vn_nanny_form_v2', raw); localStorage.setItem(DRAFT_KEY, raw) } catch { failed.add(DRAFT_KEY) }
  memory.set(DRAFT_KEY, raw)
  notify()
}

export function useNannyDraft(key: string, initial?: Partial<NannyDraft>) {
  const snapshot = useCallback(() => read(key), [key])
  const raw = useSyncExternalStore(subscribe, snapshot, () => '')
  const draft = useMemo(() => parseNannyDraft(raw || null, initial), [raw, initial])
  function updateDraft(update: (current: NannyDraft) => NannyDraft) {
    const next = JSON.stringify(update(parseNannyDraft(read(key) || null, initial)))
    memory.set(key, next)
    try { localStorage.setItem(key, next); failed.delete(key) } catch { failed.add(key) }
    notify()
  }
  async function clearDraft() {
    memory.delete(key)
    try { localStorage.removeItem(key); sessionStorage.removeItem(key.replace(DRAFT_KEY, 'vn_nanny_form_v2')); if (key === DRAFT_KEY) sessionStorage.removeItem('vn_nanny_form') } catch { /* The submitted application is already saved. */ }
    notify()
  }
  return { draft, updateDraft, clearDraft, saveStatus: failed.has(key) ? 'Draft could not be saved on this device. Keep this page open or enable browser storage.' : 'Draft saved on this device.' }
}

function openFiles(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('vacaynanny-application-drafts', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('files')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Draft storage is busy.'))
  })
}
async function copyDraftFiles(source:string,target:string){
 const db=await openFiles()
 try{
  await new Promise<void>((resolve,reject)=>{
   const tx=db.transaction('files','readwrite'),store=tx.objectStore('files'),original=store.get(source)
   original.onsuccess=()=>{const saved=store.get(target);saved.onsuccess=()=>{if(original.result&&Object.keys(original.result).length&&(!saved.result||!Object.keys(saved.result).length))store.put(original.result,target)}}
   tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)
  })
 }finally{db.close()}
}
async function fileTransaction<T>(key: string, mode: IDBTransactionMode, change?: Record<string, File>): Promise<T> {
  const db = await openFiles()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('files', mode), store = tx.objectStore('files')
      const request = mode === 'readonly' ? store.get(key) : store.put(change, key)
      tx.oncomplete = () => resolve(request.result as T)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}

export function useDraftFiles(key: string) {
  const [files, setFiles] = useState<Record<string, File>>({})
  const [filesReady, setReady] = useState(false)
  const [filesError, setError] = useState('')
  const [filesSaving, setSaving] = useState(false)
  const current = useRef<Record<string, File>>({})
  const writes = useRef(Promise.resolve())
  const pending = useRef(0)
  useEffect(() => {
    let active = true
    void fileTransaction<Record<string, File> | undefined>(key, 'readonly').then(saved => {
      if (!active) return
      current.current = saved || {}
      setFiles(current.current)
    }).catch(() => { if (active) setError('Documents cannot be saved in this browser. Keep this page open or reselect them when you return.') })
      .finally(() => { if (active) setReady(true) })
    return () => { active = false }
  }, [key])
  useEffect(() => {
    const preventLoss = (event: BeforeUnloadEvent) => { if (pending.current) event.preventDefault() }
    window.addEventListener('beforeunload', preventLoss)
    return () => window.removeEventListener('beforeunload', preventLoss)
  }, [])
  function persist(next: Record<string, File>) {
    current.current = next
    setFiles(next)
    pending.current++
    setSaving(true)
    writes.current = writes.current.then(async () => {
      await fileTransaction(key, 'readwrite', next)
      setError('')
    }).catch(() => { setError('Your latest documents could not be saved. Keep this page open and retry selecting the file.') })
      .finally(() => { pending.current--; if (!pending.current) setSaving(false) })
  }
  function setFile(name: string, file: File | null) {
    const next = { ...current.current }
    if (file) next[name] = file
    else delete next[name]
    persist(next)
  }
  async function clearFiles() { persist({}); await writes.current }
  return { files, setFile, filesReady, filesSaving, filesError, clearFiles }
}
