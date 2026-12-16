const poster = document.querySelector('#poster');
const scenes = [...document.querySelectorAll('[data-scene]')];
const names = { reef: 'Reef', seagrass: 'Seagrass', sunforest: 'Kelp Forest', starlight: 'Starlit Corals' };
for (const button of scenes) button.dataset.title = button.textContent;
const themes = [...document.querySelectorAll('[data-theme]')];
const systemDark = matchMedia('(prefers-color-scheme: dark)');
let theme = systemDark.matches ? 'dark' : 'light';
let selected = 'reef';
let language = navigator.language.startsWith('zh') ? 'zh' : 'en';

function render() {
  const english = language === 'en';
  document.documentElement.lang = english ? 'en' : 'zh-CN';
  document.title = english ? 'Aquarium' : '水族馆';
  document.querySelector('main').setAttribute('aria-label', english ? 'Aquarium background preview' : '水族馆背景预览');
  document.querySelector('nav').setAttribute('aria-label', english ? 'Background preview' : '背景预览');
  poster.alt = english ? 'Aquarium scenery' : '水族馆背景';
  poster.src = selected !== 'reef' ? `wallpapers/${selected}.webp` : `wallpapers/reef-${theme}.webp`;
  poster.toggleAttribute('data-night-tint', selected !== 'reef' && theme === 'dark');
  for (const button of scenes) {
    button.textContent = english ? names[button.dataset.scene] : button.dataset.title;
    button.setAttribute('aria-pressed', String(button.dataset.scene === selected));
  }
  for (const button of themes) {
    const light = button.dataset.theme === 'light';
    button.textContent = english ? (light ? 'Day' : 'Night') : (light ? '白天' : '夜晚');
    button.setAttribute('aria-pressed', String(button.dataset.theme === theme));
  }
}
for (const button of themes) button.onclick = () => { theme = button.dataset.theme; render(); };
for (const button of scenes) button.onclick = () => { selected = button.dataset.scene; render(); };
window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.origin !== new URL(document.baseURI).origin || event.data?.__xyzos !== 1) return;
  const { event: name, data } = event.data;
  const currentTheme = name === 'init' ? data?.theme?.theme : name === 'theme' ? data?.theme : undefined;
  const locale = name === 'init' ? data?.locale : name === 'locale' ? data : undefined;
  if (currentTheme === 'light' || currentTheme === 'dark') theme = currentTheme;
  if (typeof locale === 'string') language = locale.startsWith('zh') ? 'zh' : 'en';
  render();
});
render();
