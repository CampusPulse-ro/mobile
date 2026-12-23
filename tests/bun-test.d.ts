/** The few things of `bun test` these tests use: its own types bring Bun's globals over React Native's. */
declare module 'bun:test' {
  interface Matchers {
    not: Matchers
    toBe(expected: unknown): void
    toEqual(expected: unknown): void
    toMatchObject(expected: unknown): void
    toBeNull(): void
    toBeGreaterThan(expected: number): void
    toBeLessThan(expected: number): void
  }
  export const expect: (actual: unknown) => Matchers
  export const test: (name: string, run: () => unknown) => void
  export const describe: (name: string, run: () => void) => void
  export const beforeEach: (run: () => unknown) => void
  export const mock: { module: (path: string, factory: () => unknown) => void }
}
declare module 'node:fs' {
  export const readFileSync: (path: URL) => Uint8Array
}
