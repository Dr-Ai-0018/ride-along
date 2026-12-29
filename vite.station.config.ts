import { defineConfig } from 'vite'

// 站点侧脚本单独出一个小文件，给 New API 这类用量站引用。
export default defineConfig({
  build: {
    outDir: 'dist-station',
    lib: { entry: 'src/bridge/station.ts', formats: ['es'], fileName: () => 'station.js' },
  },
})
