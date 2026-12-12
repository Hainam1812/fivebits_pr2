import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ command }) => {
  const rawBase =
    process.env.VITE_BASE_PATH !== undefined
      ? process.env.VITE_BASE_PATH
      : command === 'build'
        ? '/fivebits_pr2/'
        : '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  return {
    base,
    build: {
      // Build toàn bộ app thành 1 file dist/index.html duy nhất
      copyPublicDir: false,
      assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    },
    worker: {
      format: 'es',
    },
    plugins: [
      react(),
      tailwindcss(),
      viteSingleFile(),
      // Copies optional public/pose-dataset.json and src/assets into dist/ if present
      {
        name: 'copy-optional-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const datasetSrc = path.resolve(__dirname, 'public/pose-dataset.json');
          if (fs.existsSync(distDir) && fs.existsSync(datasetSrc)) {
            fs.copyFileSync(datasetSrc, path.join(distDir, 'pose-dataset.json'));
          }
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
