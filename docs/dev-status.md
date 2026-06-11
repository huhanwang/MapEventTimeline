# 开发状态总结

> 更新日期：2026-04-16
> 阶段：V2 第一阶段完成，编辑器 UI 基本成型

---

## 一、整体进度

```
redesign-v2.md 规划的七个阶段：

✅ 第一阶段：最小可验证版本   — 完成
✅ 第四阶段：编辑器           — 基本完成（布局/交互已通，细节待打磨）
⬜ 第二阶段：模板体系          — 未开始
⬜ 第三阶段：输入流程（Excel） — 未开始
⬜ 第五阶段：AI 工作模式       — 未开始
⬜ 第六阶段：动画系统          — 数据结构已设计，渲染层已实现，编辑器待完善
⬜ 第七阶段：学习能力          — 未开始
```

---

## 二、当前编辑器布局

```
┌──────────────────────────────────────────────────────────────┐
│ 顶部工具栏：← 主页 | 项目标题 | ● 未保存 | ▶ 预览 | 保存    │
├──────────────────────────────────────────────────────────────┤
│ 地图工具条：POI | 图标▾ | 模型▾ | 区域▾ | 道路▾ | 水系▾ |   │
│             路径▾ | 战术▾  ‖  🌐3D | ⛰地形 | ⌂重置 | 👁全显 │
├──────────────┬───────────────────────┬───────────────────────┤
│ Hierarchy    │                       │  属性面板             │
│ 🔍 搜索...   │   Cesium 地图         │  [属性] [Agent]       │
│ [+对象][+组] │                       │                       │
│ ▼ 静态要素   │   ← 点击对象选中      │  根据选中类型显示：   │
│   北宁铁路   │   ← POI/区域/路径工具 │  ActPanel             │
│   辽河       │     点击地图创建对象  │  CameraPanel          │
│ ▼ 廖兵团     │                       │  ObjectPanel          │
│   icon       │   模式提示条（工具    │  TrackPanel           │
│   控制区     │   激活时显示，Esc取消）│                       │
│ 塔山防线     │                       │                       │
│              │                       │  ← 宽度可拖拽         │
│ ← 宽度可拖拽 │                       │    min 240 / max 420  │
│   min 140    │                       │                       │
│   max 320    │                       │                       │
├──────────────┴───────────────────────┴───────────────────────┤
│ ← 时间轴高度可拖拽（min 120 / max 500）                       │
│ 时间轴                                                        │
│  ▶ ⏹  0:00 / 1:30  [+ 相机节点]  [－ 100% ＋]               │
│  ─────────────────────────────────────────────────────────── │
│  幕    [  幕1·25s  ][  幕2·20s  ][  幕3·30s  ]               │
│  📷    [cam-1     ][cam-2     ][cam-3     ]                   │
│  ─── 廖兵团 ──────────────────────────────────────────────── │
│  廖兵团  [████]        [████]                                 │
│   icon   [████]        [████]                                 │
│   控制区 [████]        [████]                                 │
└──────────────────────────────────────────────────────────────┘
```

三个可拖拽分隔条：
- Hierarchy 右边缘（调宽）
- 属性面板左边缘（调宽）
- 时间轴顶部边缘（调高）

---

## 三、已实现功能清单

### 3.1 数据层

| 模块 | 文件 | 状态 |
|------|------|------|
| 类型定义 | `src/types/project.ts` | ✅ 完整，与 keyframe-design.md 对齐 |
| 编辑器 Store | `src/stores/editor.ts` | ✅ Act/Camera/Object/Track 全部操作，支持递归 children |
| 后端读写 | `server/routes/projects.ts` | ✅ GET/PUT project.json |
| 测试数据 | `server/data/projects/test-liaoshen/` | ✅ 辽沈战役示例 |

### 3.2 渲染层

| 组件类型 | 状态 | 备注 |
|----------|------|------|
| circle | ✅ | 支持 keyframe 插值 |
| polygon | ✅ | geo/local 坐标系 |
| line | ✅ | 含 railway/blockade |
| label | ✅ | pixelOffset |
| rings | ✅ | 同心圆 |
| icon | ⬜ | 待实现（需资产库） |
| model | ⬜ | 待实现（需资产库） |
| geo | ⬜ | 待实现（需地理数据库） |

### 3.3 编辑器 UI

| 功能 | 状态 | 备注 |
|------|------|------|
| 整体布局 | ✅ | 四区域 + 三拖拽条 |
| 顶部工具栏 | ✅ | 主页/标题/预览/保存 |
| 地图工具条 | ✅ | 放置工具 + 视图控制 |
| Hierarchy 面板 | ✅ | 递归树、搜索、右键菜单、重命名 |
| 地图区域 | ✅ | Cesium，支持工具交互 |
| 属性面板 | ✅ | tab 切换，四种面板 |
| 时间轴 | ✅ | 幕/相机/对象轨道，缩放/拖拽 |
| 预览模式 | ⬜ | 占位，待实现 |

### 3.4 地图交互

| 功能 | 状态 |
|------|------|
| 点击地图对象 → 选中（Hierarchy + 属性面板联动） | ✅ |
| POI 工具（单击创建 circle+label） | ✅ |
| 区域工具（多点绘制 polygon，双击完成） | ✅ |
| 路径工具（多点绘制 line，双击完成） | ✅ |
| 绘制预览（黄色虚线/多边形） | ✅ |
| 模式提示条 + Esc 取消 | ✅ |

### 3.5 时间轴交互

| 功能 | 状态 |
|------|------|
| 幕轨道（点击选中，显示 ActPanel） | ✅ |
| 相机轨道（点击/拖动/右边缘缩放） | ✅ |
| 对象轨道（选中对象时显示，含 children 缩进） | ✅ |
| track 块拖动（调 startTime） | ✅ |
| track 块右边缘拉伸（调 duration） | ✅ |
| 点击空白区域新建 track 块 | ✅ |
| 点击 track 块 → TrackPanel | ✅ |
| 双击 track 块 → TrackPanel（含关键帧列表） | ✅ |
| 时间轴缩放（滚轮/按钮） | ✅ |
| 播放头拖拽 | ✅ |

### 3.6 属性面板

| 面板 | 文件 | 功能 |
|------|------|------|
| ActPanel | `panels/ActPanel.vue` | 标题/旁白/时长编辑 |
| CameraPanel | `panels/CameraPanel.vue` | 位置/朝向/飞行方式，捕获当前视角 |
| ObjectPanel | `panels/ObjectPanel.vue` | 名称/坐标/样式/组件列表 |
| TrackPanel | `panels/TrackPanel.vue` | startTime/duration/baseTransform/baseStyle/关键帧列表 |

---

## 四、已知问题 / 待打磨

### 功能层面

1. **Hierarchy 拖拽改层级（reparent）** — 未实现，P1
2. **关键帧编辑器** — TrackPanel 只显示关键帧列表，无法编辑，需专门设计
3. **ObjectPanel 组件编辑** — 目前只显示组件类型列表，无法修改组件参数（如 circle.radius）
4. **道路/水系工具** — 工具按钮存在，但创建逻辑与路径相同，未区分类型
5. **图标/模型工具** — 按钮存在，点击无效果（依赖资产库）
6. **战术工具** — 按钮存在，未实现
7. **预览模式** — 占位，未实现

### 数据层面

8. **SceneObject.transform 必填** — 类型定义中 transform 是必填字段，但创建对象时有时会漏填，需检查
9. **track 块重叠** — 同一对象多个 track 块可能时间重叠，目前无校验
10. **幕时长联动** — 修改幕时长后，对象 track 块不会自动跟随调整

### 渲染层面

11. **对象点击选中精度** — Cesium pick 依赖 entity id 格式 `{objectId}:{compIndex}:{type}`，需确认 renderObjects.ts 是否正确设置
12. **keyframe 插值** — 渲染层已实现，但编辑器中无法直观验证

---

## 五、下一步优先级

### P0（核心功能，影响基本可用性）

1. **ObjectPanel 组件参数编辑** — 至少支持 circle.radius、label.text、line.width
2. **对象点击选中验证** — 跑通完整链路：点击地图 → Hierarchy 高亮 → 属性面板显示
3. **测试数据验证** — 加载 test-liaoshen 项目，确认渲染正确

### P1（重要，影响使用体验）

4. **Hierarchy reparent** — 拖拽改父子关系
5. **关键帧编辑器** — 至少支持 transform 关键帧（位置动画）
6. **预览模式** — 播放时隐藏编辑 UI，全屏地图

### P2（后续阶段）

7. **模板资产库** — 见 redesign-v2.md 第五章
8. **Excel 导入流程** — 见 redesign-v2.md 第七章
9. **AI 工作模式** — 见 redesign-v2.md 第八章

---

## 六、文件结构速查

```
src/
├── types/project.ts          # 所有类型定义
├── stores/editor.ts          # 编辑器 Store（唯一数据源）
├── pages/
│   ├── HomePage.vue          # 项目列表
│   └── EditorPage.vue        # 编辑器主页面
├── components/
│   ├── HierarchyPanel.vue    # 对象树面板
│   ├── HierarchyNode.vue     # 递归树节点
│   ├── MapArea.vue           # Cesium 地图
│   ├── TimelineEditor.vue    # 时间轴
│   └── panels/
│       ├── ActPanel.vue
│       ├── CameraPanel.vue
│       ├── ObjectPanel.vue
│       └── TrackPanel.vue
└── cesium/
    ├── globalViewer.ts       # Viewer 管理
    ├── camera.ts             # 相机控制
    ├── cameraTransitions.ts  # 飞行插值
    └── renderObjects.ts      # 渲染层

server/
├── index.ts                  # Express 入口（3001）
├── routes/
│   ├── projects.ts           # 项目 CRUD
│   └── assets.ts             # 资产 CRUD
└── data/
    ├── projects.json         # 项目列表索引
    └── projects/
        └── test-liaoshen/
            └── project.json  # 辽沈战役测试数据

docs/
├── redesign-v2.md            # V2 总体设计
├── keyframe-design.md        # 关键帧系统设计
├── project-json-spec.md      # 数据结构规范
├── editor-ui-plan.md         # 编辑器 UI 计划（含进度）
└── dev-status.md             # 本文件
```

---

## 七、技术决策备忘

| 决策 | 结论 | 原因 |
|------|------|------|
| 数据存储 | 单文件 project.json | 原子性好，调试方便 |
| 前端状态 | Pinia store，手动保存 | AI 批量操作原子化，用户可撤销 |
| 坐标系 | 绝对秒数，不绑定幕 | 幕时长变化不影响对象 track |
| Group 概念 | components 为空的 SceneObject | 不引入新类型，数据结构简单 |
| 时间轴显示 | 选中对象才显示其 track | 对象多时不会乱 |
| 颜色方案 | side 映射 + 显式 color 覆盖 | 阵营统一管理，局部可覆盖 |
| TrackNode | 内嵌 keyframes（完整版） | 见 keyframe-design.md |
