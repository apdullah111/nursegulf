/* Types for scripts/host-base.mjs. tsconfig has no allowJs, so a .mjs import needs a declaration
   beside it or every build reports a new TS2307 against vite.config.ts. */
export declare function hostBase(fallback?: string): string;
export declare function hostBaseInfo(fallback?: string): { base: string; from: string };
export declare function hostBaseMarker(): URL;
