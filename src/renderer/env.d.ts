import type { MaktabAppApi } from '../shared/types';

declare global {
  interface Window {
    maktabApp: MaktabAppApi;
  }
}

export {};
