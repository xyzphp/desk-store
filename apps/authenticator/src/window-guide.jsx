import { useEffect, useState } from 'react';
import { Tour } from '@xyzos/desk-ui';
import { onHostEvent } from './bridge.js';

const find = (name) => {
  const element = document.querySelector(`[data-guide="${name}"]`);
  return element?.getClientRects().length ? element : null;
};

const targets = [
  { id: 'add', title: '添加口令', description: '点「＋」粘贴网站给出的密钥，或选择二维码图片。' },
  { id: 'privacy', title: '隐藏验证码', description: '旁边有人或共享屏幕时，点这里隐藏全部验证码。' },
  { id: 'desktop', title: '桌面卡片', description: '打开后，再在口令上开启「桌面显示」，不用打开应用也能看到它。' },
];

// 系统「使用帮助」打开的分步引导，每次都从第一步开始。
export function WindowGuide() {
  const [steps, setSteps] = useState(null);
  useEffect(
    () =>
      onHostEvent('help:open', () =>
        setSteps([
          {
            id: 'intro',
            title: '动态口令',
            description: '保存网站两步验证的密钥，登录时在这里查看并复制验证码。',
          },
          ...targets.filter(({ id }) => find(id)).map((step) => ({ ...step, target: () => find(step.id) })),
        ]),
      ),
    [],
  );
  return steps && <Tour open steps={steps} onClose={() => setSteps(null)} />;
}
