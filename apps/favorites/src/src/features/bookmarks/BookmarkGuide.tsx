import { CopyButton, useMessages } from '@xyzos/desk-ui';
import { commonMessages } from '../../shared/i18n/locale';
import { bookmarksMessages } from './locale';

type BrowserGuideKey = 'edge' | 'firefox' | 'chrome' | 'safari' | 'unknown';

interface BrowserProfile {
  test: RegExp;
  name: string;
  address: string;
  key: BrowserGuideKey;
}

const profiles: BrowserProfile[] = [
  {
    test: /Edg(?:A|iOS|e|\/)/i,
    name: 'Microsoft Edge',
    address: 'edge://favorites/',
    key: 'edge',
  },
  {
    test: /Firefox|FxiOS/i,
    name: 'Firefox',
    address: 'about:bookmarks',
    key: 'firefox',
  },
  {
    test: /(?:Chrome|Chromium|CriOS)\//i,
    name: 'Google Chrome',
    address: 'chrome://bookmarks/',
    key: 'chrome',
  },
  {
    test: /Safari\//i,
    name: 'Safari',
    address: '',
    key: 'safari',
  },
];

function detectBrowser(userAgent: string) {
  return profiles.find((profile) => profile.test.test(userAgent)) ?? null;
}

export function BookmarkGuide({ open }: { open: boolean }) {
  const common = useMessages(commonMessages);
  const t = useMessages(bookmarksMessages).guide;
  const detected = detectBrowser(navigator.userAgent || '');
  const browser = {
    name: detected?.name ?? t.unknownName,
    address: detected?.address ?? '',
    text: detected ? t[detected.key] : t.unknown,
  };
  const note = detected ? (detected.key === 'safari' ? t.safari.note : t.noteFallback) : t.unknown.note;
  return (
    <section id="desk-bookmark-migration-guide" className="desk-bookmark-guide" aria-label={t.ariaLabel} hidden={!open}>
      <div className="desk-bookmark-guide-heading">
        <div>
          <strong>{t.title}</strong>
          <span>{browser.text.summary}</span>
        </div>
        <span className="desk-bookmark-guide-format">{browser.name}</span>
      </div>
      <div className="desk-bookmark-guide-location">
        <span>{t.addressLabel}</span>
        <code>{browser.address || t.addressFallback}</code>
        {browser.address && (
          <CopyButton
            text={browser.address}
            onCopy={async (value) => {
              if (!navigator.clipboard?.writeText) throw new Error(t.copyUnsupported);
              await navigator.clipboard.writeText(value);
            }}
            labels={{ copy: t.copyAddress, copying: t.copying, copied: common.copied, failed: t.copyFailed }}
          />
        )}
      </div>
      <div className="desk-bookmark-guide-grid">
        <article className="desk-bookmark-guide-card">
          <span>1</span>
          <div>
            <h3>{t.importToSite}</h3>
            <ol>
              {browser.text.exportSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        </article>
        <article className="desk-bookmark-guide-card">
          <span>2</span>
          <div>
            <h3>{t.exportToBrowser}</h3>
            <ol>
              {browser.text.importSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        </article>
      </div>
      <p className="desk-bookmark-guide-note">{note}</p>
    </section>
  );
}
