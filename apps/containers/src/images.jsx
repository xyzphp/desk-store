import { useCallback, useEffect, useState } from 'react';
import {
  Button, CodeBlock, Drawer, EmptyState, Field, HelpTip, Input, Modal, Notice, Property, PropertySheet, SearchField, Select, Stack, Table, Tag, Text,
} from '@xyzos/desk-ui';
import { confirm, engine, toast } from './bridge.js';
import { formatBytes, formatTime, imageLabel, shortId } from './format.js';
import { useAction, useLoad } from './hooks.js';
import { Fact, Facts, LoadState, PageHeader } from './shared.jsx';

function imageName(image) {
  return image.tags?.[0] || image.digests?.[0]?.split('@')[0] || shortId(image.id.replace(/^sha256:/, ''));
}

/** 弹层标题与列表里的短名：去掉 docker.io/ 前缀和摘要，保留标签；完整引用在详情和悬停提示里。 */
function imageTitle(image) {
  const name = imageName(image);
  return imageLabel(name).replace(/@sha256:[a-f0-9]+$/, '') || name;
}

/** 层历史里旧构建器的「/bin/sh -c #(nop)」前缀没有信息量，去掉。 */
function layerCommand(createdBy) {
  return String(createdBy || '').replace(/^\/bin\/sh -c #\(nop\)\s*/, '');
}

export function Images({ text, host, onJob, platformName }) {
  const t = text.images;
  const list = useLoad(() => engine('GET', 'images', { host }), host, 30_000);
  const [query, setQuery] = useState('');
  const [pull, setPull] = useState(false);
  const [detail, setDetail] = useState(null);
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  const needle = query.trim().toLowerCase();
  const rows = (list.data?.images ?? []).filter((image) => !needle || imageName(image).toLowerCase().includes(needle) || image.id.includes(needle));

  const prune = () => run(async () => {
    const preview = await engine('GET', 'images/prune', { host });
    if (!preview.count) {
      toast(t.pruneNone, 'info');
      return;
    }
    if (!(await confirm({ title: t.pruneTitle(preview.count), message: t.pruneMessage(formatBytes(preview.size)), okText: text.delete, danger: true }))) return;
    const result = await engine('POST', 'images/prune', { host, body: {} });
    toast(t.pruned(formatBytes(result.reclaimed)));
    list.reload();
  });
  const remove = (image) => run(async () => {
    if (!(await confirm({ title: t.removeTitle(imageName(image)), message: t.removeMessage, okText: text.delete, danger: true }))) return;
    await engine('DELETE', `images/${image.id}`, { host });
    toast(t.removed);
    list.reload();
  });
  const open = (image) => run(async () => {
    const result = await engine('GET', `images/${image.id}`, { host });
    setDetail(result.image);
  });

  return (
    <div className="cm-page">
      <PageHeader title={text.sections.images}>
        <Button size="sm" variant="primary" icon="download" onClick={() => setPull(true)}>{t.pull}</Button>
        <Button size="sm" icon="trash-2" disabled={busy} onClick={prune}>{t.prune}</Button>
      </PageHeader>
      <div className="cm-list-tools"><SearchField placeholder={t.repoTag} value={query} onChange={(event) => setQuery(event.target.value.slice(0, 120))} /></div>
      <div className="cm-scroll cm-pad">
        {!list.data ? <LoadState state={list} text={text} /> : (
          <div className="cm-table-card">
            <Table caption={text.sections.images} rows={rows} rowKey={(image) => image.id} onRowSelect={open} minWidth="640px" empty={<EmptyState compact>{t.empty}</EmptyState>}
              columns={[
                { key: 'name', header: t.repoTag, render: (image) => (
                  <span className="cm-row">
                    <Text title={imageName(image)}>{imageTitle(image)}</Text>
                    {image.dangling ? <Tag tone="muted">{t.dangling}</Tag> : null}
                    {image.protected ? <Tag tone="info" icon="shield-check" title={image.protected}>{text.list.protected}</Tag> : null}
                  </span>
                ) },
                { key: 'size', header: t.size, width: '100px', align: 'end', render: (image) => formatBytes(image.size) },
                { key: 'created', header: t.created, width: '170px', render: (image) => formatTime(image.created) },
                { key: 'containers', header: t.used, width: '96px', align: 'end', render: (image) => (image.containers > 0 ? image.containers : '—') },
                { key: 'actions', header: '', width: '72px', align: 'end', render: (image) => (image.protected || image.containers > 0 ? (
                  image.protected ? <HelpTip text={t.protectedTip} /> : null
                ) : (
                  <Button size="sm" variant="quiet" icon="trash-2" aria-label={text.delete} disabled={busy}
                    onClick={(event) => { event.stopPropagation(); remove(image); }} />
                )) },
              ]} />
          </div>
        )}
      </div>
      <PullDrawer open={pull} text={text} host={host} platformName={platformName} onClose={() => setPull(false)}
        onStarted={() => { setPull(false); onJob(); }} />
      <Modal open={!!detail} title={detail ? imageTitle(detail) : t.detailTitle} size="lg" surface="solid" draggable
        titlebarPlatform={platformName} onCancel={() => setDetail(null)}>
        {detail ? <ImageDetail image={detail} text={text} /> : null}
      </Modal>
    </div>
  );
}

function ImageDetail({ image, text }) {
  const t = text.images;
  const d = text.detail;
  const layers = (image.layers ?? []).map((layer) => `${formatBytes(layer.size).padStart(10)}  ${layerCommand(layer.createdBy)}`).join('\n');
  return (
    <Stack gap="lg">
      <Facts>
        <Fact label={t.imageId} title={image.id}><Text code size="sm">{shortId(image.id.replace(/^sha256:/, ''))}</Text></Fact>
        <Fact label={t.size}>{formatBytes(image.size)}</Fact>
        {image.platform ? <Fact label={t.platform}>{image.platform}</Fact> : null}
        <Fact label={t.created}>{formatTime(image.created)}</Fact>
      </Facts>
      <DetailSection title={t.references}>
        <PropertySheet density="compact">
          <Property label={t.repoTag}><Refs values={image.tags} /></Property>
          <Property label={t.digests}><Refs values={image.digests} /></Property>
        </PropertySheet>
      </DetailSection>
      <DetailSection title={t.runtime}>
        <PropertySheet density="compact">
          {image.entrypoint?.length ? <Property label={d.entrypoint}><Text code>{image.entrypoint.join(' ')}</Text></Property> : null}
          {image.command?.length ? <Property label={d.command}><Text code>{image.command.join(' ')}</Text></Property> : null}
          <Property label={d.user}>{image.user || 'root'}</Property>
          {image.workingDir ? <Property label={d.workdir}><Text code>{image.workingDir}</Text></Property> : null}
          <Property label={t.exposed}><Chips values={image.ports} /></Property>
          <Property label={<span className="cm-title">{d.env}<HelpTip text={d.envTip} /></span>}><Chips values={image.envNames} /></Property>
        </PropertySheet>
      </DetailSection>
      {layers ? <CodeBlock code={layers} variant="inset" maxHeight={280} label={t.history} /> : null}
    </Stack>
  );
}

function DetailSection({ title, children }) {
  return (
    <section className="cm-section">
      <h4 className="cm-section-title">{title}</h4>
      {children}
    </section>
  );
}

/** 完整的镜像引用：等宽小字，每条一行，过长时在任意位置折行。 */
function Refs({ values }) {
  if (!values?.length) return '—';
  return <span className="cm-refs">{values.map((value) => <span key={value} className="cm-ref">{value}</span>)}</span>;
}

function Chips({ values }) {
  if (!values?.length) return '—';
  return <span className="cm-chips">{values.map((value) => <Text key={value} code size="sm">{value}</Text>)}</span>;
}

function PullDrawer({ open, text, host, platformName, onClose, onStarted }) {
  const t = text.images;
  const [image, setImage] = useState('');
  const [registry, setRegistry] = useState('0');
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  const registries = useLoad(() => (open ? engine('GET', 'registries') : Promise.resolve({ registries: [] })), open ? 'open' : 'closed');
  useEffect(() => {
    if (!open) return;
    setImage('');
    setRegistry('0');
    setError('');
  }, [open]);
  const submit = () => run(async () => {
    setError('');
    await engine('POST', 'images/pull', { host, body: { image: image.trim(), registry: Number(registry) || 0 } });
    toast(t.pullStarted);
    onStarted();
  });
  return (
    <Drawer open={open} title={t.pullTitle} busy={busy} onCancel={onClose} size="sm" titlebarPlatform={platformName}
      footer={<><Button onClick={onClose}>{text.cancel}</Button><Button variant="primary" loading={busy} disabled={!image.trim()} onClick={submit}>{t.pull}</Button></>}>
      <form className="cm-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <Stack gap="md">
          <Field label={t.pullImage} required>
            <Input value={image} placeholder={t.pullPlaceholder} maxLength={256} autoFocus onChange={(event) => setImage(event.target.value)} />
          </Field>
          <Field label={text.createForm.registry}>
            <Select value={registry} onChange={(event) => setRegistry(event.target.value)}>
              <option value="0">{text.createForm.registryAuto}</option>
              {(registries.data?.registries ?? []).map((r) => <option key={r.id} value={String(r.id)}>{r.address}</option>)}
            </Select>
          </Field>
          {error ? <Notice tone="error">{error}</Notice> : null}
        </Stack>
      </form>
    </Drawer>
  );
}
