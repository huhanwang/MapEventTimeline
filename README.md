# 新闻时间线可视化工具

基于 Vue 3 + Cesium 的新闻事件时间线可视化平台，支持 3D 地图动画、媒体播放和录屏导出。

## 技术栈

- **前端框架**: Vue 3 + TypeScript + Vite
- **状态管理**: Pinia
- **地图渲染**: Cesium.js
- **样式**: 原生 CSS（像素级控制）

## 项目结构

```
event_timeline/
├── public/
│   └── events/
│       └── venezuela-raid-2026/     # 示例事件
│           ├── event.json           # 内容层数据
│           ├── scene.json           # 场景层数据
│           └── media/               # 媒体资源
├── src/
│   ├── types/                       # TypeScript 类型定义
│   ├── stores/                      # Pinia 状态管理
│   ├── utils/                       # 工具函数
│   ├── cesium/                      # Cesium 封装
│   ├── composables/                 # 可复用逻辑
│   └── components/                  # Vue 组件
└── docs/                            # 设计文档
```

## 当前状态

项目已经从早期录屏 Demo 演进为完整工程，当前主线能力包括：

- `Home`：项目列表 / 项目加载
- `Studio`：粘贴策划内容，AI 生成项目初稿
- `Editor`：主轴、相机、对象、路径、媒体、审阅面板编辑
- `Preview`：播放预览与导出入口
- `Server`：项目、资产、导出、Review、AI 接口

当前仓库已统一到新的双文件模型：

- `event.json`：内容层（`spine` / `objects` / `paths`）
- `scene.json`：编排层（`spineTrack` / `cameraTrack` / `objectTracks` / `audioTracks` / `imageTracks`）

**运行方式：**
```bash
npm run dev:all
```

访问 http://localhost:5174/

同时会启动：
- 前端编辑器：http://localhost:5174/
- 本项目服务端：http://localhost:3001/

地理数据选择与完整 GeoJSON 加载由外部 Geo Explorer 服务提供，默认地址为 http://localhost:5173/ ，也可通过 `VITE_GEO_BASE_URL` 覆盖。

- `/` - 主页
- `/studio/:id` - AI 生成工作台
- `/editor` - 编辑器
- `/preview` - 播放预览

**已实现功能：**
- ✅ 项目创建 / 保存 / 加载
- ✅ 主轴、相机、对象、路径编辑
- ✅ 音频轨道、图片/视频叠加轨道
- ✅ Studio AI 生成入口
- ✅ Review 分析与问题列表
- ✅ 预览播放
- ✅ 视频导出

**当前工程状态：**
- ✅ 前端生产构建通过（`npm run build`）
- ✅ 服务端 TypeScript 检查通过（`npx tsc --project tsconfig.server.json --noEmit`）
- ⚠️ 文档仍有部分历史内容未完全清理，优先以 `src/types/event.ts` / `src/types/scene.ts` 为准

## 开发进度

### Phase 1 — 录屏展示页面 ✅ 已完成

**核心组件：**
- ✅ `RecordingView.vue` - 顶层容器（1080×1920 竖屏布局）
- ✅ `MapArea.vue` - 上方地图区域（可调整比例 20%-80%）
- ✅ `CardArea.vue` - 下方卡片区域
- ✅ `TimelineBar.vue` - 横向时间轴（节点可点击切换）
- ✅ `InfoRow.vue` - 元信息行（时间+地点+标题）
- ✅ `MediaBlock.vue` - 媒体播放块（视频/图片/混合/无媒体）
- ✅ `EventBadge.vue` - 地图左上角事件标签

**数据层：**
- ✅ `types/event.ts` - EventData, EventNode, EventEntity 类型定义
- ✅ `types/scene.ts` - SceneData, CameraKeyframe, Effect 类型定义
- ✅ `stores/event.ts` - 事件数据加载
- ✅ `stores/playback.ts` - 播放状态管理

**Cesium 集成：**
- ✅ `cesium/initCesium.ts` - Viewer 异步初始化（暗色卫星底图）
- ✅ `cesium/camera.ts` - flyToCamera, setCameraImmediate, trackEntity
- ✅ `cesium/entities.ts` - addPOI, addTrailLine, addAreaPolygon
- ✅ `cesium/effects.ts` - addPulseEffect, addArcLine

**播放引擎：**
- ✅ `composables/useNodeScheduler.ts` - 节点时长计算和切换调度（rAF 驱动）
- ✅ `utils/timeFormat.ts` - formatTimestamp
- ✅ `utils/durationCalc.ts` - 自动时长计算
  - 纯视频 = 视频时长
  - 纯图片 = 张数 × 8s
  - 混合 = 视频时长 + 图片张数 × 8s
  - 无媒体 = 18s

**示例数据：**
- ✅ `public/events/venezuela-raid-2026/event.json` - 6 节点示例事件
- ✅ `public/events/venezuela-raid-2026/scene.json` - 场景配置
- ✅ `public/events/venezuela-raid-2026/media/` - 占位媒体文件

**构建状态：** ✅ 无 TypeScript 错误，可正常运行

---

### Phase 2 — 可视化编辑器 ✅ 主体已完成

详细设计见 `docs/editor-design.md`

**Phase 2a — 核心骨架** ✅ 已完成
- ✅ 安装 Vue Router，配置路由（主页/编辑器/预览）
- ✅ 主页：加载 event.json/scene.json，记录最近文件
- ✅ 编辑器页面框架（地图 + 右侧面板 + 底部时间轴）
- ✅ 摄像头实时读取 + 记录关键帧
- ✅ 导出 scene.json（File System Access API + 降级方案）
- ✅ 编辑器状态管理（editorStore）
- ✅ 场景数据加载和保存

**Phase 2b — 实体编辑** ✅ 已完成
- ✅ 地图上点击放置 POI/图标/模型
- ✅ 拖拽移动实体
- ✅ 右侧面板编辑实体属性（名称/类型/坐标/图标/阵营）
- ✅ 实体选中高亮显示
- ✅ 删除实体功能
- ✅ 地图交互处理器（EntityInteractionHandler）
- ✅ 导出 event.json（同步更新实体数据）

**Phase 2c — 轨迹动画** ✅ 已完成
- ✅ 轨迹编辑状态管理（editorStore）
- ✅ 路径点数据结构（PathKeyframe）
- ✅ 路径可视化渲染（pathVisualization.ts）
- ✅ 编辑器 UI 集成（轨迹编辑面板）
- ✅ 地图点击添加路径点
- ✅ 路径点参数编辑（时间/高度/朝向）
- ✅ 路径点选中/删除功能
- ✅ 插值方式选择（linear/hermite/lagrange）
- ✅ 轨迹可视化（路径线 + 路径点标记）

**Phase 2d — 特效编辑** ✅ 已完成
- ✅ 特效状态管理（editorStore）
- ✅ 地图点击放置特效（pulse/area/arc）
- ✅ 特效列表显示（当前节点）
- ✅ 特效编辑面板（触发时机/延迟/持续时间）
- ✅ 特效参数编辑（颜色/半径等）
- ✅ 特效选中/删除功能
- ✅ 三种特效类型支持（脉冲/区域/弧线）

**Phase 2e — 完整预览** ✅ 已完成
- ✅ 编辑器内一键进入播放预览
- ✅ 预览时使用编辑器当前数据
- ✅ 预览页面加载 sceneData / project 数据

---

### Phase 3 — 高级功能 ✅ 已落地一部分

- ✅ AI 生成 / MCP 工具链
- ✅ 视频导出
- ✅ 多比例预览（16:9 / 9:16 / 4:3 / 1:1）
- ⬜ 继续完善主流程与数据资产能力

## 数据格式

### event.json（内容层）

```json
{
  "eventId": "event-id",
  "title": "事件标题",
  "category": "military",
  "objects": [
    {
      "id": "entity-1",
      "type": "poi",
      "name": "地点名称",
      "coords": { "lon": -66.8792, "lat": 10.4806 }
    }
  ],
  "spine": [
    {
      "id": "node-01",
      "sequence": 1,
      "title": "节点标题",
      "timestamp": "2026-01-03T00:30:00Z",
      "location": {
        "name": "地点",
        "lon": -66.0,
        "lat": 15.0
      },
      "media": {
        "video": { "src": "/path/to/video.mp4", "duration": 22 },
        "images": [
          { "src": "/path/to/image.jpg", "caption": "图片说明" }
        ]
      }
    }
  ],
  "paths": []
}
```

### scene.json（场景层）

```json
{
  "eventId": "event-id",
  "spineTrack": [
    {
      "spineId": "node-01",
      "startTime": 0,
      "duration": 20
    }
  ],
  "cameraTrack": [
    {
      "id": "cam-node-01",
      "startTime": 0,
      "duration": 20,
      "position": { "lon": -66.0, "lat": 15.0, "height": 2000000 },
      "orientation": { "heading": 0, "pitch": -45, "roll": 0 },
      "transition": { "type": "fly", "duration": 2 }
    }
  ],
  "objectTracks": [],
  "audioTracks": [],
  "imageTracks": []
}
```

最新类型定义请以以下文件为准：

- `src/types/event.ts`
- `src/types/scene.ts`

旧文档中若出现 `nodes / entities / cameras / effects` 等字段名，均属于历史结构。

## 开发说明

### 节点播放状态机

每个节点有三个阶段：
1. **ENTER** (默认 2s): 相机 flyTo 动画
2. **ACTIVE** (自动计算): 媒体播放 + 特效展示
3. **EXIT** (默认 1s): 过渡到下一节点

### 时长计算规则

```typescript
// 纯视频
active = video.duration

// 纯图片
active = images.length × defaultImageDwell (默认 8s)

// 视频 + 图片
active = video.duration + images.length × defaultImageDwell

// 无媒体
active = noMediaDuration (默认 18s)
```

### Cesium 初始化注意事项

```typescript
// initCesium 是异步函数
export async function initCesium(container: HTMLElement): Promise<Cesium.Viewer> {
  // ...
  viewer.imageryLayers.addImageryProvider(
    await Cesium.IonImageryProvider.fromAssetId(3954)
  )
  return viewer
}

// 在组件中使用
onMounted(async () => {
  viewer = await initCesium(mapContainer.value)
})
```

### TypeScript 类型安全

模板中访问可能为 `undefined` 的属性时，需要用 `v-if` 保护：

```vue
<template>
  <div v-if="mode === 'video' && media?.video">
    <video :src="media.video.src"></video>
  </div>
</template>
```

## 示例数据

项目包含一个完整的示例事件 `venezuela-raid-2026`，包含 6 个节点：
1. 战略部署（3 张图片）
2. 战机起飞（2 张图片）
3. 突袭行动（1 个视频）
4. 目标控制（无媒体）
5. 防空瘫痪（1 个视频 + 2 张图片）
6. 撤离完成（1 张图片）

## 浏览器兼容性

- Chrome 90+
- Firefox 88+
- Safari 14+
- Edge 90+

需要支持：
- ES2020
- WebGL 2.0
- CSS Grid
- Async/Await

## 许可证

MIT
