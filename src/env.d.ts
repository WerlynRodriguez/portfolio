/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly PRISMIC_REPO_NAME?: string;
  readonly PRISMIC_ACCESS_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'cloudflare:workers' {
  export const env: Record<string, unknown>;
}
