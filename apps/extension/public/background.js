const index = chrome.runtime.getURL("index.html");
const popup = chrome.runtime.getURL("popup.html");
const lab = chrome.runtime.getURL("lab.html");
const page = (url) => url?.split(/[?#]/)[0];

async function openWorkbench(hash = "", labTab) {
  // The writable tab replies even if duplicate, read-only workbench tabs also exist.
  const active = await chrome.runtime.sendMessage({ type: "locate-workbench", hash }).catch(() => null);
  if (active?.id !== undefined) {
    await chrome.tabs.update(active.id, { active: true });
    await chrome.windows.update(active.windowId, { focused: true });
    return;
  }
  const current = (await chrome.tabs.query({})).find((tab) => page(tab.url) === index);
  if (current?.id !== undefined) {
    const params = { active: true };
    if (hash) params.url = current.url.split("#")[0] + hash;
    await chrome.tabs.update(current.id, params);
    await chrome.windows.update(current.windowId, { focused: true });
  } else if (labTab !== undefined) {
    await chrome.tabs.update(labTab, { url: index + hash, active: true });
  } else {
    await chrome.tabs.create({ url: index + hash });
  }
}

async function prepare(message, sender) {
  if ((sender.frameId ?? 0) !== 0) throw Error();
  if (sender.url === popup && message === "open-workbench") return openWorkbench();
  if (message?.type !== "platform-setup") throw Error();

  const manual = sender.url === popup;
  const testing = page(sender.url) === lab;
  if (!manual && !testing) throw Error();
  const { name, editorUrl, mapKey, revision, locale, contentType, fields } = message.setup;
  if (testing && (!/^fields:v1:[a-f0-9]{64}$/.test(mapKey) || !message.setup.lab)) throw Error();
  const setup = {
    name,
    editorUrl: testing ? "" : editorUrl,
    lab: testing,
    ...(testing ? { labView: message.setup.labView } : {}),
    mapKey: manual ? "" : mapKey,
    revision: manual ? 0 : revision,
    locale: manual ? "zh-CN" : locale,
    contentType: manual ? "post" : contentType,
    fields: manual ? [] : ["title", "body", "tags", "images", "category"].filter((f) => fields.includes(f)),
  };
  const token = crypto.randomUUID();
  const key = "post-mux.setup:" + token;
  const session = chrome.storage.session;
  const expired = Object.entries(await session.get(null))
    .filter(([k, v]) => k.startsWith("post-mux.setup:") && v.expires <= Date.now())
    .map(([k]) => k);
  if (expired.length) await session.remove(expired);
  await session.set({ [key]: { expires: Date.now() + 300_000, setup } });
  try {
    await openWorkbench("#setup=" + token, testing ? sender.tab?.id : undefined);
  } catch (error) {
    await session.remove(key);
    throw error;
  }
}

let pending = Promise.resolve();
async function groupFillTab(sender) {
  const tab = sender.tab;
  if (sender.frameId !== 0 || !tab?.active || tab.incognito ||
      !/^http:\/\/127\.0\.0\.1:\d+\/post-mux-group\/[a-f0-9]{48}$/.test(sender.url)) return false;
  const key = "post-mux.group:" + tab.windowId;
  const id = (await chrome.storage.session.get(key))[key];
  const existing = Number.isInteger(id) && await chrome.tabGroups.get(id).catch(() => null);
  if (existing && existing.windowId === tab.windowId && existing.title === "Post Mux") {
    await chrome.tabs.group({ groupId: id, tabIds: [tab.id] });
  } else {
    const groupId = await chrome.tabs.group({ tabIds: [tab.id] });
    await chrome.tabGroups.update(groupId, { title: "Post Mux", color: "blue" });
    await chrome.storage.session.set({ [key]: groupId });
  }
  return true;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id === chrome.runtime.id && message === "group-fill-tab") {
    groupFillTab(sender).then(reply, () => reply(false));
    return true;
  }
  if (sender.id !== chrome.runtime.id || (message !== "open-workbench" && message?.type !== "platform-setup"))
    return;
  pending = pending
    .then(() => prepare(message, sender))
    .then(
      () => reply(true),
      () => reply(false),
    );
  return true;
});
