export function normalizeTimingOptions(input?: Record<string, unknown>): Record<string, unknown>
export function resolveAudioPath(source: Record<string, unknown>, getRoots: () => Promise<Record<string, string | null>> | Record<string, string | null>): Promise<string | null>
export function resolveTimingEnginePaths(input: { appRoot: string; packaged?: boolean; resourcesPath?: string | null; userDataPath?: string | null }): { appRoot: string; serviceRoot: string; model: string; cacheRoot: string }
export function createTimingHandler(cfg: {
  appRoot: string
  getRoots: () => Promise<Record<string, string | null>> | Record<string, string | null>
  python?: string
  model?: string
  cacheRoot?: string
  serviceRoot?: string
}): (req: unknown, res: any, body: Buffer | undefined, url?: URL) => Promise<boolean>
