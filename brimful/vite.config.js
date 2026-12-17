import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The build produces one self-contained dist/index.html (no external scripts).
// BRIMFUL_LITE=1 builds a smaller copy into dist-lite/: no music and only the low-poly animal set.
const LITE = process.env.BRIMFUL_LITE === '1';
const lite = {
  name: 'brimful-lite',
  enforce: 'pre',
  resolveId(id) { return LITE && /(animals\.glb|theme\.mp3)\?inline$/.test(id) ? '\0lite-empty' : null; },
  load(id) { return id === '\0lite-empty' ? 'export default "data:,";' : null; },
};
export default defineConfig({
  base: './',
  plugins: [lite, viteSingleFile()],
  assetsInclude: ['**/*.glb'],
  build: { target: 'es2020', chunkSizeWarningLimit: 4000, outDir: LITE ? 'dist-lite' : 'dist' },
});
