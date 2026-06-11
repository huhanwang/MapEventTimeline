# 关键帧动画系统设计

> 版本：v1.0
> 日期：2026-04-16
> 目标：AI 搭出 80% 骨架，人调 20% 细节

---

## 一、核心理念

### 1.1 父子坐标系模型

```
每个对象只管自己的关键帧
父对象的变换自动传递给子对象
子对象在父对象坐标系基础上叠加自己的变换
```

类比：太阳-地球-月亮
- 太阳公转（自己的关键帧）
- 地球围绕太阳公转（自己的关键帧）+ 自转
- 月亮围绕地球公转（自己的关键帧）+ 自转
- 每个天体只管自己，世界坐标递归计算

### 1.2 设计原则

```
✓ 数据结构统一：所有对象结构完全一样，children 递归
✓ 关键帧独立：每个对象只管自己的 track
✓ 坐标系传递：父对象移动，子对象自动跟随
✓ 强约束可见性：父对象不可见，子对象强制不可见
```

---

## 二、数据结构

### 2.1 SceneObject（对象定义）

```typescript
interface SceneObject {
  id: string
  name: string

  // 坐标系类型
  coordSpace: 'world' | 'local'  // 根对象 world，子对象 local

  // 变换（world 用 lon/lat，local 用 x/y 米偏移）
  transform: Transform

  // 样式（子对象继承父对象）
  style?: Style

  // 组件（决定长什么样）
  components?: Component[]

  // 子对象（递归，结构完全一样）
  children?: SceneObject[]

  // 时间轴（块列表）
  track?: TrackNode[]

  meta: {
    templateId?: string
    semanticType?: string
    _origin?: 'ai' | 'human'
  }
}
```

### 2.2 Transform（变换）

```typescript
interface Transform {
  // 世界坐标（coordSpace = 'world' 时用）
  lon?: number
  lat?: number

  // 局部坐标（coordSpace = 'local' 时用，单位：米）
  x?: number   // 东向偏移
  y?: number   // 北向偏移

  // 通用属性
  height?: number    // 米
  scale?: number     // 默认 1
  rotation?: number  // 度，顺时针，默认 0
}
```

### 2.3 TrackNode（时间轴块）

```typescript
interface TrackNode {
  id: string
  startTime: number   // 绝对时间，秒
  duration: number    // 秒

  // 块的基础状态（进入块时的初始值）
  baseTransform?: Transform
  baseStyle?: Style

  // 块内部的关键帧（时间相对于 startTime）
  keyframes?: Keyframe[]

  meta?: {
    actSeq?: number        // 关联的幕序号
    role?: 'actor' | 'scenery'
    _origin?: 'ai' | 'human'
  }
}
```

### 2.4 Keyframe（关键帧）

```typescript
interface Keyframe {
  time: number  // 相对于 TrackNode.startTime 的秒数

  // 可变的属性（只记录变化的，diff）
  transform?: Partial<Transform>
  style?: Partial<Style>

  // 组件特有属性（根据 components 类型动态）
  componentProps?: {
    // 线条/多边形
    points?: { lon: number; lat: number }[]
    width?: number

    // 圆形
    radius?: number

    // 标注
    labelText?: string
    fontSize?: number

    // 图标
    iconScale?: number
  }

  // 缓动函数（从上一帧到这一帧）
  easing?: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'step'
}
```

---

## 三、坐标系计算

### 3.1 世界坐标计算（递归）

```typescript
function computeWorldTransform(
  object: SceneObject,
  parentWorldTransform?: Transform
): Transform {
  if (object.coordSpace === 'world') {
    // 根对象，直接用自己的 transform
    return object.transform
  }

  // 子对象，叠加父对象的变换
  const localTransform = object.transform
  const parentTransform = parentWorldTransform!

  // 将局部偏移（米）转换为世界坐标
  const worldPos = Cesium.Cartesian3.fromDegrees(
    parentTransform.lon,
    parentTransform.lat,
    parentTransform.height || 0
  )

  // 应用局部偏移（东/北方向）
  const offsetMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(worldPos)
  const localOffset = new Cesium.Cartesian3(
    localTransform.x || 0,
    localTransform.y || 0,
    localTransform.height || 0
  )
  const worldOffset = Cesium.Matrix4.multiplyByPoint(
    offsetMatrix,
    localOffset,
    new Cesium.Cartesian3()
  )

  // 转回经纬度
  const cartographic = Cesium.Cartographic.fromCartesian(worldOffset)

  return {
    lon: Cesium.Math.toDegrees(cartographic.longitude),
    lat: Cesium.Math.toDegrees(cartographic.latitude),
    height: cartographic.height,
    scale: (parentTransform.scale || 1) * (localTransform.scale || 1),
    rotation: (parentTransform.rotation || 0) + (localTransform.rotation || 0)
  }
}
```

### 3.2 渲染时的计算流程

```typescript
function renderObject(
  object: SceneObject,
  currentTime: number,
  parentWorldTransform?: Transform
) {
  // 1. 计算对象在当前时间的状态
  const state = computeObjectState(object, currentTime)

  if (!state.visible) {
    return  // 不可见，跳过
  }

  // 2. 计算世界坐标
  const worldTransform = computeWorldTransform(object, parentWorldTransform)

  // 3. 渲染对象本身
  renderComponents(object.components, worldTransform, state.style)

  // 4. 递归渲染子对象（强约束：父对象可见才渲染子对象）
  if (object.children) {
    for (const child of object.children) {
      renderObject(child, currentTime, worldTransform)
    }
  }
}
```

---

## 四、状态计算

### 4.1 对象状态计算

```typescript
function computeObjectState(object: SceneObject, time: number) {
  // 1. 找到当前时间所在的块
  const node = object.track?.find(n =>
    time >= n.startTime && time < n.startTime + n.duration
  )

  if (!node) {
    return { visible: false }  // 不在任何块内，不可见
  }

  // 2. 从块的 base 开始
  let transform = node.baseTransform || object.transform
  let style = node.baseStyle || object.style

  // 3. 计算相对时间
  const relativeTime = time - node.startTime

  // 4. 应用关键帧插值
  if (node.keyframes && node.keyframes.length > 0) {
    const [prev, next] = findSurroundingKeyframes(node.keyframes, relativeTime)

    if (prev && next) {
      // 在两个关键帧之间，插值
      const t = (relativeTime - prev.time) / (next.time - prev.time)
      const easedT = applyEasing(t, prev.easing || 'linear')

      transform = interpolateTransform(
        prev.transform || transform,
        next.transform || transform,
        easedT
      )

      style = interpolateStyle(
        prev.style || style,
        next.style || style,
        easedT
      )
    } else if (prev) {
      // 只有前一个关键帧，直接应用
      if (prev.transform) {
        transform = { ...transform, ...prev.transform }
      }
      if (prev.style) {
        style = { ...style, ...prev.style }
      }
    }
  }

  return {
    visible: true,
    transform,
    style
  }
}
```

### 4.2 插值函数

```typescript
function interpolateTransform(
  from: Transform,
  to: Transform,
  t: number
): Transform {
  return {
    lon: lerp(from.lon || 0, to.lon || 0, t),
    lat: lerp(from.lat || 0, to.lat || 0, t),
    x: lerp(from.x || 0, to.x || 0, t),
    y: lerp(from.y || 0, to.y || 0, t),
    height: lerp(from.height || 0, to.height || 0, t),
    scale: lerp(from.scale || 1, to.scale || 1, t),
    rotation: lerp(from.rotation || 0, to.rotation || 0, t)
  }
}

function applyEasing(t: number, easing: string): number {
  switch (easing) {
    case 'linear':
      return t
    case 'ease-in':
      return t * t
    case 'ease-out':
      return t * (2 - t)
    case 'ease-in-out':
      return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t
    case 'step':
      return t < 1 ? 0 : 1
    default:
      return t
  }
}
```

---

## 五、UI 交互设计

### 5.1 时间轴视图

```
┌─────────────────────────────────────────────────────────┐
│ 幕轨道   [幕1·25s][幕2·20s][幕3·20s]                    │
├─────────────────────────────────────────────────────────┤
│ 镜头     ──●────────●──────●──                          │
├─────────────────────────────────────────────────────────┤
│ 兵团     ────[████████]────[████████]──────  ▼ 展开     │
│   ├─ icon    ────[████████]──────────                   │
│   ├─ 模型    ────[████████]──────────                   │
│   └─ 控制区  ────[████████]──────────                   │
│ 包围圈   ────────[████████]──────────                   │
└─────────────────────────────────────────────────────────┘

操作：
  - 拖动块：调整 startTime
  - 拉伸块：调整 duration
  - 双击块：进入关键帧编辑器
  - 点击 ▼：展开/折叠子对象
  - 右键块：复制/删除/分割
```

### 5.2 关键帧编辑器

```
┌─────────────────────────────────────────────────────────┐
│ 关键帧编辑器：兵团 [25s - 45s]                          │
│                                                         │
│ 时间轴   [0s ──────●─────●────── 20s]                  │
│                    ↑     ↑                              │
│                   10s   15s                             │
├─────────────────────────────────────────────────────────┤
│ 位置     ●────────●─────●────── [展开]                 │
│          A        C     B                               │
│                                                         │
│ 透明度   ●──────────────●────── [展开]                 │
│          1.0            0.6                             │
│                                                         │
│ 标注     ●────────●──────────── [展开]                 │
│          "12万人"  "残部"                               │
│                                                         │
│ [+ 添加关键帧]  [返回轨道视图]                          │
└─────────────────────────────────────────────────────────┘

操作：
  - 时间轴上点击：创建关键帧
  - 拖动关键帧：调整时间
  - 点击关键帧：右侧显示属性面板
  - 地图拖动对象：自动创建位置关键帧
```

### 5.3 组合对象编辑

```
双击兵团块 → 进入组合编辑器

┌─────────────────────────────────────────────────────────┐
│ 组合编辑器：兵团 [25s - 45s]                            │
│                                                         │
│ 父对象关键帧                                            │
│   位置   ●────────●────── [展开]                        │
│   透明度 ●──────────────── [展开]                       │
│                                                         │
│ 子对象关键帧                                            │
│   icon                                                  │
│     缩放   ●────────●────── [展开]                      │
│   模型                                                  │
│     旋转   ●────────●────── [展开]                      │
│   控制区                                                │
│     形状   ●────────●────── [展开]                      │
│                                                         │
│ [返回轨道视图]                                          │
└─────────────────────────────────────────────────────────┘
```

---

## 六、AI 操作接口

### 6.1 设计原则

```
AI 负责：语义层面的粗调（80%）
  - 创建块和关键帧
  - 设置关键状态点
  - 初步时序安排

人负责：精细控制（20%）
  - 缓动曲线选择
  - 时间微调
  - 视觉效果打磨
```

### 6.2 高层接口

```typescript
interface AIKeyframeControl {
  /**
   * 创建对象的出场块
   */
  createAppearance(params: {
    objectId: string
    actSeq: number
    position: { lon: number; lat: number } | { x: number; y: number }
    role?: 'actor' | 'scenery'
  }): TrackNode

  /**
   * 对象移动（自动创建关键帧）
   */
  moveObject(params: {
    objectId: string
    nodeId: string
    from: Transform
    to: Transform
    duration: number
    startOffset?: number
  }): void

  /**
   * 形状变化（多边形/线条）
   */
  morphShape(params: {
    objectId: string
    nodeId: string
    newPoints: Point[]
    duration: number
    startOffset?: number
  }): void

  /**
   * 样式变化
   */
  changeStyle(params: {
    objectId: string
    nodeId: string
    relativeTime: number
    style: Partial<Style>
  }): void

  /**
   * 标注变化
   */
  changeLabel(params: {
    objectId: string
    nodeId: string
    relativeTime: number
    text: string
  }): void

  /**
   * 子对象动画（在父对象坐标系内）
   */
  animateChild(params: {
    parentId: string
    childId: string
    nodeId: string
    keyframes: Keyframe[]
  }): void
}
```

### 6.3 AI 工作流示例

```
用户输入：
  "第2幕兵团从锦州撤向沈阳，用时15秒，中途标注改为'撤退中'，
   兵团的 icon 逐渐放大"

AI 分析：
  1. 兵团（父对象）移动（锦州 → 沈阳，15秒）
  2. 中途标注变化（7.5秒处）
  3. icon（子对象）缩放变化（15秒）

AI 调用：
  // 1. 创建兵团的第2幕块（如果不存在）
  const node = aiControl.createAppearance({
    objectId: 'obj-001',
    actSeq: 2,
    position: { lon: 121.1, lat: 41.1 },
    role: 'actor'
  })

  // 2. 父对象移动
  aiControl.moveObject({
    objectId: 'obj-001',
    nodeId: node.id,
    from: { lon: 121.1, lat: 41.1 },
    to: { lon: 123.4, lat: 41.8 },
    duration: 15
  })

  // 3. 中途标注变化
  aiControl.changeLabel({
    objectId: 'obj-001',
    nodeId: node.id,
    relativeTime: 7.5,
    text: '撤退中'
  })

  // 4. 子对象 icon 缩放
  aiControl.animateChild({
    parentId: 'obj-001',
    childId: 'icon-1',
    nodeId: node.id,
    keyframes: [
      { time: 0, componentProps: { iconScale: 1.0 } },
      { time: 15, componentProps: { iconScale: 1.5 }, easing: 'ease-out' }
    ]
  })

生成结果：
  - 兵团块内有3个关键帧（起点、中点标注、终点）
  - icon 块内有2个关键帧（起点、终点缩放）
  - 缓动默认 linear（除了 icon 指定了 ease-out）

人工调整：
  - 预览 → 移动太匀速 → 改成 ease-in-out
  - 预览 → 标注出现太突兀 → 添加透明度渐变
```

---

## 七、组合对象示例

### 7.1 兵团（复合对象）

```typescript
const armyGroup: SceneObject = {
  id: 'obj-001',
  name: '廖兵团',
  coordSpace: 'world',
  transform: { lon: 122.0, lat: 41.0 },
  style: { side: 'enemy' },
  components: [],  // 父对象无组件，只是容器

  children: [
    {
      id: 'obj-001-icon',
      name: 'icon',
      coordSpace: 'local',
      transform: { x: 0, y: 0 },  // 相对父对象居中
      components: [
        { type: 'icon', assetId: 'tank-icon', width: 32 }
      ],
      track: [
        {
          id: 'track-icon-1',
          startTime: 25,
          duration: 20,
          keyframes: [
            { time: 0, componentProps: { iconScale: 1.0 } },
            { time: 20, componentProps: { iconScale: 1.5 }, easing: 'ease-out' }
          ]
        }
      ]
    },
    {
      id: 'obj-001-area',
      name: '控制区',
      coordSpace: 'local',
      transform: { x: 0, y: 0 },
      components: [
        {
          type: 'polygon',
          coordSpace: 'local',
          points: [
            { lon: -5000, lat: -5000 },  // 相对父对象的米偏移
            { lon: 5000, lat: -5000 },
            { lon: 5000, lat: 5000 },
            { lon: -5000, lat: 5000 }
          ],
          filled: true
        }
      ],
      track: [
        {
          id: 'track-area-1',
          startTime: 25,
          duration: 20,
          keyframes: [
            {
              time: 0,
              componentProps: {
                points: [
                  { lon: -5000, lat: -5000 },
                  { lon: 5000, lat: -5000 },
                  { lon: 5000, lat: 5000 },
                  { lon: -5000, lat: 5000 }
                ]
              }
            },
            {
              time: 20,
              componentProps: {
                points: [
                  { lon: -3000, lat: -3000 },  // 收缩
                  { lon: 3000, lat: -3000 },
                  { lon: 3000, lat: 3000 },
                  { lon: -3000, lat: 3000 }
                ]
              },
              easing: 'ease-in-out'
            }
          ]
        }
      ]
    }
  ],

  track: [
    {
      id: 'track-army-1',
      startTime: 25,
      duration: 20,
      keyframes: [
        { time: 0, transform: { lon: 122.0, lat: 41.0 } },
        { time: 20, transform: { lon: 123.0, lat: 41.5 }, easing: 'ease-in-out' }
      ]
    }
  ]
}
```

**渲染效果**：
- 父对象从 (122.0, 41.0) 移动到 (123.0, 41.5)
- icon 跟随父对象移动，同时自己放大 1.0 → 1.5
- 控制区跟随父对象移动，同时自己收缩

---

## 八、实现路线图

### 8.1 第一阶段：核心架构

```
1. 更新数据结构
   - 添加 coordSpace 字段
   - Transform 支持 lon/lat 和 x/y
   - TrackNode 添加 keyframes 字段

2. 实现坐标系计算
   - computeWorldTransform()
   - 递归计算父子坐标

3. 实现状态计算
   - computeObjectState()
   - 关键帧插值
   - 缓动函数

4. 更新渲染器
   - 递归渲染父子对象
   - 强约束可见性
```

### 8.2 第二阶段：UI 编辑器

```
5. 时间轴视图
   - 显示 TrackNode 块
   - 展开/折叠子对象
   - 拖动、缩放块

6. 关键帧编辑器
   - 双击块进入
   - 显示关键帧时间轴
   - 添加/删除/拖动关键帧

7. 组合对象编辑
   - 父子关键帧分组显示
   - 地图联动（拖动自动创建关键帧）

8. 属性面板
   - 关键帧属性编辑
   - 缓动曲线选择
```

### 8.3 第三阶段：AI 接口

```
9. 实现 AIKeyframeControl 接口
   - createAppearance()
   - moveObject()
   - morphShape()
   - animateChild()

10. AI 工作流集成
    - 解析自然语言指令
    - 调用高层接口
    - 返回执行结果
```

---

## 九、待解决问题

### 9.1 设计层面

1. **形状插值的点对应**
   - 起始形状 5 个点，目标形状 8 个点，如何插值？
   - 方案：要求点数相同，或自动插入中间点

2. **线条动态绘制**
   - 是否作为特殊的 points 关键帧？
   - 还是单独的 drawAnimation 字段？

3. **块之间的过渡**
   - 块1 结束位置 A，块2 开始位置 B，中间是否需要过渡？
   - 还是直接跳变？

### 9.2 实现层面

4. **性能优化**
   - 大量对象时，每帧递归计算的性能
   - 是否需要缓存世界坐标？

5. **撤销/重做**
   - 关键帧操作的撤销粒度
   - 状态快照的存储

6. **数据迁移**
   - 旧项目的 track/motion 如何转换为新的 keyframes？

---

## 十、总结

### 核心优势

```
✓ 数据结构统一：所有对象结构完全一样，children 递归
✓ 父子坐标系：符合 Unity/Three.js 等成熟引擎的设计
✓ 关键帧独立：每个对象只管自己的 track
✓ 强约束可见性：父对象不可见，子对象强制不可见
✓ AI 友好：高层语义接口，AI 搭骨架，人调细节
```

### 设计目标达成

```
AI 能快速搭出 80% 的骨架
  ✓ 创建对象和块
  ✓ 设置关键状态点
  ✓ 初步时序安排
  ✓ 父子对象动画

人只需要花 20% 的时间调细节
  ✓ 微调关键帧时间
  ✓ 选择缓动曲线
  ✓ 调整视觉效果
  ✓ 打磨父子对象协同
```

---

**下一步：评审此设计文档，确认无遗漏后开始实现第一阶段。**
