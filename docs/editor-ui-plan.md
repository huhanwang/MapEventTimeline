# 编辑器 UI 重构计划

> 状态：实施中
> 日期：2026-04-16

---

## 一、设计目标

解决对象多时时间轴难以管理的问题，参考 Unity Hierarchy 面板设计，将对象管理与时间编辑分离。

---

## 二、整体布局

```
┌──────────────────────────────────────────────────────┐
│ 顶部工具栏  ← 主页 | 标题 | 预览 | 保存              │
├──────────────────────────────────────────────────────┤
│ 地图工具条  POI|图标|区域|路径|战术 | 3D|2D|⛰|📍|👁 │
├──────────────┬──────────────────────┬────────────────┤
│ Hierarchy    │                      │                │
│ 🔍 搜索...   │   地图区域           │  属性面板      │
│ ▼ 静态要素   │                      │  tab: 属性/    │
│   北宁铁路   │                      │  Agent         │
│   辽河       │                      │                │
│ ▼ 廖兵团     │                      │                │
│   icon       │                      │                │
│   控制区     │                      │                │
│ 塔山防线     │                      │                │
├──────────────┴──────────────────────┴────────────────┤
│ 时间轴（可拖拽调高）                                  │
│  幕     [幕1·25s][幕2·20s][幕3·20s]                  │
│  相机   [cam-1  ][cam-2  ][cam-3  ]                  │
│  ─────────────────────────────────────────────────── │
│  廖兵团  ████  ████  ████   ← 选中对象的 track       │
│   icon   ████  ████  ████   ← children 也展开        │
│   控制区 ████  ████  ████                            │
└──────────────────────────────────────────────────────┘
```

---

## 三、核心设计决策

### 3.1 Group = SceneObject（无组件的容器）

Group 不是独立概念，就是没有挂载组件的 SceneObject，children 就是组内对象。
数据结构不需要改动，创建时 components 为空即可。

```
静态地理要素（SceneObject，components: []）
  ├ 北宁铁路（SceneObject，components: [geo]）
  └ 辽河（SceneObject，components: [geo]）

廖兵团（SceneObject，components: [circle, label]）
  ├ icon（SceneObject，components: [icon]）
  └ 控制区（SceneObject，components: [polygon]）
```

### 3.2 时间轴只显示选中对象的 track

- 无选中 → 只显示幕轨道 + 相机轨道
- 选中对象 → 额外显示该对象及其所有 children 的 track 块
- 选中 Group → 显示组内所有对象的 track 块

### 3.3 视图控制移到地图工具条右侧

原左侧边栏（40px）的 3D/2D、地形、重置、全显按钮，移到地图工具条最右侧，
左侧空间全部给 Hierarchy 面板（180px，可拖拽调宽）。

### 3.4 面板宽度可拖拽

- Hierarchy 面板右边缘：拖拽调宽（min 140px，max 300px）
- 属性面板左边缘：拖拽调宽（min 240px，max 400px）
- 时间轴顶部边缘：拖拽调高（min 120px，max 500px）

---

## 四、组件设计

### HierarchyPanel.vue（新建）

```typescript
props: {
  objects: SceneObject[]       // 顶层对象列表
  selectedId: string | null
}

emits: {
  'select': (id: string)
  'create-group': (parentId?: string)
  'create-object': (parentId?: string)
  'delete': (id: string)
  // P1: 'reparent': (id: string, newParentId: string | null)
}
```

内部用递归组件 HierarchyNode 渲染树形结构：
- 展开/折叠箭头（有 children 才显示）
- 图标（📁容器 / 📍点 / ─线 / ⬡面 / 🎯复合对象）
- 名称（双击可改名）
- 选中高亮
- 搜索时高亮匹配文字

### TimelineEditor.vue（改动）

新增 props：
```typescript
selectedObject: SceneObject | null
```

时间轴底部新增对象轨道区：
- 分隔线区分"全局轨道"和"对象轨道"
- 对象轨道显示 selectedObject 及其 children 的 track 块
- track 块：可拖动（调 startTime）、右边缘可拉伸（调 duration）
- 点击 track 块 → 属性面板显示该 TrackNode 的属性（P1）

### EditorPage.vue（改动）

- 左侧 map-sidebar → HierarchyPanel（180px）
- 地图工具条右侧加视图控制按钮组
- 传 selectedObject 给 TimelineEditor
- 三个可拖拽分隔条：hierarchy右边 / 属性面板左边 / 时间轴顶部

---

## 五、实现顺序

### 第一步：布局重构（当前）
- [x] 地图工具条 + 视图控制移到工具条右侧
- [x] HierarchyPanel.vue + HierarchyNode.vue（递归树、搜索、右键菜单、重命名）
- [x] 三个拖拽条（hierarchy宽 / 属性面板宽 / 时间轴高）
- [x] 预览模式占位（isPreviewMode 切换）

### 第二步：HierarchyPanel 功能
- [x] 递归渲染对象树（支持无限嵌套）
- [x] 展开/折叠
- [x] 点击选中 → 属性面板联动
- [x] 搜索过滤（实时，支持名称/语义类型）
- [x] 右键菜单（新建对象/新建分组/删除/重命名）
- [ ] 拖拽改层级（reparent）P1

### 第三步：TimelineEditor 对象轨道
- [x] 接收 selectedObject，底部显示其 track 块
- [x] children 缩进显示
- [x] track 块右边缘拉伸（调 duration）
- [x] 幕块用正确的 startTime/duration（修复均分 bug）
- [x] track 块拖动（调 startTime）
- [x] 新建 track 块（点击空白区域）

### 第四步：地图交互
- [x] 地图对象点击选中（点击地图上的对象 → Hierarchy + 属性面板联动）
- [x] POI 工具：点击地图创建 circle+label 对象
- [x] 区域工具：点击地图逐点绘制 polygon，双击完成
- [x] 路径工具：点击地图逐点绘制 line，双击完成
- [x] 模式提示条（工具激活时显示操作提示，Esc 取消）

### 第五步：完善（P1）
- [x] Hierarchy 拖拽改层级（reparent）
- [x] track 块点击 → 属性面板显示 TrackNode 属性
- [x] 关键帧编辑视图（双击 track 块进入）— 双击打开 TrackPanel，显示关键帧列表

---

## 六、暂不实现

- 音频轨道（待设计）
- 媒体轨道（待设计）
- Agent 面板（待 AI 接口设计完成）
- 导出视频（直接移植 base 代码）

---

## 七、性能优化待办

### 渲染层优化：entity 原地更新（`src/cesium/renderObjects.ts`）

**问题**：当前 `renderScene` 每帧执行 `viewer.entities.removeAll()` + 全量重建，导致播放时图形更新明显滞后于标注。

**根本原因**：label 是 billboard 类型重建快，polygon/ellipse 需要重新三角化 GPU buffer，开销大。

**优化方案**：

1. 维护 `entityMap: Map<string, Cesium.Entity>`，key 为 `${objId}:${compIndex}:${compType}`
2. 区分两种更新路径：
   - `objects` 集合变化（增删对象）→ 做 entity 增删
   - `currentTime` 变化 → 只更新 entity 属性（position、semiMajorAxis、positions 等），不删除重建
3. 不可见对象用 `entity.show = false` 控制，避免删除重建
4. 只有涉及形状点集变化的插值（polygon points、line points）才需要重建 hierarchy/positions，其余属性（位置、半径、透明度、颜色）直接 `.setValue()` 或赋值

**实现要点**：
- `renderComponent` 拆成 `createEntity(comp, ...)` 和 `updateEntity(entity, comp, ...)` 两个路径
- `renderScene` 入口接收上一帧的 entityMap，做 diff 后决定 create/update/hide
- MapArea 的 watch 拆成两个：`objects` 变化触发全量 sync，`currentTime` 变化只触发属性 update
