// Stands in for @electric-sql/pglite in builds without the local exchange
// (next.config.mjs), so its ~20 MB of WebAssembly isn't shipped.
export const types = {} as Record<string, number>;
export class PGlite {
  constructor() {
    throw new Error("The local exchange is only in builds with NEXT_PUBLIC_EXCHANGE=local");
  }
}
