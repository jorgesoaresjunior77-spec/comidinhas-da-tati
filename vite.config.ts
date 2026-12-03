/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

// Identificador de cada publicação. O app compara com /version.json (sem cache)
// e recarrega sozinho quando há versão nova: evita o celular ficar com o site antigo.
const BUILD_ID = new Date().toISOString();

function versionFile(): Plugin {
  return {
    name: 'version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) });
    },
  };
}

// Base relativa ("./") + HashRouter = o build funciona em qualquer subcaminho
// do GitHub Pages (ex.: usuario.github.io/nome-do-repo/) sem 404 ao recarregar.
// Para fixar um caminho absoluto, defina VITE_BASE_PATH=/nome-do-repo/.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: env.VITE_BASE_PATH || './',
    plugins: [react(), versionFile()],
    define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
    build: {
      rolldownOptions: {
        output: {
          // Bibliotecas em arquivos próprios: mudam raramente e ficam no cache
          // do navegador entre publicações do site.
          codeSplitting: {
            groups: [
              { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
              { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
            ],
          },
        },
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'supabase/tests/**/*.test.ts'],
      testTimeout: 30_000,
    },
  };
});

