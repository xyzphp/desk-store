import { AppIcon, Icon } from '@xyzos/desk-ui';
import { resolveAsset, type IndexEntry } from '../api';
import { href } from '../router';
import { BrandLogo } from './BrandLogo';

/** 程序坞里放几个应用，看得出装好以后的样子。 */
const docked = 4;

function StageIcon({ app }: { app: IndexEntry }) {
  return <AppIcon image={resolveAsset(app.icon) || undefined} glyph={app.name.slice(0, 1)} size={46} />;
}

/** 首屏的商店窗口：列出几个真实应用，点击打开详情。 */
export function HeroStage({ apps }: { apps: IndexEntry[] }) {
  return (
    <div className="store-stage">
      <div className="store-stage-window">
        <div className="store-stage-bar" aria-hidden="true">
          <i />
          <strong>应用商店</strong>
        </div>
        <ul className="store-stage-apps" aria-label="商店里的部分应用">
          {apps.map((app) => (
            <li key={app.slug}>
              <a href={href({ name: 'app', slug: app.slug })}>
                <span className="store-stage-icon">
                  <StageIcon app={app} />
                </span>
                <span className="store-stage-name">
                  <strong>{app.name}</strong>
                  <small>{app.summary}</small>
                </span>
                <span className="store-stage-get" aria-hidden="true">
                  查看
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div className="store-stage-dock" aria-hidden="true">
        <span className="store-stage-slot">
          <BrandLogo size={46} />
        </span>
        <i />
        {apps.slice(0, docked).map((app) => (
          <span key={app.slug} className="store-stage-slot">
            <StageIcon app={app} />
          </span>
        ))}
      </div>
    </div>
  );
}

export function MotionToggle({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="store-motion" aria-label={paused ? '继续播放动画' : '暂停动画'} onClick={onToggle}>
      <Icon name={paused ? 'play' : 'pause'} size={15} />
    </button>
  );
}
