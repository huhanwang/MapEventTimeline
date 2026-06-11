# 新闻地图可视化工具 — V2 重构设计文档

> 状态：讨论稿 v4，待评审
> 最后更新：2026-04-15

---

## 一、工具本质

**在地图上展示要素、移动要素、配合摄像头，形成时间轴视频。**

```
展示什么（要素定义）
  + 什么时候出现（时间轴）
  + 摄像头在哪里看（镜头）
  = 可视化视频
```

核心操作只有三类：
- **放置要素**：在地图上放什么，在哪里
- **移动要素**：沿路径运动，属性随时间变化
- **摄像头调度**：镜头位置和飞行方式（人工调整为主）

---

## 二、工作流程

### 整体流程

```
第一阶段：人工准备（无AI）
  外部AI填写Excel表格（演员/布景/全局要素，类型对应模板）
  ↓ 人工检查表格
  py脚本转换+校验
  ↓ 标准JSON
  系统自动导入（机械执行，无AI）
    全局布景 → 查内置地理数据库，按uid创建
    每幕演员/布景 → 查模板资产库，按templateId实例化
    镜头 → 根据focus坐标给初始值（所有对象坐标中心）
    时间轴 → 根据台词字数估算时长
  ↓
  初步可运行状态（不依赖AI）

第二阶段：人工调整
  调整镜头（这是人最擅长的）
  微调对象位置/样式
  ↓
  基础版本完成

第三阶段：AI迭代优化（可选）
  AI逐幕检查视觉目标是否达成
  AI响应自然语言修改请求
  前端执行AI指令，反馈结果
  ↓
  持续迭代
```

**核心原则：第一阶段结束就是可运行状态，AI是可选的优化工具，不是必须依赖。**

### 职责分工

```
外部AI（编剧）：
  分析主题，拆解场景
  填写Excel表格（台词/演员/布景）
  在表格里完成"演员→模板类型"的映射
  确认坐标

py脚本：
  格式转换+校验
  类型枚举合法性验证
  错误精确到行号

系统导入（无AI）：
  按规则机械执行
  结果确定，不依赖AI理解

人类：
  设计模板对象（长什么样，美术工作）
  调整镜头
  微调细节

AI（可选）：
  逐幕质量检查
  响应自然语言修改请求
  下发操作指令
```

---

## 三、要素体系

### 3.1 空对象（Empty Object）

**所有要素的基础，类似 Unity 的 GameObject。**

空对象本身不渲染任何内容，通过挂载组件决定外观，通过子对象组合成复杂要素。

```typescript
interface SceneObject {
  id: string
  name: string

  // 世界坐标变换
  transform: {
    lon: number
    lat: number
    height?: number
    scale?: number
    rotation?: number       // 朝向，度
  }

  // 样式（可继承）
  // 子对象未设置时继承父对象，设置了则覆盖
  style?: {
    side?: 'us' | 'enemy' | 'neutral'  // 决定颜色，系统自动映射
    opacity?: number                    // 0-1，子对象继承
    color?: string                      // 显式颜色，覆盖 side 映射
  }

  // 挂载的组件（决定长什么样，人工配置）
  components?: Component[]

  // 子对象（有 children 即为 Group）
  children?: SceneObject[]

  // 路径运动（可选，Group 设置后子对象跟随）
  motion?: Motion

  // 动画系统（保留项，待专门设计）
  // 设计思路：记录关键帧 diff，只存变化的属性，中间插值
  // 接口预留，暂不实现
  // animation?: Animation

  // 特效
  effects?: Effect[]

  // 时间轴（这个对象在哪些时间段可见）
  track?: TrackNode[]

  // 元数据
  meta: {
    templateId?: string           // 来自哪个模板
    semanticType?: string         // 语义类型，如 "infantry-division"
    aliases?: string[]            // 自然语言别名，AI 匹配用
    purpose?: string              // 这个对象表达什么（一句话）
    _origin?: 'ai' | 'human'      // 创建来源，学习用
    _lastModifiedBy?: 'ai' | 'human'
    _lastModifiedAt?: string
  }
}
```

### 3.2 样式继承规则

```
父对象 style.side = "enemy"
  → 子对象没有设置 style → 继承 → 渲染成敌方颜色
  → 子对象设置了 style.side = "us" → 覆盖 → 渲染成我方颜色
  → 子对象设置了 style.color = "#ff0000" → 显式颜色，忽略 side 映射

颜色映射（项目级配置，可自定义）：
  us      → #ff4444（红）
  enemy   → #4488ff（蓝）
  neutral → #888888（灰）
```

### 3.3 组件类型

组件决定对象"长什么样"，人工在编辑器里配置，AI 不直接操作组件。

#### 图形组件（ShapeComponent）

```
基础图形：
  circle      圆形（圆心即对象位置，radius 属性）
  polygon     多边形（顶点列表，相对坐标）
  rings       同心圆（多个 radius，如脉冲波纹效果）

预制图形（可调大小/方向，通过 transform.scale/rotation 控制）：
  arrow       箭头
  star        五角星
  triangle    三角形
  rectangle   矩形
  （后续可扩展更多预制）
```

#### 线条组件（LineComponent）

**线条类型只保留有本质区别的：**

```
railway     铁路（特殊纹理，枕木效果，内置渲染）
blockade    封锁线（特殊军事符号，内置渲染）
line        普通线（所有其他线条，通过预制样式区分）
```

> defense / frontline / supply / road / river 等，
> 本质上都是普通线条加不同的预制样式（颜色、线型、虚实、箭头）。
> 这些通过模板库里的预制对象管理，不作为独立线条类型。

线条属性：
```typescript
interface LineProps {
  points: { lon: number; lat: number }[]  // 路径点
  width?: number
  dashPattern?: number[]                  // 虚线模式
  arrowHead?: 'none' | 'end' | 'both'
  arrowSize?: number
}
```

#### 图标组件（IconComponent）

2D 图片，引用资产库图片 id，人工绑定，AI 不操作。

```typescript
interface IconProps {
  assetId: string     // 资产库图片 id
  width?: number
  height?: number
  anchor?: { x: number; y: number }  // 锚点，默认中心
}
```

#### 模型组件（ModelComponent）

3D 模型，引用资产库模型 id，人工绑定，AI 不操作。

```typescript
interface ModelProps {
  assetId: string
  scale?: number
}
```

#### 标注组件（LabelComponent）

```typescript
interface LabelProps {
  text: string
  fontSize?: number
  offset?: { x: number; y: number }  // 相对对象位置的像素偏移
  background?: boolean
}
```

#### GEO 组件（GeoComponent）

引用内置地理数据库的 uid，系统自动渲染，不需要坐标。

```typescript
interface GeoProps {
  uid: string         // 内置地理数据库 uid
  type: 'border' | 'region' | 'waterway' | 'railway' | 'road' | 'river'
}
```

### 3.4 路径运动（Motion）

路径是对象的属性，不是独立要素。Group 设置路径后所有子对象跟随。

```typescript
interface Motion {
  keyframes: {
    time: number        // 秒，相对于 track 节点的 startTime
    lon: number
    lat: number
    height?: number
    easing?: 'linear' | 'hermite'
  }[]
  interpolation?: 'linear' | 'hermite'
  showTrail?: boolean   // 是否显示运动轨迹线
  trailStyle?: {        // 轨迹线样式
    color?: string
    width?: number
    dashPattern?: number[]
  }
}
```

### 3.5 动画系统（保留项）

**⚠️ 接口预留，待专门设计，暂不实现。**

设计思路：
- 对象有一个基础状态（transform + style + components 的当前值）
- 关键帧只记录"变化了哪些属性"（diff），不记录完整状态
- 播放时：从上一关键帧的属性值，插值过渡到当前关键帧的值
- 没有关键帧的属性，保持基础状态不变
- 这样单个对象的数据量可控，不会因为关键帧多而膨胀

```typescript
// 接口预留，具体实现待设计
interface Animation {
  keyframes: {
    time: number
    diff: Partial<{          // 只记录变化的属性
      opacity: number
      scale: number
      color: string
      radius: number         // circle 专用
      // ... 其他可动画属性
    }>
    easing?: 'linear' | 'ease-in' | 'ease-out' | 'step'
  }[]
}
```

### 3.6 特效（Effect）

```typescript
type EffectType = 'pulse' | 'radar' | 'explosion' | 'label_popup'

interface Effect {
  id: string
  type: EffectType
  startTime: number     // 相对于 track 节点的 startTime
  duration: number
  params: Record<string, any>
}
```

### 3.7 时间轴节点（TrackNode）

控制对象在哪些时间段可见。同一个对象可以有多个 TrackNode，每个节点独立控制该时段的位置和运动。

```typescript
interface TrackNode {
  id: string
  startTime: number     // 绝对时间，秒
  duration: number

  // 位置覆盖（可选）
  // 不设置时使用 SceneObject.transform 的默认位置
  // 设置后这段时间用此位置，实现同一对象在不同幕出现在不同地点
  overrideTransform?: {
    lon: number
    lat: number
    height?: number
  }

  // 路径运动（可选，绑定在 TrackNode 上）
  // 同一对象在不同时间段可以有不同运动路径
  motion?: Motion
  // animation?: Animation  // 预留
  effects?: Effect[]
}
```

**跨幕位置变化示例：**
```
廖兵团（SceneObject，默认位置 A）
  TrackNode 1: startTime=30, duration=25, overrideTransform={B点}  → 第2幕在B点
  TrackNode 2: startTime=90, duration=30, overrideTransform={C点}  → 第4幕在C点
```

对象定义一次，不同幕通过 overrideTransform 出现在不同位置，不需要重复创建对象。

---

## 四、数据存储设计

### 4.1 存储方案：单文件 JSON + 前端 ProjectStore

每个项目存储为一个 `project.json`，结构如下：

```typescript
interface ProjectFile {
  meta: {
    id: string
    title: string
    background?: string
    goal?: string
    colorScheme: { us: string; enemy: string; neutral: string }
    createdAt: string
    updatedAt: string
  }
  acts: Act[]            // 幕列表，含台词/goal/镜头焦点
  objects: SceneObject[] // 全局演员表，track 内嵌在对象里
  camera: CameraNode[]   // 镜头轨道
}
```

**选择单文件的理由：**
- 单个项目数据量小（< 1MB），读写性能无问题
- 原子性好，不存在多文件写到一半崩溃的不一致问题
- 文件透明，调试时直接查看，git 可追踪变化
- 底层存储是实现细节，接口层设计好后随时可换

### 4.2 前端 ProjectStore（唯一数据源）

**所有操作都改内存，磁盘只是持久化快照，用户手动点击保存才写磁盘。**

```
用户操作 / AI 指令
       ↓
  ProjectStore（前端 Pinia，内存）  ← 唯一数据源
       ↓ 用户手动点击"保存"
  POST /projects/:id → project.json（磁盘）
```

```typescript
// src/stores/project.ts（Pinia）
class ProjectStore {
  // 状态
  data: ProjectFile | null = null
  isDirty: boolean = false        // 有未保存修改

  // 生命周期
  async load(projectId: string): Promise<void>   // 从服务端加载到内存
  async save(): Promise<void>                     // 内存写回磁盘（手动触发）

  // 读（同步，直接返回内存数据）
  getMeta(): ProjectMeta
  getActs(): Act[]
  getAct(seq: number): Act
  getObjects(): SceneObject[]
  getObject(id: string): SceneObject | undefined
  getCamera(): CameraNode[]

  // 写（同步，改内存，自动标记 isDirty = true）
  updateMeta(patch: Partial<ProjectMeta>): void
  updateAct(seq: number, patch: Partial<Act>): void
  upsertObject(obj: SceneObject): void
  deleteObject(id: string): void
  updateObjectTrack(objectId: string, track: TrackNode[]): void
  updateCamera(camera: CameraNode[]): void
}
```

写操作全部同步（只改内存，无 IO），只有 `load` 和 `save` 是 async。

**手动保存的好处：**
- AI 改了一堆东西，用户不满意，不保存直接关闭，回到上次保存状态
- 批量操作原子化，AI 一次优化改 10 个对象，全部完成再保存
- 不需要写锁、debounce、冲突检测，实现简单

**崩溃保护（两个轻量措施）：**
- 每 60 秒自动备份到 `project.autosave.json`，用户手动保存时删除；下次加载检测到 autosave 文件时提示恢复
- 前端 `beforeunload` 检测 `isDirty`，关闭页面时弹原生提示

### 4.3 AI 操作路径

AI 通过服务端 API 发指令，服务端维护一个轻量内存副本，执行后通过 SSE 推送变更给前端，前端 store 合并更新：

```
AI 指令 → POST /api/projects/:id/ai-op
              ↓
         服务端内存副本（执行指令）
              ↓ SSE 推送变更
         前端 ProjectStore.applyPatch()
              ↓
         isDirty = true（等待用户手动保存）
```

AI 完全不知道有 JSON 文件存在，只和语义接口交互。

### 4.4 AI 最小上下文单元

**一次发给 AI 的数据是最小可理解单元，约 1-2KB。**

```typescript
interface ActContext {
  act: {
    seq: number
    title: string
    narration: string       // 台词
    goal: string            // 视觉目标
  }
  objects: {
    id: string
    name: string
    semanticType: string
    side?: string
    position: { lon: number; lat: number }
    label?: string
    visible: boolean        // 这幕是否可见
  }[]
  projectIndex: {
    totalActs: number
    colorScheme: { us: string; enemy: string; neutral: string }
    objectCount: number
    templates: { id: string; semanticType: string; name: string }[]  // 可用模板列表
  }
}
```

渲染细节（组件配置、动画关键帧、特效参数）不发给 AI。

### 4.5 与现有数据结构的关系

**从零开始，不做兼容。**

```
现有结构（V1）：
  event.json  → 内容层
  scene.json  → 编排层

新结构（V2）：
  project.json（单文件）
    meta + acts    → 对应原 event.json 的 spine + intent
    objects        → 对应原 event.json 的 objects（含 track 内嵌）
    camera         → 对应原 scene.json 的 cameraTrack

旧项目：继续用旧代码运行，不强制迁移
新项目：全部用新结构
```

---

## 五、模板资产库

### 5.1 核心地位

**模板对象是整个工具的核心资产，价值随项目积累越来越高。**

```
第1个项目：从零创建N个模板
第2个项目：复用大部分，新建少量
第N个项目：几乎全部复用，启动成本极低
```

### 5.2 模板定义

```typescript
interface ObjectTemplate {
  id: string
  name: string
  semanticType: string      // 语义类型，表格枚举用这个
  category: string          // 分类（待设计）
  thumbnail?: string        // 预览图

  // 对象结构定义（实例化时深拷贝）
  objectDef: Omit<SceneObject, 'id' | 'meta'>

  // 语义属性：AI 和人类实例化时可以覆盖的字段
  // 视觉属性（图标/颜色/线型）由模板固定，不在这里
  semanticProps: {
    [key: string]: {
      description: string
      path: string          // 对应 objectDef 里的字段路径
      type: 'number' | 'string' | 'position'
      default?: any
    }
  }

  scope: 'global' | 'project'
  createdAt: string
  updatedAt: string
}
```

### 5.3 模板分类管理

**⚠️ 待设计：这是重中之重，影响后续所有项目的使用体验。**

初步方向（重构时具体设计）：
- 模板需要分类管理，随库扩大分类越来越重要
- 需要有管理工具（创建/编辑/预览/复制/删除）
- 支持跨项目复用（global scope）
- 支持项目内私有模板（project scope）
- 相比之下，其他资产（图片/音频/视频）的分类可以不用那么细

### 5.4 表格类型枚举 = 模板目录

Excel 表格里的类型枚举直接对应模板库的 semanticType，随模板库扩充同步更新：

```
军事单位：
  infantry-division    步兵兵团
  armored-division     装甲兵团
  artillery-division   炮兵兵团
  naval-fleet          舰队
  air-squadron         航空队
  command-post         指挥所

战术要素（预制样式对象）：
  defense-line         防线（普通线 + 预制样式）
  frontline            前线（普通线 + 预制样式）
  blockade-line        封锁线（特殊符号）
  supply-line          补给线（普通线 + 预制样式）
  advance-arrow        进攻箭头（预制图形）
  retreat-arrow        撤退箭头（预制图形）

地理标注：
  strategic-city       战略城市（level 1）
  operational-node     战役节点（level 2）
  reference-point      参照地点（level 3）
```

---

## 六、内置地理数据库

AI 维护一个 JSON 列表，按名称索引，前端根据 uid 创建 GEO 要素：

```json
[
  { "uid": "geo-railway-001", "name": "北宁铁路", "type": "railway",
    "aliases": ["京沈铁路"], "from": "山海关", "to": "沈阳" },
  { "uid": "geo-river-001",   "name": "辽河",     "type": "river",
    "from": "内蒙古", "to": "营口" },
  { "uid": "geo-border-001",  "name": "中朝边界", "type": "border" }
]
```

表格里填名称，py 脚本查 uid，系统按 uid 创建，不需要用户填坐标。

---

## 七、一阶段输入格式

### Excel 模板（五个 Sheet）

**核心设计原则：对象定义和出场分离。**
演员表定义对象（全局唯一），出场表定义哪幕出现、在哪个位置。同一个对象可以在多幕出现，不重复定义。

---

**Sheet1：项目信息**

| 字段 | 值 |
|------|-----|
| 标题 | |
| 背景 | |
| 目标 | |
| 我方颜色 | #ff4444 |
| 敌方颜色 | #4488ff |

---

**Sheet2：幕**

| 序号 | 标题 | 时间 | 焦点地名 | 焦点经度 | 焦点纬度 | 台词 |
|------|------|------|---------|---------|---------|------|

---

**Sheet3：全局布景**

全程可见的地理背景要素，引用内置地理数据库，不需要填坐标。

| 名称 | 类型 |
|------|------|
| 北宁铁路 | railway |
| 辽河 | river |

类型枚举：`railway` / `road` / `river` / `border`（查内置地理数据库，py 脚本自动转 uid）

---

**Sheet4：演员表（对象定义，全局唯一）**

每个对象只定义一次，多幕复用。

| id | 名称 | 类型 | 阵营 | 坐标 | 标注 | 备注 |
|----|------|------|------|------|------|------|
| obj-001 | 廖兵团 | armored-division | enemy | `123.4,41.2` | 廖耀湘兵团 | |
| obj-002 | 塔山防线 | defense-line | us | `120.8,40.5\|121.2,40.3\|121.6,40.6` | 塔山阵地 | |
| obj-003 | 黑山阵地 | defense-line | us | `122.1,41.7\|122.4,41.5` | | |

坐标规则：
- 点状要素：`lon,lat`（单点）
- 线状/面状要素：多点用 `|` 分隔，如 `lon1,lat1|lon2,lat2|lon3,lat3`
- 圆形区域：`lon,lat,radius`（圆心 + 半径，单位米）
- 类型从模板目录枚举中选择（Excel 下拉菜单）

---

**Sheet5：出场表（哪个对象在哪幕出现）**

| 对象id | 幕序号 | 角色 | 进场位置（可选） | 备注 |
|--------|--------|------|-----------------|------|
| obj-001 | 2 | actor | `123.1,41.0` | 第2幕廖兵团在此位置 |
| obj-001 | 4 | actor | `122.5,40.8` | 第4幕移动到这里 |
| obj-002 | 3 | actor | | 防线位置不变，用演员表坐标 |
| obj-003 | 3,4,5 | scenery | | 第3-5幕作为背景布景 |

出场规则：
- 幕序号支持逗号分隔（`2,4`）或范围（`3-5`），py 脚本展开
- 进场位置可选，不填则使用演员表里的默认坐标
- 角色：`actor`（这幕叙事主体）/ `scenery`（背景布景）
- 全程可见的演员：幕序号填 `*`

---

## 八、AI 工作模式

### 8.1 核心原则

```
AI 不负责创建对象（系统按模板机械执行）
AI 不负责视觉设计（模板定义）
AI 不直接操作组件（图标/模型/线型）
AI 不直接读写 project.json（只和语义接口交互）

AI 负责：
  逐幕质量检查（这幕的视觉目标达成了吗）
  响应自然语言修改请求
  下发操作指令（位置/可见性/标注/语义属性）
```

### 8.2 数据流

```
用户发起 AI 请求
       ↓
服务端组装 ActContext（从内存副本读取）
       ↓
发给 Claude API
       ↓
AI 返回操作指令列表（JSON）
       ↓
服务端执行指令 → 更新内存副本
       ↓
SSE 推送变更 patch 给前端
       ↓
前端 ProjectStore.applyPatch() → isDirty = true
       ↓
用户确认后手动保存
```

### 8.3 逐幕处理（ReAct 模式）

```
for each act:
  输入：ActContext（~1-2KB，见 4.4）
  AI 判断：这幕的视觉目标是否达成
  AI 输出：操作指令列表
  服务端执行 → SSE 推送前端 → 返回执行结果给 AI
  AI 确认 → 进入下一幕
```

### 8.4 操作指令格式

AI 返回结构化 JSON，服务端解析执行，不是自由文本：

```typescript
interface AIInstruction {
  op: 'move'              // 移动对象（更新 overrideTransform 或 transform）
    | 'set_visibility'    // 控制可见幕（更新 track）
    | 'update_label'      // 修改标注
    | 'update_prop'       // 修改语义属性
    | 'add_effect'        // 添加特效
    | 'add_motion'        // 添加路径运动
    | 'place_object'      // 从模板实例化新对象
  objectId?: string       // place_object 时为空（新建）
  params: Record<string, any>
  reason: string          // 给用户看的说明，显示在操作日志里
}

interface ExecutionResult {
  success: boolean
  objectId?: string       // place_object 时返回新建的 id
  error?: string
  snapshot?: ActContext   // 执行后的幕状态，AI 确认用
}
```

### 8.5 语义接口（服务端）

```
# 读
get_act(seq)                          → ActContext
get_object(id)                        → SceneObject 语义摘要
get_project_summary()                 → 轻量项目摘要

# 写（执行后 SSE 推送前端）
place_object(templateId, name, position, side, actIndexes[], semanticProps?)
move_object(objectId, position, actSeq?)   // actSeq 指定幕时更新 overrideTransform
set_visibility(objectId, actIndexes[])
update_label(objectId, text)
update_semantic_prop(objectId, propKey, value)
add_effect(objectId, effectType, params, actSeq)
add_motion(objectId, keyframes[], actSeq)
```

---

## 九、_origin 记录与学习能力

### 9.1 现在就做：_origin 记录

所有对象和操作都记录来源，数据不丢失：

```typescript
meta: {
  _origin: 'ai' | 'human'
  _lastModifiedBy: 'ai' | 'human'
  _lastModifiedAt: string
}
```

### 9.2 未来三个阶段（最后开发）

```
阶段1：操作日志（数据积累）
  记录所有操作，不做分析

阶段2：快照对比
  AI 初始状态 vs 人工调整后状态
  分析 AI 的"错误模式"

阶段3：规律提炼
  足够数据后自动提炼领域知识
  补充到 system prompt
```

---

## 十、待解决问题

### 设计阶段必须考虑

1. **模板分类管理**（重中之重）
   模板库会越来越大，分类体系和管理工具至关重要
   具体方案重构时设计

2. **内置地理数据库数据来源**
   不能用 AI 生成（坐标精度不够），需要从 Natural Earth / OSM 提取或人工整理
   历史地图（如 1948 年铁路）和现代地图不同，需明确数据集范围
   建议初期只支持中国境内主要铁路和河流（约 50 条），人工审核后上线

3. **模板版本管理**
   模板更新后已有实例不受影响（深拷贝实例化）

4. **ShapeComponent polygon 坐标系**
   固定形状（箭头、星形）：相对坐标，随 transform 移动
   地理区域（控制区、封锁区）：绝对地理坐标，transform 仅作锚点
   需在实现时明确区分

5. **线条对象的 transform 语义**
   线条对象 transform 作为锚点（编辑器选中和 AI 引用用）
   move 操作平移所有 points，不只移动 transform

### 技术实现待确认

6. **动画系统详细设计**
   关键帧 diff 机制，插值函数
   待专门设计，接口已预留

7. **线条 draw 动画**
   防线逐渐延伸效果
   需要专门设计插值函数，P3 优先级

8. **摄像头初始值算法**
   根据这幕所有对象坐标范围自动推算高度

---

## 十一、实现顺序

```
第一阶段：最小可验证版本（先跑通，再扩展）
  1. 新类型定义（SceneObject + Component + TrackNode + ProjectFile）
  2. 前端 ProjectStore（Pinia，load/save/读写接口）
  3. 服务端 project.json 读写接口（GET/POST /projects/:id）
  4. 渲染层支持新结构（先只做 poi + line + label 三种组件）
  5. 手写一个 project.json 测试，能在地图上显示
  → 第一阶段结束：能看到东西，设计问题早发现

第二阶段：模板体系
  6. 模板资产库数据结构 + CRUD 接口
  7. 模板分类管理设计（重中之重，这里要认真设计）
  8. 模板管理界面（创建/编辑/预览）
  9. 内置地理数据库（基础版，中国主要铁路+河流，人工整理）
  10. 渲染层补全（area / shape / geo 组件）

第三阶段：输入流程
  11. Excel 模板设计（五个 Sheet，含下拉枚举）
  12. py 脚本（格式转换 + 校验，错误精确到行号）
  13. 导入接口（无 AI，机械执行：查模板库实例化，查地理库创建 GEO）
  14. 导入后自动估算时长 + 镜头初始值

第四阶段：编辑器
  15. 编辑器主界面（地图 + 时间轴 + 属性面板）
  16. 对象属性面板（语义属性编辑，不含组件配置）
  17. 镜头调整（人工调整为主）
  18. isDirty 标记 + 手动保存按钮 + beforeunload 提示
  19. autosave 自动备份（60s，崩溃恢复）

第五阶段：AI 工作模式
  20. 服务端内存副本 + SSE 推送机制
  21. ActContext 组装接口
  22. 操作指令执行引擎（move / set_visibility / update_label 等）
  23. 逐幕处理 + ReAct 循环
  24. _origin 记录机制

第六阶段：动画系统
  25. 样式关键帧 P0（opacity）
  26. 样式关键帧 P1（scale + radius）
  27. 线条 draw 动画（P3，专门设计）

第七阶段：学习能力（最后开发）
  28. 操作日志系统
  29. 快照对比分析
  30. 规律提炼

直接移植（不需要重写）：
  视频导出（server/utils/ffmpeg.ts + server/routes/exports.ts）
  资产管理（server/routes/assets.ts + 前端资产组件）
  字幕系统（src/utils/subtitles.ts）
  Cesium 初始化 + 特效 + 相机过渡（cesium/ 目录下工具函数）
```

---

## 十二、旧项目处理

**从零开始，不做兼容，抛掉历史包袱。**

- 旧项目继续用旧代码运行，不强制迁移
- spine 数据（台词/时间/地点）可手动迁移到新 acts.json
- objects 数据作为参考，重新用模板实例化
- 旧代码作为参考资料保留
