import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AppCardGrid, AppIcon, Button, Icon, Wallpaper, type IconName } from '@xyzos/desk-ui';
import {
  categoryLabels,
  fetchApp,
  fetchIndex,
  listedApps,
  resolveAsset,
  storeAddress,
  worksWithAgents,
  type AppDetail,
  type IndexEntry,
} from '../api';
import { HeroStage, MotionToggle, stageDelay, stageSteps } from '../components/HeroStage';
import { StoreAppCard } from '../components/StoreAppCard';
import { useStoreToast } from '../components/ToastContext';
import { href, navigate } from '../router';
import { systemLink, systemName } from '../site';
import { useData } from '../useData';

const facts: { icon: IconName; title: string; text: string }[] = [
  { icon: 'code-xml', title: '源码公开', text: '每个应用都能看到源码，新版本改了什么也查得到。' },
  { icon: 'shield-check', title: '装前核对', text: '系统安装前会核对签名和文件，被改动过的安装包装不上。' },
  { icon: 'key-round', title: '权限写明', text: '会读写哪些数据、访问哪些网站，安装前都列出来。' },
  { icon: 'globe', title: '可以自建', text: '整个商店就是一个静态网站，团队也能搭一个自己的。' },
];

const buildSteps = ['编写应用', '本地校验', '提交 PR', '合并发布'];

/** 首屏展示的应用：每个分类轮流取一个，避免整屏都是同一类。 */
function pickStageApps(apps: IndexEntry[], count: number) {
  const groups = new Map<string, IndexEntry[]>();
  for (const app of apps) groups.set(app.category, [...(groups.get(app.category) ?? []), app]);
  const picked: IndexEntry[] = [];
  for (let round = 0; picked.length < Math.min(count, apps.length); round += 1) {
    for (const group of groups.values()) {
      const app = group[round];
      if (app && picked.length < count) picked.push(app);
    }
  }
  return picked;
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** 首屏离开视野、切到后台、手动暂停或系统要求减少动态效果时停止播放。 */
function useHeroMotion() {
  const ref = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(reducedMotion.matches);
  useEffect(() => {
    const update = () => setReduced(reducedMotion.matches);
    reducedMotion.addEventListener('change', update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? false), { threshold: 0.1 });
    if (ref.current) observer.observe(ref.current);
    return () => {
      reducedMotion.removeEventListener('change', update);
      observer.disconnect();
    };
  }, []);
  return { ref, paused, setPaused, reduced, playing: !paused && !reduced && visible };
}

function Hero({ apps }: { apps: IndexEntry[] }) {
  const { ref, paused, setPaused, reduced, playing } = useHeroMotion();
  const [step, setStep] = useState(0);
  const [query, setQuery] = useState('');
  const stageApps = useMemo(() => pickStageApps(apps, 6), [apps]);
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const app of apps) counts.set(app.category, (counts.get(app.category) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [apps]);

  useEffect(() => {
    if (!playing || stageApps.length === 0) return;
    const timer = window.setTimeout(() => setStep((value) => (value + 1) % stageSteps), stageDelay(step));
    return () => window.clearTimeout(timer);
  }, [playing, stageApps.length, step]);

  const search = (event: FormEvent) => {
    event.preventDefault();
    navigate({ name: 'apps', query: query.trim() || undefined });
  };

  return (
    <section className="store-hero" ref={ref} data-wallpaper-scope="" aria-labelledby="store-hero-title">
      <div className="store-hero-backdrop" aria-hidden="true">
        <Wallpaper name="aquarium" motion={playing} />
      </div>
      <div className="store-hero-copy">
        <h1 id="store-hero-title">
          给你的桌面，<em>装上新应用</em>
        </h1>
        <p>动态壁纸、效率工具、服务器管理，挑好就能装。</p>
        <form className="store-hero-search" role="search" onSubmit={search}>
          <Icon name="search" size={18} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder="试试 壁纸、音乐、Docker"
            aria-label="搜索应用"
          />
          <button type="submit">搜索</button>
        </form>
        {categories.length > 0 && (
          <nav className="store-hero-categories" aria-label="按分类浏览">
            <a href={href({ name: 'apps' })}>
              全部 <span>{apps.length}</span>
            </a>
            {categories.map(([category, count]) => (
              <a key={category} href={href({ name: 'apps', category })}>
                {categoryLabels[category] ?? category} <span>{count}</span>
              </a>
            ))}
          </nav>
        )}
      </div>
      {stageApps.length > 0 && <HeroStage apps={stageApps} step={reduced ? stageSteps - 1 : step} animated={playing} />}
      {!reduced && <MotionToggle paused={paused} onToggle={() => setPaused(!paused)} />}
    </section>
  );
}

/** 按文件名区分昼夜截图；没有区分时两种主题都用第一张。 */
function themedShots(shots: string[]) {
  const light = shots.find((shot) => /light|day|grassland/.test(shot)) ?? shots[0];
  const dark = shots.find((shot) => /dark|night|galaxy/.test(shot)) ?? shots[1] ?? light;
  return { light, dark };
}

function WallpaperTiles({ apps }: { apps: AppDetail[] }) {
  return (
    <ul className="store-walls">
      {apps.map((app) => {
        const { light, dark } = themedShots(app.screenshots);
        return (
          <li key={app.slug}>
            <a href={href({ name: 'app', slug: app.slug })}>
              {light && <img className="is-light" src={resolveAsset(light)} alt="" loading="lazy" />}
              {dark && <img className="is-dark" src={resolveAsset(dark)} alt="" loading="lazy" />}
              <span className="store-wall-copy">
                <strong>{app.name}</strong>
                <span>{app.summary}</span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function AgentTiles({ apps }: { apps: AppDetail[] }) {
  return (
    <ul className="store-agent-apps">
      {apps.map((app) => {
        const latest = app.versions.find((version) => version.version === app.latestVersion) ?? app.versions[0];
        const tools = latest?.permissions.mcp?.tools ?? [];
        const skills = latest?.permissions.skills ?? [];
        return (
          <li key={app.slug}>
            <a href={href({ name: 'app', slug: app.slug })}>
              <span className="store-agent-head">
                <AppIcon image={resolveAsset(app.icon) || undefined} glyph={app.name.slice(0, 1)} size={48} />
                <span>
                  <strong>{app.name}</strong>
                  <small>
                    {[tools.length > 0 && `${tools.length} 个工具`, skills.length > 0 && `${skills.length} 个技能`]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
              </span>
              <span className="store-agent-tools">
                {tools.slice(0, 5).map((tool) => (
                  <span key={tool.name}>{tool.title}</span>
                ))}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function useApps(slugs: string[]) {
  const state = useData(() => Promise.all(slugs.map(fetchApp)), slugs.join());
  return state.status === 'ready' ? state.data : [];
}

export function Home() {
  const index = useData(fetchIndex, 'index');
  const { copyText } = useStoreToast();
  const address = storeAddress();
  const apps = useMemo(() => (index.status === 'ready' ? listedApps(index.data) : []), [index]);
  const wallpapers = useApps(apps.filter((app) => app.category === 'wallpapers').slice(0, 4).map((app) => app.slug));
  const agentApps = useApps(
    apps
      .filter((app) => worksWithAgents(app) && app.components?.includes('ui') && !app.components.includes('docker'))
      .slice(0, 3)
      .map((app) => app.slug),
  );
  const walls = wallpapers.filter((app) => app.screenshots.length > 0);
  const recent = apps.filter((app) => app.category !== 'wallpapers').slice(0, 6);

  return (
    <>
      <Hero apps={apps} />

      {index.status === 'error' && <p className="store-shell store-muted">应用列表读取失败：{index.message}</p>}

      {recent.length > 0 && (
        <section className="store-band store-shell" aria-labelledby="store-recent">
          <header>
            <h2 id="store-recent">
              最近<em>更新</em>
            </h2>
            <a className="store-inline-link" href={href({ name: 'apps' })}>
              <span>全部 {apps.length} 个应用</span>
              <Icon name="chevron-right" size={15} />
            </a>
          </header>
          <AppCardGrid aria-label="最近更新的应用" className="store-card-grid">
            {recent.map((app) => (
              <StoreAppCard key={app.slug} app={app} headingLevel={3} />
            ))}
          </AppCardGrid>
        </section>
      )}

      {walls.length > 0 && (
        <section className="store-band store-shell" aria-labelledby="store-walls">
          <header>
            <h2 id="store-walls">
              换张会动的<em>壁纸</em>
            </h2>
            <a className="store-inline-link" href={href({ name: 'apps', category: 'wallpapers' })}>
              <span>全部壁纸</span>
              <Icon name="chevron-right" size={15} />
            </a>
          </header>
          <WallpaperTiles apps={walls} />
        </section>
      )}

      {agentApps.length > 0 && (
        <section className="store-band store-shell" aria-labelledby="store-agents">
          <header>
            <div>
              <h2 id="store-agents">
                智能体<em>也能用</em>
              </h2>
              <p>这些应用自带工具，授权后智能体就能在里面替你操作。</p>
            </div>
          </header>
          <AgentTiles apps={agentApps} />
        </section>
      )}

      <section className="store-band store-shell" aria-labelledby="store-facts">
        <header>
          <h2 id="store-facts">
            装之前，<em>看得明白</em>
          </h2>
          <a className="store-inline-link" href={href({ name: 'docs', section: 'site', page: 'permissions-and-security' })}>
            <span>权限与安全</span>
            <Icon name="chevron-right" size={15} />
          </a>
        </header>
        <ul className="store-facts">
          {facts.map((fact) => (
            <li key={fact.title}>
              <Icon name={fact.icon} size={20} />
              <h3>{fact.title}</h3>
              <p>{fact.text}</p>
            </li>
          ))}
        </ul>
        <div className="store-guides">
          <div className="store-panel">
            <h3>在系统里添加这个商店</h3>
            <p>系统里没有它时，管理员打开「应用管理 → 商店源」，粘贴地址并核对公钥指纹。</p>
            <div className="store-address-bar">
              <code>{address}</code>
              <button type="button" className="store-copy-link" onClick={() => void copyText(address, '商店地址已复制').catch(() => {})}>
                <Icon name="copy" size={14} />
                <span>复制地址</span>
              </button>
            </div>
            <div className="store-panel-foot">
              <a className="store-inline-link" href={href({ name: 'docs', section: 'site', page: 'install-in-xyzos' })}>
                <span>完整安装说明</span>
                <Icon name="chevron-right" size={15} />
              </a>
            </div>
          </div>
          <div className="store-panel">
            <h3>做一个自己的应用</h3>
            <p>装上开发 Skill，让智能体帮你写应用、查清单、打安装包。</p>
            <ol className="store-steps-mini">
              {buildSteps.map((step, at) => (
                <li key={step}>
                  <span className="store-step-num">{at + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <div className="store-panel-foot">
              <a className="store-inline-link" href={href({ name: 'docs', section: 'develop', page: 'quick-start' })}>
                <span>快速开始</span>
                <Icon name="chevron-right" size={15} />
              </a>
              <a className="store-inline-link" href={href({ name: 'docs', section: 'develop', page: 'development-skill' })}>
                <span>安装开发 Skill</span>
                <Icon name="chevron-right" size={15} />
              </a>
            </div>
          </div>
        </div>
      </section>

      {systemLink() && (
        <section className="store-shell store-system" aria-labelledby="store-system">
          <div>
            <h2 id="store-system">还没有 {systemName}？</h2>
            <p>商店里的应用装在 {systemName} 里使用。它部署在自己的服务器上，支持 Docker、Linux 和 Windows。</p>
          </div>
          <div className="store-system-actions">
            <Button variant="primary" icon="external-link" onClick={() => window.open(systemLink(), '_blank', 'noopener')}>
              去官网看看
            </Button>
            <a className="store-inline-link" href={systemLink('docs/first-setup.html')} target="_blank" rel="noopener noreferrer">
              <span>安装系统</span>
              <Icon name="chevron-right" size={15} />
            </a>
          </div>
        </section>
      )}
    </>
  );
}
