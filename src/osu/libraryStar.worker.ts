// v703: 曲库星级 worker — 全文 parseOsu + computeStarRating 都在 worker 线程,
// 主线程只负责读文件文本与分批合并结果 (避免 v296 的逐张主线程计算/整表重排卡顿).
import { computeStarRatingFromText } from './starRatingSafe'; // v717: 病态谱面跳过星数

interface StarJob { key: string; text: string }
interface StarUpdate { key: string; star: number | null }

const post = (m: unknown) => (self as unknown as Worker).postMessage(m);

self.onmessage = (ev: MessageEvent) => {
  const m = ev.data as { type?: string; id?: number; jobs?: StarJob[] };
  if (m?.type !== 'compute' || !Array.isArray(m.jobs)) return;
  const results: StarUpdate[] = [];
  for (const job of m.jobs) {
    try {
      results.push({ key: job.key, star: computeStarRatingFromText(job.text) });
    } catch {
      results.push({ key: job.key, star: null });
    }
  }
  post({ type: 'result', id: m.id, results });
};
