import { useLayoutEffect, useRef } from 'react';
import { AppIcon, Icon } from '@xyzos/desk-ui';
import { resolveAsset, type IndexEntry } from '../api';
import { href } from '../router';
import { BrandLogo } from './BrandLogo';

/** 演示装上几个应用；其余保持「安装」，看得出是可以挑选的。 */
const installs = 4;
export const stageSteps = installs * 2 + 1;

/** 当前步骤停留的时间：偶数步等待下一次点击，奇数步正在安装，最后一步停留更久。 */
export function stageDelay(step: number) {
  if (step === stageSteps - 1) return 4600;
  if (step % 2 === 1) return 1500;
  return step === 0 ? 1600 : 850;
}

/** 首屏的商店窗口：依次安装几个真实应用，图标飞入下方的程序坞。点击应用直接打开详情。 */
export function HeroStage({ apps, step, animated }: { apps: IndexEntry[]; step: number; animated: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const done = Math.floor(step / 2);
  const installing = step % 2 === 1 ? done : -1;
  const docked = apps.slice(0, installs);
  const previous = useRef(done);

  useLayoutEffect(() => {
    const landed = done > previous.current ? done - 1 : -1;
    previous.current = done;
    if (landed < 0 || !animated) return;
    const from = root.current?.querySelector(`[data-tile="${landed}"] .store-stage-icon`)?.getBoundingClientRect();
    const icon = root.current?.querySelector<HTMLElement>(`[data-slot="${landed}"] > *`);
    const to = icon?.getBoundingClientRect();
    if (!from || !icon || !to || to.width === 0) return;
    const x = from.left - to.left;
    const y = from.top - to.top;
    icon.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(${from.width / to.width})`, transformOrigin: '0 0' },
        { transform: `translate(${x * 0.4}px, ${y * 0.55 - 26}px) scale(1.12)`, transformOrigin: '0 0', offset: 0.55 },
        { transform: 'none', transformOrigin: '0 0' },
      ],
      { duration: 760, easing: 'cubic-bezier(.4, 0, .2, 1)' },
    );
  }, [animated, done]);

  return (
    <div className="store-stage" ref={root}>
      <div className="store-stage-window">
        <div className="store-stage-bar" aria-hidden="true">
          <i />
          <strong>应用商店</strong>
        </div>
        <ul className="store-stage-apps" aria-label="商店里的部分应用">
          {apps.map((app, index) => {
            const state = index < done ? 'done' : index === installing ? 'installing' : 'idle';
            return (
              <li key={app.slug} data-tile={index}>
                <a href={href({ name: 'app', slug: app.slug })}>
                  <span className="store-stage-icon">
                    <AppIcon image={resolveAsset(app.icon) || undefined} glyph={app.name.slice(0, 1)} size={46} />
                  </span>
                  <span className="store-stage-name">
                    <strong>{app.name}</strong>
                    <small>{app.summary}</small>
                  </span>
                  <span className="store-stage-get" data-state={state} aria-hidden="true">
                    {state === 'installing' ? (
                      <svg viewBox="0 0 24 24">
                        <circle cx="12" cy="12" r="9" />
                        <circle cx="12" cy="12" r="9" pathLength="1" />
                      </svg>
                    ) : state === 'done' ? (
                      '打开'
                    ) : (
                      '安装'
                    )}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="store-stage-dock" aria-hidden="true">
        <span className="store-stage-slot">
          <BrandLogo size={46} />
        </span>
        <i />
        {docked.map((app, index) => (
          <span key={app.slug} className="store-stage-slot" data-slot={index}>
            {index < done && <AppIcon image={resolveAsset(app.icon) || undefined} glyph={app.name.slice(0, 1)} size={46} />}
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
