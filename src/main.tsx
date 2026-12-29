import { useRecords } from './records'
import '@fontsource/barlow-condensed/latin-500.css'
import '@fontsource/barlow-condensed/latin-600.css'
import { createRoot } from 'react-dom/client'
import * as session from './session'
import { LEVELS, usePerf } from './perf'
import { link } from './bridge/link'
import { watchErrors } from './feedback'
import { App } from './ui/App'
import './ui/style.css'
import './ui/touch.css'

watchErrors()
link()
// 截图和自动检查用；正常打开没有这个入口。
if (location.hash === '#lab')
  Object.assign(window, {
    nc: { ...session, records: useRecords, perf: usePerf },
    ncDrop: () =>
      usePerf.setState((s) => ({ quality: 'sharp', level: Math.min(LEVELS.length - 1, s.level + 1) })),
  })
createRoot(document.getElementById('root')!).render(<App />)
