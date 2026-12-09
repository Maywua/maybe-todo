# App Icons

统一图标源文件目录。

## 规范

- 画布：`16 × 16`
- 像素网格：`8 × 8`，每个逻辑像素为 `2 × 2`
- 颜色：`currentColor`
- 填充：实心像素块
- 描边：无
- 圆角：无
- 渲染：`shape-rendering="crispEdges"`
- 设计风格：低精度、方块像素、无抗锯齿圆角
- 渲染入口：`src/assets/icons/Icon.tsx`
- 业务组件入口：`src/components/icons.tsx`

## 图标清单

| 文件 | 组件 | 用途 |
| --- | --- | --- |
| `menu.svg` | `MenuIcon` | 功能菜单 |
| `plus.svg` | `PlusIcon` | 新建 |
| `close.svg` | `CloseIcon` | 关闭 |
| `lock.svg` | `LockIcon` | 锁定 |
| `arrow-left.svg` | `ArrowLeftIcon` | 返回、收起 |
| `filter.svg` | `FilterIcon` | 类型筛选 |
| `check.svg` | `CheckIcon` | 选中、完成 |
| `minimize.svg` | `MinimizeIcon` | 最小化窗口 |
| `maximize.svg` | `MaximizeIcon` | 最大化窗口 |
| `restore.svg` | `RestoreIcon` | 还原窗口 |
| `home.svg` | `HomeIcon` | 首页 |
| `settings.svg` | `SettingsIcon` | 设置 |
| `trash.svg` | `TrashIcon` | 回收站、删除 |
| `info.svg` | `InfoIcon` | 关于、信息 |
| `note.svg` | `NoteIcon` | 笔记类型 |
| `todo.svg` | `TodoIcon` | 待办类型 |
| `snippet.svg` | `SnippetIcon` | 小记类型 |
| `appearance.svg` | `AppearanceIcon` | 外观设置 |
| `power.svg` | `PowerIcon` | 退出 |
| `drag-handle.svg` | — | 块拖拽手柄 |
