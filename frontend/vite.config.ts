import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 배포 조건: 외부 요청은 nginx → 9507(이 서버). /api 는 여기서 127.0.0.1:9527 로 넘긴다. dev·preview 같은 설정.
const shared = {
  host: true,
  port: 9507,
  strictPort: true,
  allowedHosts: ['p7.axcamp.com'],
  proxy: { '/api': { target: 'http://127.0.0.1:9527', changeOrigin: false } },
};
export default defineConfig({ plugins: [react()], server: shared, preview: shared, build: { outDir: 'dist', sourcemap: false } });
