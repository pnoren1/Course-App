import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    // Same as tsconfig "paths": "@/*" -> project root
    alias: { '@': fileURLToPath(new URL('./', import.meta.url)) },
  },
});
