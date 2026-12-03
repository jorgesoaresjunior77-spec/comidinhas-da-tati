/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Base relativa ("./") + HashRouter = o build funciona em qualquer subcaminho
// do GitHub Pages (ex.: usuario.github.io/nome-do-repo/) sem 404 ao recarregar.
// Para fixar um caminho absoluto, defina VITE_BASE_PATH=/nome-do-repo/.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: env.VITE_BASE_PATH || './',
    plugins: [react()],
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

