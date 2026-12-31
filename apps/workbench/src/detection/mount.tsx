// 只有内置模拟页和队列在创建自己的表单时登记扫描范围。
const scopes = new WeakSet<Document | ShadowRoot>();

export function registerFixture(scope: Document | ShadowRoot) {
  const page = "defaultView" in scope ? scope : scope.ownerDocument;
  const view = page.defaultView;
  if (!view || view.top !== view || page !== document) return;
  const { protocol, hostname, pathname } = view.location;
  const local = protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  if (protocol !== "chrome-extension:" && !local) return;
  if (scope === page ? pathname !== "/lab.html" : !["/", "/index.html"].includes(pathname)) return;
  scopes.add(scope);
}

export function isFixture(scope: Document | ShadowRoot) {
  return scopes.has(scope);
}
