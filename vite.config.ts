import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {viteSingleFile} from 'vite-plugin-singlefile';

const VIRTUAL_MODEL_ID = 'virtual:embedded-model';
const RESOLVED_VIRTUAL_MODEL_ID = `\0${VIRTUAL_MODEL_ID}`;

function embeddedModelPlugin(): Plugin {
  return {
    name: 'embedded-teachable-model',
    resolveId(id) {
      if (id === VIRTUAL_MODEL_ID) {
        return RESOLVED_VIRTUAL_MODEL_ID;
      }
      return null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_MODEL_ID) return null;

      const modelDir = path.resolve(__dirname, 'public/model');
      const modelJsonPath = path.join(modelDir, 'model.json');
      const metaJsonPath = path.join(modelDir, 'metadata.json');
      const weightsPath = path.join(modelDir, 'weights.bin');

      const hasFiles =
        fs.existsSync(modelJsonPath) &&
        fs.existsSync(metaJsonPath) &&
        fs.existsSync(weightsPath);

      if (!hasFiles) {
        return [
          'export const HAS_EMBEDDED_MODEL = false;',
          'export const EMBEDDED_MODEL_JSON = "";',
          'export const EMBEDDED_METADATA_JSON = "";',
          'export const EMBEDDED_WEIGHTS_BASE64 = "";',
        ].join('\n');
      }

      const modelJson = fs.readFileSync(modelJsonPath, 'utf8');
      const metaJson = fs.readFileSync(metaJsonPath, 'utf8');
      const weightsBase64 = fs.readFileSync(weightsPath).toString('base64');

      return [
        'export const HAS_EMBEDDED_MODEL = true;',
        `export const EMBEDDED_MODEL_JSON = ${JSON.stringify(modelJson)};`,
        `export const EMBEDDED_METADATA_JSON = ${JSON.stringify(metaJson)};`,
        `export const EMBEDDED_WEIGHTS_BASE64 = ${JSON.stringify(weightsBase64)};`,
      ].join('\n');
    },
  };
}

function inlineOfflineVendorScriptsPlugin(): Plugin {
  const tfPath = path.resolve(
    __dirname,
    'node_modules/@tensorflow/tfjs/dist/tf.min.js'
  );
  const tmPath = path.resolve(
    __dirname,
    'node_modules/@teachablemachine/image/dist/teachablemachine-image.min.js'
  );

  let isBuild = false;

  return {
    name: 'inline-offline-vendor-scripts',
    configResolved(config) {
      isBuild = config.command === 'build';
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanPath = req.url?.split('?')[0];
        if (cleanPath === '/__vendor/tf.min.js') {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.end(fs.readFileSync(tfPath));
          return;
        }
        if (cleanPath === '/__vendor/teachablemachine-image.min.js') {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.end(fs.readFileSync(tmPath));
          return;
        }
        next();
      });
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const placeholder = '<!-- INLINE_OFFLINE_VENDOR_SCRIPTS -->';
        if (!html.includes(placeholder)) return html;

        if (!isBuild) {
          return html.replace(
            placeholder,
            [
              '<script src="/__vendor/tf.min.js"></script>',
              '<script src="/__vendor/teachablemachine-image.min.js"></script>',
            ].join('\n    ')
          );
        }

        const tfCode = fs
          .readFileSync(tfPath, 'utf8')
          .replace(/<\/script/gi, '<\\/script');
        const tmCode = fs
          .readFileSync(tmPath, 'utf8')
          .replace(/<\/script/gi, '<\\/script');

        return html.replace(
          placeholder,
          [
            `<script>${tfCode}</script>`,
            `<script>${tmCode}</script>`,
          ].join('\n    ')
        );
      },
    },
  };
}

export default defineConfig(({command}) => {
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
      // Toàn bộ app, TFJS và model được nhúng thẳng vào 1 file dist/index.html duy nhất
      copyPublicDir: false,
      assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    },
    plugins: [
      react(),
      tailwindcss(),
      embeddedModelPlugin(),
      inlineOfflineVendorScriptsPlugin(),
      viteSingleFile(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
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
