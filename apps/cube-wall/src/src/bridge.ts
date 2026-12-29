import { useEffect, useState } from 'react'
import type { Project } from './project.ts'

export interface Theme {
  theme?: 'light' | 'dark'
  accent?: string
  windowPlatform?: 'macos' | 'windows'
  appearance?: {
    theme?: 'light' | 'dark'
    accent?: string
    cardStyle?: string
    refraction?: boolean
    chrome?: 'macos' | 'windows'
    skin?: Record<string, string>
  }
}

export interface WindowState {
  id: string
  grid: boolean
  axes: boolean
  selected: number | null
  draft?: { project: Project; revision: number; sent?: string }
}

export interface Init {
  theme?: Theme
  locale?: string
  workspaceState?: WindowState | null
}

const hostOrigin = new URL(document.baseURI).origin
const pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
const events = new EventTarget()
let sequence = 0
let context: Init | undefined
let skinKeys: string[] = []

function applyTheme(t: Theme) {
  const root = document.documentElement
  const appearance = t.appearance
  root.dataset.theme = appearance?.theme ?? t.theme ?? 'light'
  root.dataset.cardStyle = appearance?.cardStyle ?? 'frosted'
  if (appearance?.refraction) root.dataset.refraction = '1'
  else delete root.dataset.refraction
  root.dataset.windowPlatform = t.windowPlatform ?? appearance?.chrome ?? 'windows'
  root.dataset.chrome = appearance?.chrome ?? root.dataset.windowPlatform
  for (const name of skinKeys) root.style.removeProperty(name)
  skinKeys = []
  for (const [key, value] of Object.entries({ ...appearance?.skin, '--accent': appearance?.accent ?? t.accent })) {
    if (!key.startsWith('--') || typeof value !== 'string' || /url\s*\(|expression|[\u0000-\u001f]/i.test(value)) continue
    root.style.setProperty(key, value)
    skinKeys.push(key)
  }
}

function cancelRequests() {
  for (const request of pending.values()) request.reject(new DOMException('Closed', 'AbortError'))
}

window.addEventListener('pagehide', cancelRequests)
window.addEventListener('message', event => {
  const message = event.data
  if (event.source !== window.parent || event.origin !== hostOrigin || message?.__xyzos !== 1) return
  if (typeof message.id === 'string') {
    const request = pending.get(message.id)
    if (message.error) request?.reject(new Error(message.error))
    else request?.resolve(message.result)
    return
  }
  if (typeof message.event !== 'string') return
  if (message.event === 'init') {
    context = message.data as Init
    if (context.theme) applyTheme(context.theme)
  } else if (message.event === 'theme') {
    applyTheme(message.data)
  } else if (message.event === 'lock') {
    cancelRequests()
  }
  events.dispatchEvent(new CustomEvent(message.event, { detail: message.data }))
})

export function onHost<T = unknown>(name: string, handle: (data: T) => void) {
  const listener = (event: Event) => handle((event as CustomEvent<T>).detail)
  events.addEventListener(name, listener)
  if (name === 'init' && context) handle(context as T)
  return () => events.removeEventListener(name, listener)
}

export function useLifetime() {
  const [controller] = useState(() => new AbortController())
  useEffect(() => () => controller.abort(), [controller])
  return controller.signal
}

function call<T>(method: string, args: unknown, signal?: AbortSignal, timeout = 30000) {
  return new Promise<T>((resolve, reject) => {
    signal?.throwIfAborted()
    if (window.parent === window || hostOrigin === 'null') throw new Error('Missing host')
    const id = `wall-${++sequence}`
    const abort = () => pending.get(id)?.reject(new DOMException('Cancelled', 'AbortError'))
    const timer = window.setTimeout(() => pending.get(id)?.reject(new Error('Timeout')), timeout)
    function cleanup() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      pending.delete(id)
    }
    pending.set(id, {
      resolve(value) { cleanup(); resolve(value as T) },
      reject(error) { cleanup(); reject(error) },
    })
    signal?.addEventListener('abort', abort, { once: true })
    try {
      window.parent.postMessage({ __xyzos: 1, id, method, args }, hostOrigin)
    } catch (error) {
      cleanup()
      reject(error)
    }
  })
}

export function ready() {
  if (!context) return call('ready', {}, undefined, 10000)
  return Promise.resolve()
}

let lastActivity = 0
for (const name of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
  document.addEventListener(name, event => {
    if (!context || !event.isTrusted || Date.now() - lastActivity < 1000) return
    lastActivity = Date.now()
    void call('activity', {}).catch(() => {})
  }, { capture: true, passive: true })
}

export function platform<T>(capability: string, action: string, payload: object = {}, signal?: AbortSignal, timeout?: number) {
  return call<T>('platform', { capability, action, payload }, signal, timeout)
}

export function decodeBytes(base64: string) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export class BackendError extends Error {
  status: number
  constructor(status: number) {
    super(`HTTP ${status}`)
    this.status = status
  }
}

interface Envelope {
  status: number
  body: string
  bodyEncoding?: string
  encoding?: string
}

export async function backend<T>(path: string, method = 'GET', body?: object, signal?: AbortSignal): Promise<T> {
  const response = await call<Envelope>('backend', {
    path, method,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }, signal)
  if (!(response?.status >= 200 && response.status < 300)) throw new BackendError(response?.status ?? 0)
  const encoded = response.bodyEncoding === 'base64' || response.encoding === 'base64'
  return JSON.parse(encoded ? new TextDecoder().decode(decodeBytes(response.body)) : response.body)
}

interface Grant { name: string; mediaType: string; size: number; url: string }
export const imageLimit = 20 << 20
export const jsonLimit = 2_000_000

export async function pickFile(image: boolean, signal: AbortSignal) {
  const accept = image ? 'image/*' : '.json'
  const grant = await platform<Grant | null>('files.pick', 'pick', { accept }, signal, 300000)
  if (!grant) return null
  const url = new URL(grant.url, document.baseURI)
  const limit = image ? imageLimit : jsonLimit
  if (url.origin !== hostOrigin || grant.size <= 0 || grant.size > limit) throw new Error('Invalid file')
  const response = await fetch(url, {
    credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
  })
  if (!response.ok || Number(response.headers.get('Content-Length')) > limit) throw new Error('File unavailable')
  const blob = await response.blob()
  if (!blob.size || blob.size > limit) throw new Error('Invalid file size')
  return new File([blob], grant.name, { type: grant.mediaType || blob.type })
}

export function safeName(name: string) {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
}

export async function saveFile(blob: Blob, name: string, signal: AbortSignal) {
  if (!blob.size || blob.size > imageLimit) throw new Error('Invalid file size')
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return platform<{ name: string }>('files.save', 'save', { name: safeName(name), dataBase64: btoa(binary) }, signal, 120000)
}
