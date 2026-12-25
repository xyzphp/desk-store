import { type ReactNode, useEffect, useState } from 'react';
import { Icon, Workspace } from '@xyzos/desk-ui';
import { href, type Route } from '../router';
import { componentsURL, repositoryURL, systemLink, systemName } from '../site';
import { setTheme, useTheme } from '../theme';
import { BrandLogo, GitHubMark, MenuMark } from './BrandLogo';
import { StoreToastProvider } from './ToastContext';

const skillRoute: Route = { name: 'docs', section: 'develop', page: 'development-skill' };

const links: { label: string; route: Route; match: (route: Route) => boolean }[] = [
  { label: '应用', route: { name: 'apps' }, match: (route) => route.name === 'apps' || route.name === 'app' },
  {
    label: '文档', route: { name: 'docs', section: 'site', page: 'overview' },
    match: (route) => route.name === 'docs' && route.page !== 'development-skill',
  },
  {
    label: '开发 Skill', route: skillRoute,
    match: (route) => route.name === 'docs' && route.section === 'develop' && route.page === 'development-skill',
  },
];

const footerLinks: { title: string; items: { label: string; to: string }[] }[] = [
  {
    title: '找应用',
    items: [
      { label: '全部应用', to: href({ name: 'apps' }) },
      { label: '安装与更新', to: href({ name: 'docs', section: 'site', page: 'install-in-xyzos' }) },
      { label: '权限与安全', to: href({ name: 'docs', section: 'site', page: 'permissions-and-security' }) },
      { label: '常见问题', to: href({ name: 'docs', section: 'site', page: 'faq' }) },
    ],
  },
  {
    title: '做应用',
    items: [
      { label: '快速开始', to: href({ name: 'docs', section: 'develop', page: 'quick-start' }) },
      { label: '开发 Skill', to: href(skillRoute) },
      { label: '提交应用', to: href({ name: 'docs', section: 'site', page: 'submit' }) },
      { label: '自建商店', to: href({ name: 'docs', section: 'self-host', page: 'fork' }) },
    ],
  },
  ...(systemLink()
    ? [{
        title: systemName,
        items: [
          { label: `${systemName} 官网`, to: systemLink() },
          { label: '安装系统', to: systemLink('docs/first-setup.html') },
          { label: '使用指南', to: systemLink('docs/index.html') },
          { label: '更新日志', to: systemLink('changelog/index.html') },
          { label: '用户协议', to: systemLink('legal/terms.html') },
          { label: '隐私说明', to: systemLink('legal/privacy.html') },
        ],
      }]
    : []),
];

const external = { target: '_blank', rel: 'noopener noreferrer' };

function Brand() {
  return (
    <a className="store-brand" href={href({ name: 'home' })} aria-label="Desk Store 首页">
      <BrandLogo size={32} />
      <span>Desk Store</span>
    </a>
  );
}

export function Layout({ route, children }: { route: Route; children: ReactNode }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 12);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  useEffect(() => setOpen(false), [route]);

  return (
    <StoreToastProvider>
      <Workspace className="store-page">
        <header className="store-header" data-over={route.name === 'home' && !scrolled && !open ? '' : undefined}>
          <div className="store-header-inner">
            <Brand />
            <nav className="store-nav" id="store-nav" aria-label="主导航" data-open={open ? '' : undefined}>
              {links.map((link) => (
                <a key={link.label} href={href(link.route)} aria-current={link.match(route) ? 'page' : undefined}>
                  {link.label}
                </a>
              ))}
              {systemLink() && (
                <a className="store-nav-site" href={systemLink()} {...external}>
                  {systemName} 官网
                  <Icon name="external-link" size={14} />
                </a>
              )}
            </nav>
            <div className="store-header-actions">
              <a className="store-github" href={repositoryURL} aria-label="在 GitHub 查看源码" {...external}>
                <GitHubMark />
                <span>GitHub</span>
              </a>
              <button
                type="button"
                role="switch"
                className="store-theme"
                aria-label="浅色主题"
                aria-checked={theme === 'light'}
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              >
                <Icon name="sun" size={14} />
                <Icon name="moon" size={14} />
              </button>
              <button
                type="button"
                className="store-menu"
                aria-label={open ? '收起导航' : '展开导航'}
                aria-expanded={open}
                aria-controls="store-nav"
                onClick={() => setOpen(!open)}
              >
                <MenuMark open={open} />
              </button>
            </div>
          </div>
        </header>
        <main className="store-main">{children}</main>
        <footer className="store-footer">
          <div className="store-footer-inner">
            <div className="store-footer-brand">
              <Brand />
              <p>给桌面系统用的开源应用商店，应用都公开源码，签名后发布。</p>
              <a className="store-github" href={repositoryURL} {...external}>
                <GitHubMark />
                <span>GitHub</span>
              </a>
            </div>
            <nav className="store-footer-nav" aria-label="页脚导航">
              {footerLinks.map((group) => (
                <div key={group.title}>
                  <h2>{group.title}</h2>
                  <ul>
                    {group.items.map((item) => (
                      <li key={item.label}>
                        <a href={item.to} {...(item.to.startsWith('#') ? {} : external)}>
                          {item.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          </div>
          <div className="store-footer-end">
            <span>Desk Store · MIT 许可证</span>
            <a href={componentsURL} {...external}>
              界面组件 desk-ui
            </a>
          </div>
        </footer>
      </Workspace>
    </StoreToastProvider>
  );
}
