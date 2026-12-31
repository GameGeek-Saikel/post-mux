function parse(address) {
  try {
    return new URL(address);
  } catch {
    return null;
  }
}

export function manualEntry(name, address) {
  name = name.trim();
  address = address.trim();
  if (!name || name.length > 80) throw Error("请填写不超过 80 字的平台名称。");
  if (!address) return { name };
  const url = parse(address);
  if (
    !url ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    /\/webhooks?\//i.test(url.pathname)
  ) {
    throw Error("请使用不含凭据、参数或片段的 HTTPS 发帖页地址。");
  }
  return { name, editorUrl: url.href };
}
