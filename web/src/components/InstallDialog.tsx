import { Button, CodeBlock, Icon, Modal, Stack } from '@xyzos/desk-ui';
import { storeAddress, type AppDetail } from '../api';
import { href } from '../router';
import { systemLink, systemName } from '../site';
import { useStoreToast } from './ToastContext';

/** 安装说明：网站不能替访客的系统安装应用，给出在自己系统里的操作步骤和需要复制的地址。 */
export function InstallDialog({ app, open, onClose }: { app: AppDetail; open: boolean; onClose: () => void }) {
  const { copyText } = useStoreToast();
  const source = app.externalSource;
  return (
    <Modal
      open={open}
      surface="solid"
      title={`怎么安装「${app.name}」`}
      onCancel={onClose}
      footer={
        <Button variant="primary" onClick={onClose}>
          知道了
        </Button>
      }
    >
      <Stack gap="md">
        <ol className="store-install-steps">
          <li>在你的系统里打开「应用管理 → 应用商店」。</li>
          <li>
            搜索应用名称。{' '}
            <button
              type="button"
              className="store-copy-link"
              onClick={() => void copyText(app.name, '应用名称已复制').catch(() => {})}
            >
              <Icon name="copy" size={14} />
              <span>复制「{app.name}」</span>
            </button>
          </li>
          <li>点击「安装」，看清它要用的权限后确认。</li>
          <li>给需要的账号或角色授权。</li>
        </ol>
        <div className="store-install-source">
          <strong>搜不到？先添加这个商店</strong>
          <p>管理员在「应用管理 → 商店源」中添加下面的地址，再核对公钥指纹。</p>
          <CodeBlock code={storeAddress()} label="商店地址" onCopy={(text) => copyText(text, '商店地址已复制')} />
          {source && (
            <CodeBlock
              code={source.repository}
              label="只装这一个应用"
              onCopy={(text) => copyText(text, '单应用来源已复制')}
            />
          )}
        </div>
        <div className="store-install-links">
          <a className="store-inline-link" href={href({ name: 'docs', section: 'site', page: 'install-in-xyzos' })}>
            <span>完整安装说明</span>
            <Icon name="chevron-right" size={15} />
          </a>
          {systemLink() && (
            <a className="store-inline-link" href={systemLink('docs/first-setup.html')} target="_blank" rel="noopener noreferrer">
              <span>还没有 {systemName}？先安装系统</span>
              <Icon name="external-link" size={14} />
            </a>
          )}
        </div>
      </Stack>
    </Modal>
  );
}
