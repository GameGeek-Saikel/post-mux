import { decodeWorkspace, type Workspace } from "./model.ts";

const storeName = "workspace";
const key = "current";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("post-mux", 2);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error("请关闭其他旧版工作台标签页后重试。"));
    };
    request.onupgradeneeded = (event) => {
      if (blocked) request.transaction?.abort();
      else if (event.oldVersion === 0) request.result.createObjectStore(storeName);
      else if (!request.result.objectStoreNames.contains(storeName)) request.transaction?.abort();
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) db.close();
      else {
        db.onversionchange = () => db.close();
        resolve(db);
      }
    };
  });
}

// 在同一事务内检查旧记录和写入新记录。即使直接保存，也不能覆盖无法解析的备份。
async function access(replacement?: Workspace): Promise<Workspace | null> {
  const db = await openDatabase();
  try {
    return await new Promise<Workspace | null>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      const read = store.getAll(key);
      let value: Workspace | null = null;
      let failure: unknown;
      read.onsuccess = () => {
        try {
          const [stored] = read.result;
          if (read.result.length) value = decodeWorkspace(stored);
          if (replacement) store.put(replacement, key);
          else if (value && stored.schemaVersion === 1) store.put(value, key);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.onabort = () => reject(failure ?? tx.error ?? new Error("本地存储事务已中止。"));
      tx.oncomplete = () => resolve(value);
    });
  } finally {
    db.close();
  }
}

export function loadWorkspace(): Promise<Workspace | null> {
  return access();
}

export async function saveWorkspace(ws: Workspace): Promise<void> {
  // 在首个异步操作之前冻结本次保存的内容，后续编辑由下一次保存处理。
  await access(decodeWorkspace(ws));
}
