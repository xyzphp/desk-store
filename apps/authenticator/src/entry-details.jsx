import { Field, Input } from '@xyzos/desk-ui';

export function entryDetails(entry) {
  const name = entry.name?.trim() || '';
  const account = entry.account?.trim() || '';
  const separator = name.indexOf(':');
  const legacy = !account && separator > 0;
  return {
    name: legacy ? name.slice(0, separator).trim() : name,
    account: account || (legacy ? name.slice(separator + 1).trim() : ''),
    siteUrl: entry.siteUrl?.trim() || '',
  };
}

export function safeSiteDraft(value) {
  try {
    const url = new URL(value.trim());
    return ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      !/[?#\u0000-\u001f\u007f]/.test(value) &&
      value.length <= 2048
      ? value
      : '';
  } catch {
    return '';
  }
}

export function EntryDetailsFields({ value, onChange, disabled = false, nameRef = undefined }) {
  return (
    <>
      <Field label="口令名称" tip="可选，TOTP 链接和二维码可以沿用链接内的名称。">
        <Input
          ref={nameRef}
          value={value.name}
          maxLength={100}
          placeholder="例如 邮箱"
          disabled={disabled}
          onChange={(event) => onChange({ name: event.target.value })}
        />
      </Field>
      <Field label="账号名">
        <Input
          value={value.account}
          maxLength={100}
          placeholder="用户名或邮箱"
          disabled={disabled}
          autoComplete="off"
          onChange={(event) => onChange({ account: event.target.value })}
        />
      </Field>
      <Field label="站点地址">
        <Input
          type="url"
          value={value.siteUrl}
          maxLength={2048}
          placeholder="https://example.com"
          disabled={disabled}
          autoComplete="off"
          onChange={(event) => onChange({ siteUrl: event.target.value })}
        />
      </Field>
    </>
  );
}
