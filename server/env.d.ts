/// <reference types="../_cloudflare/env.d.ts" />

// Nitro's virtual modules imported by server/worker-entry.ts. Nitro resolves
// them at build time and ships no type declarations for them.
declare module '#nitro-internal-pollyfills' {}
declare module '#nitro-internal-virtual/public-assets' {
  export function isPublicAssetURL(id: string): boolean
}
