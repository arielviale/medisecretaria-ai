import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const isHttps =
    mode === 'https' ||
    process.env.VITE_HTTPS === 'true' ||
    process.env.HTTPS === 'true' ||
    process.env.npm_lifecycle_event === 'dev:https';

  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(isHttps ? [basicSsl()] : []),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (/[/\\]node_modules[/\\](react|react-dom|scheduler)[/\\]/.test(id)) {
              return 'react-vendor';
            }
            if (/[/\\]node_modules[/\\](d3-[^/\\]+|victory-vendor)[/\\]/.test(id)) {
              return 'd3-vendor';
            }
            if (/[/\\]node_modules[/\\]recharts[/\\]/.test(id)) {
              return 'recharts-vendor';
            }
            if (/[/\\]node_modules[/\\]lucide-react[/\\]/.test(id)) {
              return 'icons-vendor';
            }
          },
        },
      },
    },
    server: {
      port: 5173,
      host: true,
      proxy: {
        '/api': {
          target: 'http://localhost:3001',
          changeOrigin: true,
        },
      },
    },
  };
});
