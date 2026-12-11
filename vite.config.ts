import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * The shaders travel inside the page as text, comments and all, and they are
 * mostly comments. A build ships them without: about a tenth off the page.
 * The dev server keeps them, so a compile error still points at the right line.
 */
const leanShaders = (): Plugin => ({
  name: 'lean-shaders',
  apply: 'build',
  transform(code, id) {
    if (!/\.glsl\?raw$/.test(id)) return null;
    const match = /^export default (".*");?\s*$/s.exec(code);
    if (!match) return null;
    const lean = (JSON.parse(match[1]) as string)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
      .split('\n')
      .map((line) => line.replace(/\s+$/, ''))
      .filter((line) => line.trim() !== '')
      .join('\n');
    return { code: `export default ${JSON.stringify(lean)};`, map: null };
  },
});

// Wallpaper hosts load index.html from file://, where module scripts cannot be
// fetched. Inlining everything into one HTML file keeps the build portable.
export default defineConfig({
  base: './',
  plugins: [leanShaders(), viteSingleFile()],
  build: { target: 'es2022' },
  // The Mac app carries a copy of the built page: building it must not reload the page in the browser.
  server: { watch: { ignored: ['**/mac/**'] } },
});
