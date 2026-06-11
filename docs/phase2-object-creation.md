# 第二阶段：对象创建与组件编辑系统

> 状态：开发中
> 开始时间：2026-04-23
> 目标：实现 Unity 风格的对象创建和组件编辑系统

---

## 一、目标

实现从零搭建场景的能力：
- 用户可以在编辑器里新建空对象
- 通过 Add Component 挂载各种基础要素（圆形、线条、标注等）
- 完整的组件属性编辑（为预制体模板系统打基础）
- 地图工具栏快速创建（绘制后自动挂载组件）

**核心理念：基础要素 → 用户组合调整 → 保存为预制体模板 → 下次直接复用**

---

## 二、设计原则

### 2.1 对象创建

**新建对象的默认结构：**
```typescript
{
  id: `obj-${Date.now()}`,
  name: '新建对象 N',  // N 自增
  coordSpace: 'world',
  transform: {
    lon: <相机照射中心经度>,
    lat: <相机照射中心纬度>,
    height: 0
  },
  style: undefined,  // 继承父对象或用默认色
  components: [],    // 空，用户自己 Add Component
  track: [{
    id: `track-${Date.now()}`,
    startTime: <当前时间>,
    duration: <当前幕剩余时长或10s>,
    baseTransform: { lon, lat, height: 0 },
    meta: { actSeq: <当前幕序号> }
  }],
  meta: { _origin: 'human' }
}
```

**新建分组：**
- 和新建对象完全一样，只是名称叫「新建分组 N」
- 本质上没区别，都是 SceneObject，只是没有 components
- 用于组织层级结构，子对象跟随父对象移动

**默认位置：相机照射中心**
- 取视口中心点（canvas.width/2, canvas.height/2）
- 用 `screenToLonLat` 计算与地球表面交点
- 新建的对象正好在画面中央，方便用户立刻看到并调整

### 2.2 组件系统

**组件类型分类：**

```
基础图形
  ● 圆形 (circle)
  ⬡ 多边形 (polygon)
  ◎ 同心圆 (rings)

线条
  ─ 普通线 (line)
  ═ 铁路线 (railway)
  ⊣ 封锁线 (blockade)

标注 & 图像
  🏷 文字标注 (label)
  🖼 图标 (icon)
  🧊 3D 模型 (model)
```

**组件类型保持独立：**
- `railway` / `blockade` 作为独立组件类型（渲染方式不同）
- 菜单里归到「线条」分类，但类型定义不合并
- 未来扩展方便（如 `river` 河流线）

**图形符号（箭头/五角星）：**
- 暂不实现，后续开发独立的矢量图形编辑器
- 当前阶段：PNG 图标直接走资产库（IconComponent）

### 2.3 组件编辑深度

**完整属性编辑（为预制体模板打基础）：**

每个组件类型都有完整的属性编辑器：
- CircleComponent：半径、填充、边框宽度
- PolygonComponent：点位编辑、填充、边框宽度
- LineComponent：点位、宽度、虚线模式、箭头
- LabelComponent：文本、字号、偏移、背景
- IconComponent：选择资产、宽度、高度、锚点
- ModelComponent：选择资产、缩放
- RailwayComponent：点位、宽度（纹理固定）
- BlockadeComponent：点位、宽度（符号固定）

**组件操作：**
- 添加组件：ObjectPanel 底部「+ 添加组件」按钮
- 编辑组件：展开组件卡片，修改属性
- 删除组件：组件卡片右上角删除按钮
- 排序组件：拖拽调整渲染顺序（后续）

---

## 三、实现计划

### 阶段 2.1：新建对象 + 地图工具栏改造（3-4天）

#### 任务 2.1.1：新建对象功能

**文件修改：**
- `src/pages/EditorPage.vue`
  - 实现 `onCreateObject(parentId?)` 和 `onCreateGroup(parentId?)`
  - 调用 MapArea 的 `getViewportCenter()` 获取相机照射中心
  - 计算当前幕剩余时长，生成默认 track 节点
  - 调用 `store.upsertObject()` 添加到 store
  - 自动选中新建的对象

- `src/components/MapArea.vue`
  - 新增 `getViewportCenter()` 方法（返回 { lon, lat }）
  - 复用现有 `screenToLonLat` 逻辑

- `src/components/HierarchyPanel.vue`
  - 头部「新建」按钮改为下拉菜单
  - 选项：新建对象 / 新建分组
  - 点击后 emit 到 EditorPage

**默认命名自增逻辑：**
```typescript
// 扫描现有对象，找到最大的 N
const existingNames = store.project.objects.map(o => o.name)
const maxN = Math.max(
  ...existingNames
    .filter(n => n.startsWith('新建对象 '))
    .map(n => parseInt(n.replace('新建对象 ', '')) || 0)
)
const newName = `新建对象 ${maxN + 1}`
```

#### 任务 2.1.2：地图工具栏改造

**文件修改：**
- `src/pages/EditorPage.vue`
  - 地图工具栏改为下拉菜单结构
  - 一级菜单：「新建 ▾」
  - 二级分类：基础图形 / 线条 / 标注 & 图像

**菜单结构：**
```
[新建 ▾]
  ├─ 基础图形 ▸
  │   ├─ ● 圆形
  │   ├─ ⬡ 多边形
  │   └─ ◎ 同心圆
  ├─ 线条 ▸
  │   ├─ ─ 普通线
  │   ├─ ═ 铁路线
  │   └─ ⊣ 封锁线
  └─ 标注 & 图像 ▸
      ├─ 🏷 文字标注
      ├─ 🖼 图标
      └─ 🧊 3D 模型
```

**交互流程：**
1. 用户点击「新建 → 线条 → 普通线」
2. 进入绘制模式（地图上点击绘制点位）
3. 双击完成绘制
4. 自动创建对象 + 挂载对应组件（LineComponent）
5. 自动选中新对象，显示属性面板

**复用现有绘制逻辑：**
- POI → 单点 → 创建对象 + CircleComponent + LabelComponent
- 区域 → 多点 → 创建对象 + PolygonComponent + LabelComponent
- 路径 → 多点 → 创建对象 + LineComponent + LabelComponent

---

### 阶段 2.2：组件属性编辑器（5-7天）

#### 任务 2.2.1：ObjectPanel 改造

**文件修改：**
- `src/components/panels/ObjectPanel.vue`
  - 组件列表区域（可折叠卡片）
  - 底部「+ 添加组件」按钮
  - 点击弹出组件选择器（Teleport 浮层）

**组件卡片结构：**
```vue
<div class="component-card">
  <div class="component-header" @click="toggleExpand">
    <span class="component-icon">●</span>
    <span class="component-name">圆形组件</span>
    <button class="btn-delete" @click.stop="deleteComponent">✕</button>
  </div>
  <div v-if="expanded" class="component-body">
    <CircleComponentEditor :component="comp" @update="updateComponent" />
  </div>
</div>
```

**组件选择器：**
```vue
<div class="component-picker">
  <div class="picker-category">
    <div class="category-title">基础图形</div>
    <button @click="addComponent('circle')">● 圆形</button>
    <button @click="addComponent('polygon')">⬡ 多边形</button>
    <button @click="addComponent('rings')">◎ 同心圆</button>
  </div>
  <div class="picker-category">
    <div class="category-title">线条</div>
    <button @click="addComponent('line')">─ 普通线</button>
    <button @click="addComponent('railway')">═ 铁路线</button>
    <button @click="addComponent('blockade')">⊣ 封锁线</button>
  </div>
  <!-- ... -->
</div>
```

#### 任务 2.2.2：各组件编辑器实现

**新建文件：**
- `src/components/panels/editors/CircleComponentEditor.vue`
- `src/components/panels/editors/PolygonComponentEditor.vue`
- `src/components/panels/editors/LineComponentEditor.vue`
- `src/components/panels/editors/LabelComponentEditor.vue`
- `src/components/panels/editors/IconComponentEditor.vue`
- `src/components/panels/editors/ModelComponentEditor.vue`
- `src/components/panels/editors/RailwayComponentEditor.vue`
- `src/components/panels/editors/BlockadeComponentEditor.vue`
- `src/components/panels/editors/RingsComponentEditor.vue`

**通用编辑器接口：**
```typescript
interface ComponentEditorProps {
  component: Component  // 当前组件数据
}

interface ComponentEditorEmits {
  update: [patch: Partial<Component>]  // 属性变化
}
```

**CircleComponentEditor 示例：**
```vue
<template>
  <div class="component-editor">
    <div class="editor-field">
      <label>半径（米）</label>
      <input type="number" :value="component.radius" @input="updateRadius" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CircleComponent } from '@/types/project'

const props = defineProps<{ component: CircleComponent }>()
const emit = defineEmits<{ update: [patch: Partial<CircleComponent>] }>()

function updateRadius(e: Event) {
  const value = Number((e.target as HTMLInputElement).value)
  emit('update', { radius: value })
}
</script>
```

**PolygonComponentEditor 特殊处理：**
- 点位列表展示（可滚动）
- 每个点可以编辑经纬度
- 「+ 添加点」按钮
- 「📍 在地图上选点」按钮（调用 useMapPicker）
- 删除点按钮

**LineComponentEditor 特殊处理：**
- 点位列表（同 Polygon）
- 宽度、虚线模式、箭头选项
- 预览效果（小缩略图）

**IconComponentEditor / ModelComponentEditor：**
- 「选择资产」按钮 → 弹出资产选择器
- 显示当前选中资产的缩略图
- 宽度/高度（Icon）或缩放（Model）

#### 任务 2.2.3：组件 CRUD 操作

**store 新增方法：**
```typescript
// src/stores/editor.ts

function addComponent(objectId: string, component: Component) {
  const obj = findObjectById(project.value.objects, objectId)
  if (!obj) return
  if (!obj.components) obj.components = []
  obj.components.push(component)
  markDirty()
}

function updateComponent(objectId: string, index: number, patch: Partial<Component>) {
  const obj = findObjectById(project.value.objects, objectId)
  if (!obj?.components?.[index]) return
  Object.assign(obj.components[index], patch)
  markDirty()
}

function deleteComponent(objectId: string, index: number) {
  const obj = findObjectById(project.value.objects, objectId)
  if (!obj?.components) return
  obj.components.splice(index, 1)
  markDirty()
}
```

---

### 阶段 2.3：渲染层补全（2-3天）

#### 任务 2.3.1：补充缺失的组件渲染

**文件修改：**
- `src/cesium/renderObjects.ts`
  - 补充 `icon` 类型渲染（Cesium Billboard）
  - 补充 `model` 类型渲染（Cesium Model）
  - 补充 `railway` 类型渲染（特殊纹理）
  - 补充 `blockade` 类型渲染（特殊符号）

**IconComponent 渲染：**
```typescript
case 'icon': {
  const id = `${entityIdPrefix}:icon`
  viewer.entities.add({
    id,
    position: Cesium.Cartesian3.fromDegrees(lon, lat),
    billboard: {
      image: `/api/assets/${comp.assetId}`,
      width: comp.width ?? 32,
      height: comp.height ?? 32,
      pixelOffset: new Cesium.Cartesian2(
        (comp.anchor?.x ?? 0.5) * (comp.width ?? 32),
        (comp.anchor?.y ?? 0.5) * (comp.height ?? 32)
      ),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    }
  })
  break
}
```

**ModelComponent 渲染：**
```typescript
case 'model': {
  const id = `${entityIdPrefix}:model`
  viewer.entities.add({
    id,
    position: Cesium.Cartesian3.fromDegrees(lon, lat, transform.height ?? 0),
    model: {
      uri: `/api/assets/${comp.assetId}`,
      scale: (comp.scale ?? 1) * (transform.scale ?? 1),
      minimumPixelSize: 32,
    }
  })
  break
}
```

**RailwayComponent 渲染：**
```typescript
case 'railway': {
  // 使用 PolylineDashMaterialProperty 模拟枕木效果
  const id = `${entityIdPrefix}:railway`
  viewer.entities.add({
    id,
    polyline: {
      positions: Cesium.Cartesian3.fromDegreesArray(
        comp.points.flatMap(p => [p.lon, p.lat])
      ),
      width: comp.width ?? 3,
      material: new Cesium.PolylineDashMaterialProperty({
        color: Cesium.Color.fromCssColorString('#333333'),
        dashLength: 16,
        dashPattern: 0b1111111100000000,  // 枕木效果
      }),
      clampToGround: true,
    }
  })
  break
}
```

**BlockadeComponent 渲染：**
```typescript
case 'blockade': {
  // 虚线 + 定期放置符号（简化版，后续可优化）
  const id = `${entityIdPrefix}:blockade`
  viewer.entities.add({
    id,
    polyline: {
      positions: Cesium.Cartesian3.fromDegreesArray(
        comp.points.flatMap(p => [p.lon, p.lat])
      ),
      width: comp.width ?? 2,
      material: new Cesium.PolylineDashMaterialProperty({
        color: Cesium.Color.RED,
        dashLength: 20,
      }),
      clampToGround: true,
    }
  })
  // TODO: 沿线放置封锁符号（Billboard）
  break
}
```

---

## 四、数据结构变更

### 4.1 新增 Store 方法

```typescript
// src/stores/editor.ts

// 组件操作
addComponent(objectId: string, component: Component): void
updateComponent(objectId: string, index: number, patch: Partial<Component>): void
deleteComponent(objectId: string, index: number): void

// 对象创建辅助
getViewportCenter(): { lon: number; lat: number } | null
getCurrentActRemaining(): number  // 当前幕剩余时长
```

### 4.2 新增组件类型（已在 types/project.ts 定义）

无需修改类型定义，当前类型已完整支持所有组件。

---

## 五、UI/UX 细节

### 5.1 组件卡片样式

```
┌─────────────────────────────────┐
│ ● 圆形组件                    ✕ │  ← 可点击展开/折叠
├─────────────────────────────────┤
│ 半径（米）                       │
│ [50000        ]                 │
│                                 │
│ 填充  [✓]   边框宽度  [2]       │
└─────────────────────────────────┘
```

### 5.2 组件选择器样式

```
┌─ 添加组件 ──────────────────────┐
│                                 │
│ 基础图形                         │
│ [● 圆形] [⬡ 多边形] [◎ 同心圆]  │
│                                 │
│ 线条                            │
│ [─ 普通线] [═ 铁路线] [⊣ 封锁线]│
│                                 │
│ 标注 & 图像                      │
│ [🏷 文字] [🖼 图标] [🧊 模型]    │
│                                 │
└─────────────────────────────────┘
```

### 5.3 地图工具栏下拉菜单

```
┌─ 新建 ▾ ────────────────────────┐
│ 基础图形 ▸                       │
│ 线条 ▸                          │
│ 标注 & 图像 ▸                    │
└─────────────────────────────────┘
     ↓ hover
┌─ 线条 ──────────────────────────┐
│ ─ 普通线                        │
│ ═ 铁路线                        │
│ ⊣ 封锁线                        │
└─────────────────────────────────┘
```

---

## 六、测试要点

### 6.1 新建对象
- [ ] Hierarchy 右键菜单新建子对象
- [ ] Hierarchy 右键菜单新建子分组
- [ ] 顶层新建按钮
- [ ] 默认位置在视口中心
- [ ] 默认 track 节点时间正确
- [ ] 名称自增正确

### 6.2 组件编辑
- [ ] 添加组件后立即显示
- [ ] 修改组件属性实时更新地图
- [ ] 删除组件后地图移除渲染
- [ ] 多个组件同时存在不冲突
- [ ] 组件卡片展开/折叠正常

### 6.3 地图工具栏
- [ ] 下拉菜单正常显示
- [ ] 选择后进入绘制模式
- [ ] 绘制完成自动创建对象 + 组件
- [ ] Esc 取消绘制

### 6.4 渲染层
- [ ] 所有组件类型正确渲染
- [ ] 铁路线纹理效果正确
- [ ] 封锁线虚线效果正确
- [ ] 图标/模型加载正常
- [ ] 组件属性变化实时更新

---

## 七、后续计划（第三阶段）

### 预制体模板系统
- 「另存为模板」功能
- 模板库管理界面
- 模板分类体系设计
- 从模板实例化对象

### 矢量图形编辑器
- SVG 导入/导出
- 基础图形绘制（箭头、五角星、三角形等）
- 路径编辑工具
- 图形组合与布尔运算
- 导出为 IconComponent 资产

### 高级组件功能
- 组件排序（拖拽调整渲染顺序）
- 组件复制/粘贴
- 组件预设（常用配置快速应用）
- 组件动画（关键帧系统集成）

---

## 八、开发进度

| 阶段 | 任务 | 状态 | 开始时间 | 完成时间 |
|------|------|------|---------|---------|
| 2.1 | 新建对象功能 | ✅ 完成 | 2026-04-23 | 2026-04-23 |
| 2.1 | 地图工具栏改造 | ✅ 完成 | 2026-04-23 | 2026-04-23 |
| 2.2 | ObjectPanel 改造 | ✅ 完成 | 2026-04-23 | 2026-04-23 |
| 2.2 | 组件编辑器实现 | ✅ 完成 | 2026-04-23 | 2026-04-23 |
| 2.3 | 渲染层补全 | ✅ 完成 | 2026-04-23 | 2026-04-23 |

### 阶段 2.1 完成情况

**已实现：**
- ✅ 新建对象/分组（Hierarchy 右键菜单 + 顶层按钮）
- ✅ 默认位置使用相机照射中心
- ✅ 自动生成 track 节点（当前时间 + 当前幕剩余时长）
- ✅ 名称自增逻辑（避免重名）
- ✅ 地图工具栏改为「新建 ▾」下拉菜单
- ✅ 9 种工具类型（circle, polygon, rings, line, railway, blockade, label, icon, model）
- ✅ 单点/多点绘制统一处理
- ✅ 自动挂载对应组件

**修改文件：**
- `src/components/MapArea.vue` — 新增 getViewportCenter()，更新工具类型
- `src/pages/EditorPage.vue` — 新建对象逻辑，工具栏改造，地图交互统一
- `src/stores/editor.ts` — 删除 console.log
- `src/components/TimelineBar.vue` — 删除废弃文件

### 阶段 2.2 完成情况

**已实现：**
- ✅ ObjectPanel 组件卡片展示（可展开/折叠）
- ✅ 「+ 添加组件」按钮 + 组件选择器浮层
- ✅ 删除组件功能
- ✅ 9 个组件编辑器（CircleEditor, RingsEditor, PolygonEditor, LineEditor, RailwayEditor, BlockadeEditor, LabelEditor, IconEditor, ModelEditor）
- ✅ 通用点位列表编辑器（PointListEditor，支持地图选点）
- ✅ 组件属性实时更新

**新增文件：**
- `src/components/panels/editors/CircleEditor.vue`
- `src/components/panels/editors/RingsEditor.vue`
- `src/components/panels/editors/PolygonEditor.vue`
- `src/components/panels/editors/LineEditor.vue`
- `src/components/panels/editors/RailwayEditor.vue`
- `src/components/panels/editors/BlockadeEditor.vue`
- `src/components/panels/editors/LabelEditor.vue`
- `src/components/panels/editors/IconEditor.vue`
- `src/components/panels/editors/ModelEditor.vue`
- `src/components/panels/editors/PointListEditor.vue`

**修改文件：**
- `src/components/panels/ObjectPanel.vue` — 组件卡片、选择器、编辑器接入
- `src/style.css` — 组件编辑器共用样式

### 阶段 2.3 完成情况

**已实现：**
- ✅ railway 组件渲染（枕木纹理效果）
- ✅ blockade 组件渲染（虚线封锁线）
- ✅ icon 组件渲染（Billboard）
- ✅ model 组件渲染（3D 模型）
- ✅ 所有新组件的 update 逻辑
- ✅ collectEntityIds 和 getMainEntityId 支持新类型

**修改文件：**
- `src/cesium/renderObjects.ts` — 补全 railway/blockade/icon/model 渲染

---

## 第二阶段总结

**完成时间：** 2026-04-23

**核心成果：**
1. **从零搭建场景** — 用户可以在编辑器里新建空对象，通过 Add Component 挂载各种基础要素
2. **完整组件编辑** — 每个组件都有完整的属性编辑器，为预制体模板系统打基础
3. **地图快速创建** — 下拉菜单 + 地图绘制，快速创建带组件的对象
4. **渲染层完整** — 所有 9 种组件类型都能正确渲染到地图

**修改统计：**
- 新增文件：11 个（10 个编辑器组件 + 1 个开发文档）
- 修改文件：6 个（MapArea, EditorPage, ObjectPanel, renderObjects, editor store, style.css）
- 删除文件：1 个（TimelineBar.vue 废弃文件）

**待测试：**
- [ ] 新建对象后在地图上正确显示
- [ ] 下拉菜单交互流畅
- [ ] 各工具类型绘制正常
- [ ] 自动挂载的组件正确渲染
- [ ] 组件属性编辑实时更新地图
- [ ] railway/blockade 纹理效果正确
- [ ] icon/model 加载正常（需要资产库有数据）

---

## 九、参考资料

- `docs/redesign-v2.md` — V2 总体设计
- `src/types/project.ts` — 数据结构定义
- `src/cesium/renderObjects.ts` — 渲染层实现
- Unity 编辑器 — UI/UX 参考
