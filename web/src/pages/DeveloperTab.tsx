import { useState } from 'react';
import {
  Button,
  HelpTip,
  Inline,
  MarkdownView,
  Panel,
  Property,
  PropertySheet,
  SegmentedControl,
  Stack,
  Table,
  Tag,
  Text,
  useLocale,
} from '@xyzos/desk-ui';
import { capabilityLabel, formatBytes, resolveAsset, type AppDetail, type AppVersion } from '../api';
import {
  ApiIntegrationTab,
  CapabilitySummaryPanel,
  hasApiIntegration,
  hasMcpComponents,
  hasSkillComponents,
  McpTab,
} from './AppDetailSections';
import { SkillDetailTab } from './SkillDetailView';

/** 接口、工具、技能、安装包和构建说明，装应用的人用不到，集中放在「开发信息」。 */
export function DeveloperTab({ app, latest, notes }: { app: AppDetail; latest: AppVersion; notes: string }) {
  const [section, setSection] = useState('overview');
  const summary = latest.permissions;
  const sections = [
    { value: 'overview', label: '概况' },
    ...(hasApiIntegration(summary) ? [{ value: 'api', label: '接口与集成' }] : []),
    ...(hasMcpComponents(summary) ? [{ value: 'mcp', label: 'MCP' }] : []),
    ...(hasSkillComponents(summary) ? [{ value: 'skills', label: '技能' }] : []),
  ];

  return (
    <Stack gap="md">
      {sections.length > 1 && (
        <SegmentedControl
          variant="settings"
          aria-label="开发信息分区"
          options={sections}
          value={section}
          onChange={setSection}
        />
      )}
      {section === 'overview' && (
        <>
          {notes && (
            <Panel title="开发说明">
              <MarkdownView className="store-markdown" value={notes} />
            </Panel>
          )}
          <CapabilitySummaryPanel version={latest} />
          <Packages app={app} latest={latest} />
          {summary.capabilities.length > 0 && (
            <Panel title="能力标记">
              <Inline gap="xs">
                {summary.capabilities.map((capability) => (
                  <Tag key={capability} tone="muted">
                    {capabilityLabel(capability)}
                  </Tag>
                ))}
              </Inline>
            </Panel>
          )}
        </>
      )}
      {section === 'api' && <ApiIntegrationTab summary={summary} />}
      {section === 'mcp' && <McpTab slug={app.slug} summary={summary} />}
      {section === 'skills' && <SkillDetailTab slug={app.slug} skills={summary.skills ?? []} source={app.source} />}
    </Stack>
  );
}

function Packages({ app, latest }: { app: AppDetail; latest: AppVersion }) {
  const locale = useLocale();
  const source = app.externalSource;
  const downloads = source?.downloads;
  return (
    <Panel title="安装包">
      <Stack gap="md">
        <PropertySheet density="compact">
          <Property label="标识">
            <Text code>{app.slug}</Text>
          </Property>
          {source && (
            <Property label="发布来源">
              <a href={source.repository} target="_blank" rel="noopener noreferrer">
                {source.repository.replace(/^https?:\/\//, '')}
              </a>
            </Property>
          )}
          {source && (
            <Property
              label={
                <Inline gap="xs">
                  源包下载量
                  <HelpTip
                    text={[
                      'GitHub Release 中该应用安装包的累计下载次数，在商店构建时更新。',
                      downloads &&
                        `统计时间 ${new Intl.DateTimeFormat(locale, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        }).format(new Date(downloads.updatedAt))}`,
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  />
                </Inline>
              }
            >
              {downloads ? new Intl.NumberFormat(locale).format(downloads.count) : '暂未统计'}
            </Property>
          )}
        </PropertySheet>
        {!app.withdrawn && (
          <div>
            <Button icon="download" onClick={() => window.open(resolveAsset(latest.url), '_blank', 'noopener')}>
              下载 v{latest.version} 安装包
            </Button>
          </div>
        )}
        <div className="store-table-frame">
          <Table<AppVersion>
            caption="各版本安装包的大小和校验值"
            wrap
            rows={app.versions}
            rowKey={(row) => row.version}
            columns={[
              { key: 'version', header: '版本', width: '104px', render: (row) => `v${row.version}` },
              { key: 'size', header: '大小', width: '104px', render: (row) => formatBytes(row.size) },
              {
                key: 'sha256',
                header: 'SHA-256',
                render: (row) => (
                  <Text code size="sm">
                    {row.sha256}
                  </Text>
                ),
              },
            ]}
          />
        </div>
      </Stack>
    </Panel>
  );
}
