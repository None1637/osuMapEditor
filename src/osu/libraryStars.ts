// v703: 曲库后台星级队列 (Worker 版)
//  - 仅 osu!standard (mode=0) 且 star==null 的完整条目入队
//  - 主线程异步读取 .osu 文本; Worker 内 parseOsu + computeStarRating; 每 8 张一批回传
//  - 每次只合并一批, 主线程不被 CPU 工作占用; 断点/退出用 AbortSignal 终止
//  - Worker 创建失败时退回主线程计算 (每个任务让出事件循环)
import type { LibraryIndexEntry } from './libraryIndex';
import { computeStarRatingFromText } from './starRatingSafe'; // v717: 病态谱面跳过星数, 防止 renderer OOM

export interface LibraryStarUpdate {
  key: string;
  star: number | null;
}

export interface LibraryStarQueueOptions {
  entries: readonly LibraryIndexEntry[];
  /** 当前选中目录优先, 让选中歌曲的难度先出星数 */
  getPriorityDir?: () => string | null;
  readTexts: (batch: readonly LibraryIndexEntry[]) => Promise<(string | null)[]>;
  onBatch: (updates: LibraryStarUpdate[]) => void;
  onProgress?: (done: number, total: number) => void;
  isCancelled: () => boolean;
  signal?: AbortSignal;
}

const STAR_BATCH = 8;

type WorkerResult = { type?: string; id?: number; results?: LibraryStarUpdate[] };

export async function runLibraryStarQueue(opts: LibraryStarQueueOptions): Promise<void> {
  let remaining = opts.entries.filter(e => e.mode === 0 && e.star == null && !e.partial);
  const total = remaining.length;
  if (!total) return;
  const cancelled = () => opts.isCancelled() || !!opts.signal?.aborted;
  let done = 0;
  opts.onProgress?.(0, total);

  let worker: Worker | null = null;
  let pending: { id: number; resolve: (u: LibraryStarUpdate[]) => void; reject: (e: Error) => void } | null = null;
  let seq = 0;
  const abortError = new Error('star queue aborted');

  const killWorker = () => {
    if (!worker) return;
    try { worker.terminate(); } catch { /* ignore */ }
    worker = null;
    if (pending) { const p = pending; pending = null; p.reject(abortError); }
  };
  const onAbort = () => killWorker();
  opts.signal?.addEventListener('abort', onAbort, { once: true });

  try {
    try {
      if (typeof Worker !== 'undefined') {
        worker = new Worker(new URL('./libraryStar.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (ev: MessageEvent<WorkerResult>) => {
          const m = ev.data;
          if (m?.type === 'result' && pending && pending.id === m.id) {
            const p = pending;
            pending = null;
            p.resolve(m.results ?? []);
          }
        };
        worker.onerror = (ev) => {
          if (pending) {
            const p = pending;
            pending = null;
            p.reject(new Error(ev.message || 'star worker failed'));
          }
          worker = null;
        };
      }
    } catch {
      worker = null;
    }

    const computeInWorker = (jobs: { key: string; text: string }[]): Promise<LibraryStarUpdate[]> => {
      if (!worker) return Promise.reject(new Error('no worker'));
      const w = worker;
      const id = ++seq;
      return new Promise<LibraryStarUpdate[]>((resolve, reject) => {
        pending = { id, resolve, reject };
        w.postMessage({ type: 'compute', id, jobs });
      });
    };

    const computeInHybrid = async (batch: readonly LibraryIndexEntry[], texts: (string | null)[]) => {
      const jobs: { key: string; text: string }[] = [];
      batch.forEach((e, i) => {
        const text = texts[i];
        if (text != null) {
          const key = `${e.dirName}/${e.fileName}`;
          jobs.push({ key, text });
        }
      });
      if (!jobs.length) return [];
      if (!worker) {
        const out: LibraryStarUpdate[] = [];
        for (const job of jobs) {
          if (cancelled()) return out;
          let star: number | null = null;
          star = computeStarRatingFromText(job.text);
          out.push({ key: job.key, star });
          await new Promise(r => setTimeout(r, 0));
        }
        return out;
      }
      try {
        return await computeInWorker(jobs);
      } catch {
        if (cancelled()) throw abortError;
        // Worker 运行时错误: 本批退回主线程, 后续继续尝试主线程计算
        killWorker();
        const out: LibraryStarUpdate[] = [];
        for (const job of jobs) {
          if (cancelled()) break;
          let star: number | null = null;
          star = computeStarRatingFromText(job.text);
          out.push({ key: job.key, star });
          await new Promise(r => setTimeout(r, 0));
        }
        return out;
      }
    };

    while (remaining.length) {
      if (cancelled()) return;
      const prio = opts.getPriorityDir?.() ?? null;
      const batch: LibraryIndexEntry[] = [];
      const rest: LibraryIndexEntry[] = [];
      for (const e of remaining) {
        if (batch.length < STAR_BATCH && (prio == null || e.dirName === prio)) batch.push(e);
        else rest.push(e);
      }
      if (!batch.length) {
        while (batch.length < STAR_BATCH && rest.length) batch.push(rest.shift()!);
      }
      remaining = rest;
      if (!batch.length) break;

      let texts: (string | null)[] = [];
      try {
        texts = await opts.readTexts(batch);
        if (cancelled()) return;
        if (!Array.isArray(texts)) texts = [];
      } catch {
        texts = [];
      }
      let updates: LibraryStarUpdate[] = [];
      try {
        updates = await computeInHybrid(batch, texts);
      } catch {
        if (cancelled()) return;
        updates = [];
      }
      if (cancelled()) return;
      if (updates.length) opts.onBatch(updates);
      done += batch.length;
      opts.onProgress?.(done, total);
    }
  } finally {
    opts.signal?.removeEventListener('abort', onAbort);
    killWorker();
  }
}
