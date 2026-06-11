# 地图可视化工具 — CLAUDE.md

## 项目概述

基于 Vue 3 + Cesium 的地图可视化工具，V2 重构中。从最小可运行单元开始，逐步累加功能。

设计文档：`docs/redesign-v2.md`

## 技术栈

- **前端**: Vue 3 + TypeScript + Vite 7 + Pinia
- **地图**: Cesium.js (vite-plugin-cesium)
- **样式**: 原生 CSS，不用 Tailwind
- **后端**: Express 5 + multer + tsx

## 启动命令

```bash
npm run dev:all      # 同时启动前端(5174) + 后端(3001)
npm run dev          # 仅前端
npm run dev:server   # 仅后端
npm run build        # 生产构建
```

访问地址：http://localhost:5174/

## 路由

- `/` — 主页（项目列表）
- `/editor` — 编辑器

## 数据架构（V2）

单文件存储：`server/data/projects/{projectId}/project.json`

```typescript
ProjectFile {
  meta: { id, title, colorScheme, createdAt, updatedAt }
  acts: Act[]          // 幕列表
  objects: SceneObject[] // 场景对象（含 track 内嵌）
  camera: CameraNode[] // 镜头轨道
}
```

类型定义：`src/types/project.ts`

## 关键文件

### 前端

| 文件 | 说明 |
|------|------|
| `src/types/project.ts` | 所有类型定义（ProjectFile、SceneObject、CameraNode、Act 等） |
| `src/stores/editor.ts` | 编辑器主状态（内存唯一数据源，手动保存） |
| `src/pages/HomePage.vue` | 项目列表页 |
| `src/pages/EditorPage.vue` | 编辑器主页面 |
| `src/components/MapArea.vue` | Cesium 地图容器 |
| `src/components/TimelineEditor.vue` | 时间轴编辑器（幕轨道 + 相机轨道） |
| `src/cesium/globalViewer.ts` | Cesium Viewer 管理 |
| `src/cesium/camera.ts` | 相机控制工具 |
| `src/cesium/cameraTransitions.ts` | 飞行方式插值（arc/orbit/zoom-out-in/dive） |

### 后端

| 文件 | 说明 |
|------|------|
| `server/index.ts` | Express 入口，端口 3001 |
| `server/routes/projects.ts` | 项目 CRUD（读写 project.json） |
| `server/routes/assets.ts` | 资产 CRUD |

## Cesium 注意事项

- `getOrCreateViewer` 是 async，`onMounted` 中需要 `await`
- Viewer 需要 `contextOptions.webgl.preserveDrawingBuffer: true`
- 用 `import * as Cesium from 'cesium'`，不用 `(window as any).Cesium`
- `globalViewer.ts` 管理所有 Viewer 实例，页面卸载时 `destroyAllViewers()`

## 编码规范

- 原生 CSS，不引入 UI 框架
- TypeScript strict 模式
- 前端 store 是唯一数据源，所有写操作改内存，用户手动点保存才写磁盘
- 组件保持最小，不过度抽象

## 当前实现状态（V2 第一阶段）

已完成：
- 新类型定义（`src/types/project.ts`）
- 前端 ProjectStore（`src/stores/editor.ts`）
- 服务端 project.json 读写接口
- 空 Cesium 地图（`MapArea.vue`）
- 时间轴编辑器骨架（幕轨道 + 相机轨道，拖拽缩放）
- 主页项目列表

待实现（按 redesign-v2.md 顺序）：
- 渲染层（poi + line + label 组件）
- 模板资产库
- 内置地理数据库
- Excel 导入流程
- AI 工作模式
