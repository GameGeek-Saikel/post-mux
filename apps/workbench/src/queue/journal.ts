import { recover, type Job } from "./jobs.ts";

export interface Journal {
  load(): Promise<Job[]>;
  write(jobs: Job[]): Promise<void>;
}

// 与工作区备份隔离。稿件和回执可恢复，执行授权仅存在当前会话的内存中。
export function journal(): Journal {
  async function transact(rows?: Job[]) {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("post-mux-jobs", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("jobs", { keyPath: "id" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<Job[]>((resolve, reject) => {
        const tx = db.transaction("jobs", "readwrite", { durability: "strict" });
        const table = tx.objectStore("jobs");
        let result: Job[] = [];
        tx.onabort = () => reject(tx.error ?? Error("本地队列事务被中止。"));
        tx.oncomplete = () => resolve(result);
        try {
          if (rows) {
            for (const row of rows) table.put(row);
          } else {
            const request = table.getAll();
            request.onsuccess = () => {
              result = (request.result as Job[])
                .map((job) => {
                  const safe = recover(job);
                  if (job !== safe) table.put(safe);
                  return safe;
                })
                .sort((a, b) => b.created - a.created || a.position - b.position);
            };
          }
        } catch (error) {
          tx.abort();
          reject(error);
        }
      });
    } finally {
      db.close();
    }
  }
  return {
    load: () => transact(),
    write: async (jobs) => {
      await transact(jobs);
    },
  };
}
