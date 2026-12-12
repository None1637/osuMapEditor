// v655: 数字物件 ID 到弱引用的索引 — 兼容旧 invalidatePath(id)，不强持有谱面对象。
import type { HitObject } from './parser';

const cacheIds = new Map<number, WeakRef<HitObject>>();

export function registerCacheObject(o: HitObject): void {
  if (!cacheIds.has(o.id)) cacheIds.set(o.id, new WeakRef(o));
}

export function cacheObject(id: number): HitObject | null {
  return cacheIds.get(id)?.deref() ?? null;
}

export function forgetCacheObject(id: number): void {
  cacheIds.delete(id);
}

export function clearCacheIds(): void {
  cacheIds.clear();
}
