import { defineConfig } from 'vitest/config';

// Skrip PowerShell dimuat sebagai teks, sama seperti di esbuild (loader .ps1: text).
export default defineConfig({
  plugins: [{
    name: 'ps1-text',
    transform(code, id) {
      if (/\.(ps1|cs)$/.test(id)) return { code: `export default ${JSON.stringify(code)};`, map: null };
      return null;
    },
  }],
});
