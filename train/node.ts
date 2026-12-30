// 没装 node 的类型，用到的就这几样。
export const node = (globalThis as unknown as { process: NodeProcess }).process
interface NodeProcess {
  argv: string[]
  exit(code?: number): never
  exitCode?: number
  on(e: string, f: (x: never) => void): void
  send?(x: unknown): void
  disconnect(): void
  stdin: { on(e: 'data', f: (b: Uint8Array) => void): void; on(e: 'end', f: () => void): void }
  stdout: { write(b: Uint8Array | string): void }
}
