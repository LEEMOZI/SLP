/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SLP_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}