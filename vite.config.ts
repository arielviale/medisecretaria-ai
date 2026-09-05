import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

const isHttps = 
  process.env.VITE_HTTPS === 'true' || 
  process.env.HTTPS === 'true' || 
  process.env.npm_lifecycle_event === 'dev:https';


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


