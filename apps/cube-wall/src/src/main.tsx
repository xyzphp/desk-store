import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Button, ConfigProvider, enUS, Notice, zhCN } from '@xyzos/desk-ui'
import { App } from './App.tsx'
import { onHost, ready } from './bridge.ts'
import type { Init } from './bridge.ts'
import { useText } from './locale.ts'
import './style.css'

function Loading({ failed }: { failed: boolean }) {
  const t = useText()
  return <div className="loading">
    {failed ? <Notice tone="error">{t.loadFailed} <Button onClick={() => location.reload()}>{t.retry}</Button></Notice> : t.loading}
  </div>
}

function Root() {
  const [init, setInit] = useState<Init>()
  const [failed, setFailed] = useState(false)
  const [locale, setLocale] = useState('zh-CN')
  const [locked, setLocked] = useState(false)
  useEffect(() => {
    const cleanup = [
      onHost<Init>('init', data => {
        setInit(previous => previous ?? data)
        setLocale(data.locale || 'zh-CN')
        setLocked(false)
      }),
      onHost<string>('locale', setLocale),
      onHost('lock', () => setLocked(true)),
      onHost('unlock', () => setLocked(false)),
    ]
    // The frame sends init on load. Only request a handshake when it was missed.
    const timer = window.setTimeout(() => void ready().catch(() => setFailed(true)), 500)
    return () => {
      clearTimeout(timer)
      cleanup.forEach(off => off())
    }
  }, [])
  useEffect(() => { document.documentElement.lang = locale }, [locale])
  return <ConfigProvider locale={locale} labels={locale.startsWith('en') ? enUS : zhCN}>
    {init ? <App workspace={init.workspaceState} locked={locked} /> : <Loading failed={failed} />}
  </ConfigProvider>
}

createRoot(document.getElementById('root')!).render(<Root />)
