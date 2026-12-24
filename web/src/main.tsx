import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// site.css 必须先于组件库引入：它在开头声明层顺序 store-base, ds，让组件库样式盖过站点级元素规则。
import './site.css';
import { Layout } from './components/Layout';
import { AppDetailPage } from './pages/AppDetail';
import { AppList } from './pages/AppList';
import { Docs } from './pages/Docs';
import { Home } from './pages/Home';
import { href, useRoute } from './router';

function App() {
  const route = useRoute();
  let page;
  switch (route.name) {
    case 'home':
      page = <Home />;
      break;
    case 'apps':
      page = <AppList key={route.query ?? ''} category={route.category} search={route.query} />;
      break;
    case 'app':
      page = <AppDetailPage slug={route.slug} />;
      break;
    case 'docs':
      page = <Docs section={route.section} page={route.page} />;
      break;
    default:
      page = (
        <section className="store-section store-section--first store-shell">
          <h1>页面不存在</h1>
          <a href={href({ name: 'home' })}>返回首页</a>
        </section>
      );
  }
  return <Layout route={route}>{page}</Layout>;
}

const root = document.getElementById('root');
if (!root) throw new Error('缺少 #root 挂载点');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
