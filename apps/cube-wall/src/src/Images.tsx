import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Field, Input, Notice, Range, SegmentedControl, Select, Switch, Textarea } from '@xyzos/desk-ui'
import { FileJson, FolderOpen, ImageUp, Sparkles, Upload } from 'lucide-react'
import { landscape } from './art.ts'
import { decodeBytes, imageLimit, jsonLimit, pickFile, platform, saveFile, useLifetime } from './bridge.ts'
import { Artwork, Dialog } from './Controls.tsx'
import { generationError, generationTimeoutMs } from './generation.ts'
import { useText } from './locale.ts'
import { colorsFor } from './palettes.ts'
import { parseProject, projectName } from './project.ts'
import type { Project } from './project.ts'
import { convert, defaults } from './quantize.ts'

interface Props {
  project: Project
  close: () => void
  create: (project: Project) => void
}

interface Source {
  file: File
  image: HTMLImageElement
  fromFiles: boolean
}

async function decodeImage(file: File, fromFiles: boolean, signal: AbortSignal): Promise<Source> {
  const raster = /^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(file.type)
  const unknownType = !file.type || file.type === 'application/octet-stream'
  const rasterName = /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)
  if (!file.size || file.size > imageLimit || !(raster || (unknownType && rasterName))) {
    throw new Error('Unsupported image')
  }
  const image = new Image()
  const url = URL.createObjectURL(file)
  const abort = () => { image.removeAttribute('src') }
  signal.addEventListener('abort', abort, { once: true })
  try {
    image.src = url
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 40_000_000) {
      throw new Error('Invalid dimensions')
    }
    return { file, image, fromFiles }
  } finally {
    URL.revokeObjectURL(url)
    signal.removeEventListener('abort', abort)
  }
}

function Preview({ pixels, project }: { pixels: number[]; project: Project }) {
  return <div className="art-preview">
    <Artwork pixels={pixels} width={project.cols * 3} colors={colorsFor(project)} />
    <span>{project.cols} × {project.rows} · {project.cols * 3} × {project.rows * 3} px</span>
  </div>
}

function Adjust({ project, create, close, source, change }: Props & { source: Source; change: () => void }) {
  const t = useText()
  const signal = useLifetime()
  const [options, set] = useState(defaults)
  const [upload, setUpload] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const { file, image } = source
  const pixels = useMemo(() => convert(image, project.cols, project.rows, options, colorsFor(project)), [image, project, options])
  const [name, setName] = useState(() => projectName(file.name.replace(/\.[^.]*$/, ''), t.untitled))
  const busy = upload === 'saving'
  async function uploadSource() {
    setUpload('saving')
    try {
      await saveFile(file, file.name, signal)
      setUpload('saved')
    } catch {
      if (!signal.aborted) setUpload('error')
    }
  }
  return <Dialog title={t.adjust} onCancel={close} size="lg" busy={busy} footer={<>
    <Button variant="quiet" onClick={() => set(defaults)} disabled={busy}>{t.reset}</Button>
    <Button onClick={change} disabled={busy}>{t.change}</Button>
    <Button variant="primary" disabled={busy} onClick={() => create({
      ...project, name: projectName(name, t.untitled), pixels, template: undefined, completed: [],
    })}>{t.useImage}</Button>
  </>}>
    <div className="adjust" data-guide="adjust">
      <div className="stack">
        <Preview pixels={pixels} project={project} />
        {!source.fromFiles && <Button loading={busy} disabled={upload === 'saved'} onClick={uploadSource}>
          <Upload />{upload === 'saved' ? t.fileSaved : t.saveSource}
        </Button>}
        {upload === 'error' && <Notice tone="error">{t.fileFailed}</Notice>}
      </div>
      <div className="stack">
        <Field label={t.name}>
          <Input value={name} maxLength={50} placeholder={t.untitled} onChange={event => setName(event.target.value)} />
        </Field>
        <SegmentedControl variant="settings" aria-label={t.position} value={options.fit}
          options={[{ value: 'cover', label: t.cover }, { value: 'contain', label: t.contain }]}
          onChange={fit => set({ ...options, fit, zoom: 100 })} />
        {([['zoom', 100, 350], ['x', 0, 100], ['y', 0, 100], ['brightness', -60, 60], ['contrast', -80, 120]] as const)
          .map(([key, min, max]) => <label key={key} className="adjust-range">
            <span className="row">{t[key]}<b>{options[key]}{key === 'zoom' ? '%' : ''}</b></span>
            <Range min={min} max={max} value={options[key]} onValueChange={value => set({ ...options, [key]: value })} />
          </label>)}
        <Switch checked={options.dither} onCheckedChange={dither => set({ ...options, dither })}>{t.dither}</Switch>
      </div>
    </div>
  </Dialog>
}

export function ImportDialog({ file, json, ...props }: Props & { file: File | null; json: boolean }) {
  const t = useText()
  const signal = useLifetime()
  const input = useRef<HTMLInputElement>(null)
  const [source, setSource] = useState<Source>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function open(local?: File) {
    setError('')
    setBusy(true)
    try {
      const chosen = local ?? await pickFile(!json, signal)
      if (!chosen) return
      if (json) {
        if (chosen.size > jsonLimit || !/\.json$/i.test(chosen.name)) throw new Error('Invalid project file')
        const project = parseProject(await chosen.text(), t.untitled)
        if (!signal.aborted) props.create(project)
      } else {
        const decoded = await decodeImage(chosen, !local, signal)
        if (!signal.aborted) setSource(decoded)
      }
    } catch {
      if (!signal.aborted) setError(local ? (json ? t.invalidProject : t.invalidImage) : t.pickFailed)
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  useEffect(() => {
    if (file) void open(file)
  }, [file])
  if (source) return <Adjust {...props} source={source} change={() => setSource(undefined)} />
  return <Dialog title={json ? t.importProject : t.upload} onCancel={props.close}>
    <div className="stack" data-guide="import" onDragOver={e => e.preventDefault()} onDrop={e => {
      e.preventDefault()
      if (!busy && e.dataTransfer.files[0]) void open(e.dataTransfer.files[0])
    }}>
      <Button className="dropzone" loading={busy} onClick={() => input.current?.click()}>
        {json ? <FileJson /> : <ImageUp />}
        <strong>{json ? t.localFile : t.dropImage}</strong>
        <span>{json ? 'JSON · 2 MB' : 'PNG / JPG / WebP · 20 MB'}</span>
      </Button>
      <input ref={input} hidden type="file" accept={json ? '.json' : 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif'}
        onChange={e => {
          const next = e.currentTarget.files?.[0]
          if (next) void open(next)
          e.currentTarget.value = ''
        }} />
      <Button disabled={busy} onClick={() => void open()}><FolderOpen />{t.fromFiles}</Button>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  </Dialog>
}

interface Model { id: string; name: string; imageEnabled: boolean }
interface Catalog { models: Model[]; imageEnabled: boolean; defaultModelId: string }

export function GenerateDialog(props: Props) {
  const { project, create, close } = props
  const t = useText()
  const signal = useLifetime()
  const [models, setModels] = useState<Model[]>()
  const [modelId, setModel] = useState('')
  const [mode, setMode] = useState<'cloud' | 'local'>('cloud')
  const [prompt, setPrompt] = useState('')
  const [pending, setPending] = useState(false)
  const [source, setSource] = useState<Source>()
  const [pixels, setPixels] = useState<number[]>()
  const [error, setError] = useState<ReturnType<typeof generationError> | 'generationDecode'>()
  const cloud = mode === 'cloud'
  useEffect(() => {
    platform<Catalog>('ai.models', 'list', {}, signal).then(catalog => {
      const available = catalog.imageEnabled ? catalog.models.filter(model => model.imageEnabled) : []
      setModels(available)
      setModel((available.find(model => model.id === catalog.defaultModelId) ?? available[0])?.id ?? '')
    }).catch(() => { if (!signal.aborted) setModels([]) })
  }, [signal])

  function update(text: string) {
    setPrompt(text)
    setPixels(undefined)
    setError(undefined)
  }
  async function generate() {
    setError(undefined)
    if (!cloud) {
      setPixels(landscape(prompt, Math.floor(Math.random() * 0xffffffff), project.cols, project.rows))
      return
    }
    setPending(true)
    let received = false
    try {
      const result = await platform<{ dataBase64: string; mediaType: string }>('ai.image', 'generate', {
        modelId,
        size: 'auto',
        quality: 'medium',
        prompt: `Create flat pixel art for a ${project.cols}:${project.rows} mosaic. Use six colors: ${colorsFor(project).join(', ')}. ` +
          `Bold shapes and clear silhouettes. Fill the frame. No text, gradients, grids or rendered cubes. Subject: ${prompt.trim()}`,
      }, signal, generationTimeoutMs)
      if (signal.aborted) return
      received = true
      if (!result.dataBase64 || result.mediaType !== 'image/png') throw new Error('Missing PNG')
      const file = new File([decodeBytes(result.dataBase64)], `${t.generate}.png`, { type: 'image/png' })
      const decoded = await decodeImage(file, false, signal)
      if (!signal.aborted) setSource(decoded)
    } catch (reason) {
      if (!signal.aborted) setError(received ? 'generationDecode' : generationError(reason))
    } finally {
      if (!signal.aborted) setPending(false)
    }
  }
  if (source) return <Adjust {...props} source={source} change={() => setSource(undefined)} />
  return <Dialog title={t.generate} onCancel={close} footer={<>
    <Button onClick={close}>{t.cancel}</Button>
    <Button variant={pixels ? 'default' : 'primary'} loading={pending} disabled={!prompt.trim() || (cloud && !modelId)} onClick={generate}>
      {pending ? t.generating : pixels ? t.redraw : <><Sparkles />{t.draw}</>}
    </Button>
    {pixels && <Button variant="primary" onClick={() => create({
      ...project, pixels, name: projectName(prompt, t.untitled), template: undefined, completed: [],
    })}>{t.useImage}</Button>}
  </>}>
    <div className="stack" data-guide="generate">
      <SegmentedControl variant="settings" aria-label={t.generator} value={mode} disabled={pending}
        options={[{ value: 'cloud', label: t.cloud }, { value: 'local', label: t.local }]}
        onChange={value => { setMode(value); update(prompt) }} />
      {cloud && !models && <span role="status">{t.loadingModels}</span>}
      {cloud && models?.length === 0 && <Notice tone="warning">{t.unavailable}</Notice>}
      {cloud && !!models?.length && <Field label={t.model}>
        <Select value={modelId} disabled={pending} onChange={event => {
          setModel(event.target.value)
          setError(undefined)
        }}>
          {models.map(model => <option key={model.id} value={model.id}>{model.name}</option>)}
        </Select>
      </Field>}
      <Field label={t.prompt} tip={cloud ? t.promptTip : t.promptLocal}>
        <Textarea rows={3} maxLength={600} value={prompt} disabled={pending}
          placeholder={cloud ? t.promptExample : t.sunset} onChange={event => update(event.target.value)} />
      </Field>
      <div className="buttons">
        {[t.sunset, t.snow, t.forest].map(text => <Button key={text} size="sm" disabled={pending} onClick={() => update(text)}>{text}</Button>)}
      </div>
      {pixels && <Preview project={project} pixels={pixels} />}
      {error && <Notice tone="error">{t[error]}</Notice>}
    </div>
  </Dialog>
}
