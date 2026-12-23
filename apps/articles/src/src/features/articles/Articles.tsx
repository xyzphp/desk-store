import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button, Drawer, IconButton, Toolbar, ToolbarActions, useMessages } from '@xyzos/desk-ui';
import { ArticleEditor } from './ArticleEditor';
import { ArticleGuide } from './ArticleGuide';
import { ArticleLibrary } from './ArticleLibrary';
import { ArticleSidebar } from './ArticleSidebar';
import { ArticleSiteSettings } from './ArticleSiteSettings';
import { useArticles } from './useArticles';
import { articleMessages } from './locale';
import './articles.css';
import './markdown-editor.css';

interface ActiveResize {
  side: 'sidebar' | 'library';
  pointerId: number;
  startX: number;
  startWidth: number;
}

export default function Articles() {
  const state = useArticles();
  const t = useMessages(articleMessages);
  const [activeResize, setActiveResize] = useState<ActiveResize | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const [compactPanel, setCompactPanel] = useState<'navigation' | 'library' | null>(null);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const update = (width: number) => {
      if (width <= 0) return;
      const next = width <= 1050;
      setCompact(next);
      if (!next) setCompactPanel(null);
    };
    update(element.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => update(entries[0]?.contentRect.width ?? element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const navigationState: typeof state = {
    ...state,
    libraryCollapsed: false,
    setLibraryCollapsed: () => setCompactPanel(null),
    setFilter: (filter) => {
      state.setFilter(filter);
      setCompactPanel('library');
    },
    selectArticle: async (id) => {
      if (state.siteOpen && !(await state.closeSite())) return;
      await state.selectArticle(id);
      setCompactPanel(null);
    },
    createDraft: async () => {
      if (state.siteOpen && !(await state.closeSite())) return;
      await state.createDraft();
      setCompactPanel(null);
    },
    openSite: async (tab) => {
      await state.openSite(tab);
      setCompactPanel(null);
    },
  };

  const startResize = (side: ActiveResize['side'], event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    setActiveResize({
      side,
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: side === 'sidebar' ? state.sidebarWidth : state.libraryWidth,
    });
    event.currentTarget.classList.add('is-dragging');
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveResize = (event: PointerEvent<HTMLDivElement>) => {
    const active = activeResize;
    if (!active || active.pointerId !== event.pointerId) return;
    const width = event.currentTarget.parentElement?.clientWidth ?? window.innerWidth;
    if (active.side === 'sidebar') {
      const otherWidth = state.libraryCollapsed ? 0 : state.libraryWidth;
      state.setSidebarWidth(
        Math.max(150, Math.min(420, width - otherWidth - 840, active.startWidth + event.clientX - active.startX)),
      );
    } else {
      state.setLibraryWidth(
        Math.max(
          200,
          Math.min(520, width - state.sidebarWidth - 840, active.startWidth + event.clientX - active.startX),
        ),
      );
    }
  };
  const stopResize = (event: PointerEvent<HTMLDivElement>) => {
    if (!activeResize || activeResize.pointerId !== event.pointerId) return;
    setActiveResize(null);
    event.currentTarget.classList.remove('is-dragging');
  };
  const resizeProps = (side: ActiveResize['side']) => ({
    role: 'separator' as const,
    'aria-orientation': 'vertical' as const,
    tabIndex: 0,
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => startResize(side, event),
    onPointerMove: moveResize,
    onPointerUp: stopResize,
    onPointerCancel: stopResize,
    onDoubleClick: () => (side === 'sidebar' ? state.setSidebarWidth(248) : state.setLibraryWidth(292)),
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      const delta = event.shiftKey ? 40 : 12;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const sign = event.key === 'ArrowRight' ? 1 : -1;
      if (side === 'sidebar') state.setSidebarWidth((value) => Math.max(150, Math.min(420, value + sign * delta)));
      else state.setLibraryWidth((value) => Math.max(200, Math.min(520, value + sign * delta)));
    },
  });

  return (
    <div
      ref={root}
      className={`ar-app${compact ? ' is-compact' : ''}${state.libraryCollapsed ? ' is-library-collapsed is-focus-mode' : ''}${state.siteOpen ? ' is-site' : ''}`}
    >
      {!compact && (
        <>
          <ArticleSidebar state={state} />
          <div
            className="ar-sidebar-resizer"
            data-ar-sidebar-resizer
            aria-label={t.app.sidebarResizeAria}
            aria-valuemin={150}
            aria-valuemax={420}
            aria-valuenow={state.sidebarWidth}
            title={t.app.sidebarResizeTitle}
            {...resizeProps('sidebar')}
          />
          <ArticleLibrary state={state} />
          <div
            className="ar-library-resizer"
            data-ar-library-resizer
            aria-label={t.app.libraryResizeAria}
            aria-valuemin={200}
            aria-valuemax={520}
            aria-valuenow={state.libraryWidth}
            title={t.app.libraryResizeTitle}
            hidden={state.libraryCollapsed || state.siteOpen}
            {...resizeProps('library')}
          />
        </>
      )}
      <main className="ar-main">
        {compact && (
          <Toolbar>
            <ToolbarActions>
              <Button icon="panel-left-open" onClick={() => setCompactPanel('navigation')}>
                {t.app.navigation}
              </Button>
              <Button icon="list" onClick={() => setCompactPanel('library')}>
                {t.app.articleList}
              </Button>
              <IconButton
                variant="quiet"
                icon="plus"
                label={t.editor.newArticle}
                data-ar-new
                disabled={state.busy} onClick={() => void navigationState.createDraft()}
              />
            </ToolbarActions>
          </Toolbar>
        )}
        <div
          className={`ar-status${state.error ? ' is-error' : ''}`}
          data-ar-status
          role={state.error ? 'alert' : 'status'}
          aria-live="polite"
        >
          {state.error || state.status}
        </div>
        <div className="ar-editor-host" data-ar-editor>
          {state.siteOpen ? <ArticleSiteSettings state={state} /> : <ArticleEditor state={state} />}
        </div>
      </main>
      <Drawer
        key={compactPanel}
        open={compact && compactPanel !== null}
        title={compactPanel === 'navigation' ? t.app.navigation : t.app.articleList}
        placement="left"
        size="sm"
        className="ar-navigation-drawer"
        onCancel={() => setCompactPanel(null)}
      >
        <div className="ar-navigation-content">
          {compactPanel === 'navigation' && <ArticleSidebar state={navigationState} fluid />}
          {compactPanel === 'library' && <ArticleLibrary state={navigationState} fluid />}
        </div>
      </Drawer>
      <ArticleGuide />
    </div>
  );
}
