export type ApiMiddleware = (
  req: import('node:http').IncomingMessage,
  res: import('node:http').ServerResponse,
  next: () => void,
) => void

export function createApiMiddleware(): ApiMiddleware
export function readState(): Promise<Record<string, unknown> | null>
export function writeState(state: unknown): Promise<void>
