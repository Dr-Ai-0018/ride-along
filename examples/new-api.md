# 在 New API 里加“去开车”按钮

New API 目前没有前端插件入口，需要改一处前端代码再重新构建。

开始前确认两件事：

- 系统设置里的数据看板是开着的。关着时 `/api/data/self` 没有数据，游戏会用虚构数据开局。
- 站点响应头没有 `Cross-Origin-Opener-Policy: same-origin`，游戏那边也没有。有的话两个标签页无法通信。

## 步骤

1. 在本项目里运行 `pnpm build:station`，把 `dist-station/station.js` 复制到 New API 的 `web/src/lib/station.js`。
2. 新建 `web/src/components/road-button.tsx`：

```tsx
import { api } from '@/lib/api'
// @ts-expect-error 这个脚本没有类型文件
import { myWeek, openRoad } from '@/lib/station'
import { useAuthStore } from '@/stores/auth-store'

const GAME = 'https://game.example.com/' // 换成你的游戏网址

export function RoadButton() {
  const user = useAuthStore((s) => s.auth.user)
  if (!user) return null
  const get = async (path: string) => (await api.get(path)).data.data
  return (
    <button
      type="button"
      onClick={() => openRoad(GAME, myWeek({ id: user.id, name: user.display_name || user.username }, get))}
    >
      去开车
    </button>
  )
}
```

3. 把 `<RoadButton />` 放到想要的页面上，重新构建前端。

`openRoad` 要在点击里直接调用，前面不要 `await`，否则浏览器会拦掉新标签。

## 有同车的人

`myWeek` 返回 `{ me, friends }`，`friends` 默认是空的，空位由虚构角色补上。你的站点能查到同伴的按小时用量时，用 `personOf(id, name, rows)` 逐个换算后放进 `friends`，最多 4 位。`rows` 的字段和 `/api/data/self` 一致：`created_at`、`model_name`、`count`、`quota`。

把别人的用量给同伴看之前，先征得本人同意。

同伴刚发了请求时，可以调 `openRoad` 返回值上的 `request(id)`，游戏里他会把下一罐氮气送来。

## 许可

New API 用 AGPLv3 并带有附加条款。改了它的前端再给别人用时，保留原有署名和项目链接，并提供改后的源码。
