import { defineConfig } from 'vitest/config';

export default defineConfig({
  // dist/ is emptied on every build; files in dist-static/ (the usage guide README.md for library
  // clients) are copied into it
  publicDir: 'dist-static',
  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'MKViewer',
      formats: ['es', 'umd'],
      fileName: 'mk-viewer',
    },
    sourcemap: true,
    target: 'es2020',
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
