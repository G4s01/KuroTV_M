/**
 * Ambient type definitions for Cloudflare Workers & R2 storage
 */

interface R2GetOptions {
  range?: Headers;
  onlyIf?: Headers;
}

interface R2Object {
  size: number;
  httpEtag: string;
  writeHttpMetadata(headers: Headers): void;
}

interface R2ObjectBody extends R2Object {
  body: ReadableStream | string;
  range?: unknown;
  text(): Promise<string>;
}

interface R2Bucket {
  get(key: string, options?: R2GetOptions): Promise<R2Object | R2ObjectBody | null>;
  head?(key: string): Promise<R2Object | null>;
  put(key: string, value: ReadableStream | ArrayBuffer | string, options?: unknown): Promise<unknown>;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface ExportedHandler<Env = unknown> {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response>;
}
