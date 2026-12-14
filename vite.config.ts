import { defineConfig } from 'vite';

// base './' => build chạy được ở bất kỳ đường dẫn nào (GitHub Pages /MacPlan/, localhost, ...)
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1500 },
});
