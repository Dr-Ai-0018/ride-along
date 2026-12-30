import { defineConfig } from 'vite'

/** 训练环境和考场打成两个能直接用 node 跑的文件，不带画面。 */
export default defineConfig({
  build: {
    ssr: true,
    outDir: 'dist-train',
    target: 'node22',
    rollupOptions: {
      input: { serve: 'train/serve.ts', exam: 'train/exam.ts' },
      output: { entryFileNames: '[name].mjs', chunkFileNames: '[name].mjs' },
    },
  },
})
