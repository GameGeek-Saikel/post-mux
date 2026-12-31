import { manualEntry } from "./policy.js";

const el = (id) => document.getElementById(id);
const status = el("status");
const manual = el("manual");
const result = el("result");
const key = "post-mux.manual.v1";

el("workbench").onclick = async () => {
  const ok = await chrome.runtime.sendMessage("open-workbench").catch(() => false);
  if (ok) window.close();
  else status.textContent = "无法打开工作台，请重新加载扩展。";
};

async function readEntries() {
  return (await chrome.storage.local.get(key))[key] ?? [];
}

function showEntries(entries) {
  el("entries").replaceChildren(
    ...entries.map(({ name, editorUrl }) => {
      const li = document.createElement("li");
      const title = document.createElement("b");
      title.textContent = name;
      const send = document.createElement("button");
      send.type = "button";
      send.textContent = "用于平台稿";
      send.onclick = async () => {
        send.disabled = true;
        try {
          const entry = manualEntry(name, editorUrl ?? "");
          const setup = { name: entry.name, editorUrl: entry.editorUrl ?? "" };
          if (await chrome.runtime.sendMessage({ type: "platform-setup", setup })) window.close();
          else throw Error();
        } catch {
          result.textContent = "未能打开工作台，请检查入口地址后重试。";
          send.disabled = false;
        }
      };
      li.append(send, title, editorUrl ?? "");
      return li;
    }),
  );
}

manual.ontoggle = async () => {
  if (!manual.open) return;
  try {
    showEntries(await readEntries());
  } catch {
    result.textContent = "无法读取本地备忘。";
  }
};

document.querySelector("form").onsubmit = async (event) => {
  event.preventDefault();
  let entry;
  try {
    entry = manualEntry(el("name").value, el("address").value);
  } catch (error) {
    result.textContent = error.message;
    return;
  }
  try {
    const entries = await readEntries();
    const next = [entry, ...entries.filter((e) => e.name !== entry.name || e.editorUrl !== entry.editorUrl)];
    await chrome.storage.local.set({ [key]: next });
    showEntries(next);
    result.textContent = "已保存到本机。";
    event.target.reset();
  } catch {
    result.textContent = "未能保存，请检查扩展存储空间。";
  }
};

void manual.ontoggle();
