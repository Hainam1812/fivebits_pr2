/// <reference types="vite/client" />

declare module 'virtual:embedded-model' {
  export const HAS_EMBEDDED_MODEL: boolean;
  export const EMBEDDED_MODEL_JSON: string;
  export const EMBEDDED_METADATA_JSON: string;
  export const EMBEDDED_WEIGHTS_BASE64: string;
}
