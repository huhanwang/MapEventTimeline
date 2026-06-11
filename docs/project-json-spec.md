# project.json 数据结构规范

> 版本：v1.0
> 日期：2026-04-15
> 状态：已确认，可实现

---

## 设计原则

1. **时间用绝对秒数**：所有时间字段（track、camera）均为绝对时间（秒），不绑定幕。幕的 duration 只影响镜头估算，不影响对象 track。
2. **单文件存储**：整个项目存为一个 `project.json`，原子读写，无多文件一致性问题。
3. **前端内存为唯一数据源**：所有修改先改内存，用户手动保存才写磁盘。
4. **alwaysVisible 语义明确**：全程可见的对象用 `alwaysVisible: true`，不用 `track: null` 隐式表达。
5. **线条 draw 动画预留字段**：TrackNode.motion 字段现在就设计，暂不实现渲染。

---

## 顶层结构

```typescript
interface ProjectFile {
  meta:    ProjectMeta
  acts:    Act[]
  objects: SceneObject[]
  camera:  CameraNode[]
}
```

---

## 一、ProjectMeta

```typescript
interface ProjectMeta {
  id:          string
  title:       string
  background?: string   // 事件背景（一段话）
  goal?:       string   // 整体叙事目标
  colorScheme: {
    us:      string     // 我方颜色，默认 #e84040
    enemy:   string     // 敌方颜色，默认 #4488ff
    neutral: string     // 中立颜色，默认 #888888
  }
  createdAt: string     // ISO 8601
  updatedAt: string
}
```

---

## 二、Act（幕）

```typescript
interface Act {
  seq:       number     // 序号，从 1 开始，唯一，不可重复
  title:     string
  narration: string     // 台词/口播正文
  goal?:     string     // 这幕的视觉目标（AI 质检用）
  duration:  number     // 秒，人工可调，导入时按字数估算
  startTime: number     // 秒，绝对时间，由前端根据各幕 duration 累加计算
                        // ⚠️ 存储时写入，方便直接读取；修改 duration 后需重新计算所有幕的 startTime
}
```

> **startTime 的维护规则**：
> - 第1幕 startTime = 0
> - 第N幕 startTime = 前N-1幕的 duration 之和
> - 任何幕的 duration 改变后，该幕之后所有幕的 startTime 都要重新计算
> - 这个计算由前端 store 的 `recalcActStartTimes()` 统一处理

---

## 三、SceneObject（场景对象）

```typescript
interface SceneObject {
  id:   string
  name: string

  // 世界坐标（锚点）
  // 点状要素：对象中心
  // 线条要素：第一个点（或质心），AI 引用位置用，不参与渲染
  // GEO 要素：近似中点，AI 引用用
  transform: {
    lon:       number
    lat:       number
    height?:   number   // 米，默认 0（地面）
    scale?:    number   // 缩放倍数，默认 1
    rotation?: number   // 朝向，度，顺时针，默认 0（正北）
  }

  // 样式（可被子对象继承/覆盖）
  style?: {
    side?:    'us' | 'enemy' | 'neutral'  // 决定颜色，映射到 meta.colorScheme
    color?:   string                       // 显式颜色，设置后忽略 side 映射
    opacity?: number                       // 0~1，默认 1
  }

  // 挂载的组件（决定长什么样）
  // 一个对象可以挂多个组件，如 circle + label
  components?: Component[]

  // 子对象（Group 模式）
  // 子对象继承父对象的 style，可单独覆盖
  // 子对象的 transform 是相对父对象的偏移（lon/lat 单位：度）
  children?: SceneObject[]

  // 时间轴控制
  alwaysVisible?: boolean   // true = 全程可见，忽略 track
  track?:         TrackNode[]

  // 元数据
  meta: {
    templateId?:      string   // 来自哪个模板（实例化时记录）
    semanticType?:    string   // 语义类型，如 "armored-division"
    aliases?:         string[] // 自然语言别名，AI 匹配用
    purpose?:         string   // 这个对象表达什么（一句话，AI 质检用）
    _origin?:         'ai' | 'human'
    _lastModifiedBy?: 'ai' | 'human'
    _lastModifiedAt?: string
  }
}
```

### 样式继承规则

```
父对象 style.side = "enemy"
  子对象无 style          → 继承 → 渲染成敌方颜色
  子对象 style.side = "us" → 覆盖 → 渲染成我方颜色
  子对象 style.color = "#f00" → 显式颜色，忽略 side 映射
```

---

## 四、Component（组件）

组件决定对象"长什么样"，一个对象可挂多个组件。

### 4.1 CircleComponent

```typescript
interface CircleComponent {
  type:   'circle'
  radius: number    // 米
}
```

### 4.2 PolygonComponent

```typescript
interface PolygonComponent {
  type:       'polygon'
  coordSpace: 'geo' | 'local'
  // geo:   绝对地理坐标（lon/lat，度）
  // local: 相对 transform 的偏移（单位：米，x=东，y=北）
  points: { lon: number; lat: number }[]   // geo 模式
       // { x: number; y: number }[]       // local 模式（同一字段，按 coordSpace 解释）
  filled?:       boolean  // 是否填充，默认 true
  strokeWidth?:  number   // 边框宽度，默认 1
}
```

### 4.3 RingsComponent（同心圆，脉冲波纹效果）

```typescript
interface RingsComponent {
  type:   'rings'
  radii:  number[]   // 米，多个半径，如 [5000, 10000, 15000]
  filled: false      // 只画圆环，不填充
}
```

### 4.4 LineComponent

```typescript
interface LineComponent {
  type:   'line' | 'railway' | 'blockade'
  // line:     普通线（防线/前线/补给线/公路/河流等，通过样式区分）
  // railway:  铁路（特殊枕木纹理，内置渲染）
  // blockade: 封锁线（特殊军事符号，内置渲染）

  points: { lon: number; lat: number }[]
  width?:        number     // 像素，默认 2
  dashPattern?:  number[]   // 虚线模式，如 [8, 4]，默认实线
  arrowHead?:    'none' | 'end' | 'both'   // 默认 none
  arrowSize?:    number     // 像素，默认 12
}
```

> **线条对象的 transform 语义**：
> `transform.lon/lat` 取 points[0]（第一个点），仅作为 AI 引用锚点。
> `move` 操作平移所有 points，同时更新 transform。

### 4.5 IconComponent（2D 图标）

```typescript
interface IconComponent {
  type:     'icon'
  assetId:  string   // 资产库图片 id
  width?:   number   // 像素，默认 32
  height?:  number   // 像素，默认 32
  anchor?:  { x: number; y: number }   // 0~1，默认 { x: 0.5, y: 0.5 }（中心）
}
```

### 4.6 ModelComponent（3D 模型）

```typescript
interface ModelComponent {
  type:    'model'
  assetId: string
  scale?:  number   // 默认 1
}
```

### 4.7 LabelComponent（文字标注）

```typescript
interface LabelComponent {
  type:        'label'
  text:        string
  fontSize?:   number   // 像素，默认 14
  offset?:     { x: number; y: number }   // 像素偏移，默认 { x: 0, y: -20 }
  background?: boolean  // 是否显示背景框，默认 false
}
```

### 4.8 GeoComponent（内置地理数据库）

```typescript
interface GeoComponent {
  type:    'geo'
  uid:     string   // 内置地理数据库 uid，如 "geo-railway-beining"
  geoType: 'border' | 'region' | 'waterway' | 'railway' | 'road' | 'river'
}
```

### 联合类型

```typescript
type Component =
  | CircleComponent
  | PolygonComponent
  | RingsComponent
  | LineComponent
  | IconComponent
  | ModelComponent
  | LabelComponent
  | GeoComponent
```

---

## 五、TrackNode（时间轴节点）

控制对象在哪些时间段可见，以及该时段的状态变化（基于 keyframe-design.md v1.0）。

```typescript
interface TrackNode {
  id:        string
  startTime: number   // 绝对时间，秒
  duration:  number   // 秒

  // 块的基础状态（进入块时的初始值）
  // 不设置时使用 SceneObject 的默认 transform/style
  baseTransform?: Transform
  baseStyle?:     Style

  // 块内部的关键帧（时间相对于 startTime）
  // 支持 transform、style、componentProps 的插值动画
  keyframes?: Keyframe[]

  // 元数据
  meta?: {
    actSeq?: number                // 关联的幕序号（可选）
    role?:   'actor' | 'scenery'   // 角色类型
    _origin?: 'ai' | 'human'
  }
}
```

### Keyframe（关键帧）

```typescript
interface Keyframe {
  time: number   // 相对于 TrackNode.startTime 的秒数

  // 可变的属性（只记录变化的，diff）
  transform?:      Partial<Transform>
  style?:          Partial<Style>
  componentProps?: ComponentProps

  // 缓动函数（从上一帧到这一帧）
  easing?: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'step'
}
```

### ComponentProps（组件可动画属性）

```typescript
interface ComponentProps {
  // 线条/多边形 — 形状变化
  // 点数不要求一致，渲染时按距离重采样后插值
  points?: { lon: number; lat: number }[]

  // 线条 — 动态绘制进度（0=未画出，1=完整）
  // 渲染时按 drawProgress 截取 points 长度
  drawProgress?: number

  // 圆形
  radius?: number

  // 标注
  labelText?: string
  fontSize?:  number

  // 图标/模型
  iconScale?: number

  // 线条样式
  width?: number
}
```

### 关键帧插值规则

```
1. 找到当前时间所在的 TrackNode
2. 从 baseTransform/baseStyle 开始
3. 找到当前时间前后的两个关键帧
4. 按缓动函数插值计算当前状态
5. 没有关键帧的属性保持 base 状态不变
```

---

## 六、CameraNode（镜头节点）

```typescript
interface CameraNode {
  id:        string
  startTime: number   // 绝对时间，秒
  duration:  number   // 秒，这个镜头持续多久

  position: {
    lon:    number
    lat:    number
    height: number    // 米
  }
  orientation: {
    heading: number   // 度，顺时针，0 = 正北
    pitch:   number   // 度，负值向下，-90 = 垂直俯视
    roll:    number   // 度，默认 0
  }

  // 过场动画（从上一个镜头飞到这个镜头的方式）
  // 第一个镜头的 transition 忽略（直接 cut）
  transition?: {
    type:     'cut' | 'fly'
    flyMode?: 'direct' | 'arc' | 'orbit' | 'zoom-out-in' | 'dive'
    duration?: number   // 秒，飞行时长，默认 2
    easing?:   'linear' | 'ease-in' | 'ease-out' | 'ease-in-out'
    orbitAngle?: number // 度，orbit 模式专用，绕行角度
  }

  _origin?: 'ai' | 'human'   // 人工调整的节点，AI 优化时跳过
}
```

---

## 七、完整示例

```json
{
  "meta": {
    "id": "proj-liaoshen-003",
    "title": "辽沈战役·廖兵团覆灭",
    "background": "1948年10月，东北野战军发起对廖耀湘兵团的围歼战",
    "goal": "展示廖兵团被围歼的全过程，重点呈现塔山阻击和黑山阻击的战略意义",
    "colorScheme": {
      "us": "#e84040",
      "enemy": "#4488ff",
      "neutral": "#888888"
    },
    "createdAt": "2026-04-15T10:00:00Z",
    "updatedAt": "2026-04-15T10:00:00Z"
  },

  "acts": [
    {
      "seq": 1,
      "title": "态势总览",
      "narration": "1948年10月，辽沈战役进入决定性阶段。廖耀湘兵团12万人被围困在辽西走廊，东北野战军从四面合围。",
      "goal": "展示整体战场态势，廖兵团被包围的大局",
      "duration": 25,
      "startTime": 0
    },
    {
      "seq": 2,
      "title": "塔山阻击",
      "narration": "塔山阵地，四纵死守六天六夜，以伤亡3000人的代价阻断国军增援通道。",
      "goal": "聚焦塔山防线，展示阻击态势和敌我对比",
      "duration": 20,
      "startTime": 25
    },
    {
      "seq": 3,
      "title": "合围收紧",
      "narration": "10月26日，廖兵团在胡家窝棚被全歼，廖耀湘被俘。",
      "goal": "展示包围圈收紧，廖兵团最终覆灭",
      "duration": 20,
      "startTime": 45
    }
  ],

  "objects": [
    {
      "id": "obj-shenyang",
      "name": "沈阳",
      "coordSpace": "world",
      "transform": { "lon": 123.43, "lat": 41.80 },
      "style": { "side": "enemy" },
      "components": [
        { "type": "circle", "radius": 8000 },
        { "type": "label", "text": "沈阳", "fontSize": 14, "offset": { "x": 0, "y": -22 } }
      ],
      "track": [
        { "id": "trk-shenyang-1", "startTime": 0, "duration": 65 }
      ],
      "meta": { "templateId": "tpl-strategic-city", "semanticType": "strategic-city" }
    },

    {
      "id": "obj-liao-corps",
      "name": "廖耀湘兵团",
      "coordSpace": "world",
      "transform": { "lon": 122.5, "lat": 41.2 },
      "style": { "side": "enemy" },
      "components": [
        { "type": "circle", "radius": 18000 },
        { "type": "label", "text": "廖兵团", "fontSize": 13 }
      ],
      "track": [
        {
          "id": "trk-liao-1",
          "startTime": 0,
          "duration": 25,
          "meta": { "actSeq": 1, "role": "actor" }
        },
        {
          "id": "trk-liao-2",
          "startTime": 25,
          "duration": 20,
          "baseTransform": { "lon": 122.5, "lat": 41.2 },
          "keyframes": [
            { "time": 0,  "transform": { "lon": 122.5, "lat": 41.2 } },
            { "time": 20, "transform": { "lon": 122.1, "lat": 40.9 }, "easing": "ease-in-out" }
          ],
          "meta": { "actSeq": 2, "role": "actor" }
        },
        {
          "id": "trk-liao-3",
          "startTime": 45,
          "duration": 20,
          "baseTransform": { "lon": 122.1, "lat": 40.9 },
          "baseStyle": { "side": "enemy", "opacity": 0.4 },
          "keyframes": [
            { "time": 0,  "transform": { "lon": 122.1, "lat": 40.9 }, "componentProps": { "radius": 18000 } },
            { "time": 20, "transform": { "lon": 122.0, "lat": 41.0 }, "componentProps": { "radius": 8000 }, "easing": "ease-in" }
          ],
          "meta": { "actSeq": 3, "role": "actor" }
        }
      ],
      "meta": {
        "templateId": "tpl-armored-corps",
        "semanticType": "armored-division",
        "purpose": "廖耀湘兵团主力，被围歼的核心目标",
        "_origin": "human"
      }
    },

    {
      "id": "obj-tashan-line",
      "name": "塔山防线",
      "coordSpace": "world",
      "transform": { "lon": 120.6, "lat": 40.6 },
      "style": { "side": "us" },
      "components": [
        {
          "type": "line",
          "points": [
            { "lon": 120.6, "lat": 40.6 },
            { "lon": 120.8, "lat": 40.5 },
            { "lon": 121.1, "lat": 40.4 }
          ],
          "width": 3,
          "dashPattern": [8, 4]
        }
      ],
      "track": [
        {
          "id": "trk-tashan-1",
          "startTime": 25,
          "duration": 40,
          "keyframes": [
            { "time": 0, "componentProps": { "drawProgress": 0 } },
            { "time": 5, "componentProps": { "drawProgress": 1 }, "easing": "ease-out" }
          ],
          "meta": { "actSeq": 2, "role": "scenery" }
        }
      ],
      "meta": { "templateId": "tpl-defense-line", "semanticType": "defense-line" }
    },

    {
      "id": "obj-encircle",
      "name": "包围圈",
      "coordSpace": "world",
      "transform": { "lon": 122.2, "lat": 41.1 },
      "style": { "side": "us", "opacity": 0.25 },
      "components": [
        {
          "type": "polygon",
          "coordSpace": "geo",
          "points": [
            { "lon": 121.8, "lat": 41.5 },
            { "lon": 122.6, "lat": 41.5 },
            { "lon": 122.8, "lat": 40.9 },
            { "lon": 121.6, "lat": 40.8 },
            { "lon": 121.8, "lat": 41.5 }
          ]
        }
      ],
      "track": [
        {
          "id": "trk-enc-1",
          "startTime": 10,
          "duration": 15,
          "meta": { "actSeq": 1, "role": "scenery" }
        },
        {
          "id": "trk-enc-2",
          "startTime": 45,
          "duration": 20,
          "keyframes": [
            { "time": 0,  "componentProps": { "points": [
              { "lon": 121.8, "lat": 41.5 }, { "lon": 122.6, "lat": 41.5 },
              { "lon": 122.8, "lat": 40.9 }, { "lon": 121.6, "lat": 40.8 },
              { "lon": 121.8, "lat": 41.5 }
            ]}},
            { "time": 20, "componentProps": { "points": [
              { "lon": 122.0, "lat": 41.3 }, { "lon": 122.4, "lat": 41.3 },
              { "lon": 122.5, "lat": 41.0 }, { "lon": 121.9, "lat": 40.9 },
              { "lon": 122.0, "lat": 41.3 }
            ]}, "easing": "ease-in-out" }
          ],
          "meta": { "actSeq": 3, "role": "actor" }
        }
      ],
      "meta": { "semanticType": "control-area", "purpose": "解放军包围圈" }
    },

    {
      "id": "obj-geo-railway",
      "name": "北宁铁路",
      "coordSpace": "world",
      "transform": { "lon": 121.0, "lat": 40.8 },
      "style": {},
      "components": [
        { "type": "geo", "uid": "geo-railway-beining", "geoType": "railway" }
      ],
      "track": [
        { "id": "trk-railway-1", "startTime": 0, "duration": 65 }
      ],
      "meta": { "semanticType": "railway" }
    }
  ],

  "camera": [
    {
      "id": "cam-1",
      "startTime": 0,
      "duration": 25,
      "position": { "lon": 122.0, "lat": 41.5, "height": 800000 },
      "orientation": { "heading": 0, "pitch": -60, "roll": 0 },
      "transition": { "type": "cut" },
      "_origin": "human"
    },
    {
      "id": "cam-2",
      "startTime": 25,
      "duration": 20,
      "position": { "lon": 120.9, "lat": 40.5, "height": 150000 },
      "orientation": { "heading": 10, "pitch": -45, "roll": 0 },
      "transition": {
        "type": "fly",
        "flyMode": "zoom-out-in",
        "duration": 3.0,
        "easing": "ease-in-out"
      },
      "_origin": "human"
    },
    {
      "id": "cam-3",
      "startTime": 45,
      "duration": 20,
      "position": { "lon": 122.2, "lat": 41.1, "height": 300000 },
      "orientation": { "heading": 0, "pitch": -55, "roll": 0 },
      "transition": {
        "type": "fly",
        "flyMode": "arc",
        "duration": 2.5,
        "easing": "ease-in-out"
      },
      "_origin": "human"
    }
  ]
}
```

---

## 八、关键约束和边界情况

### 8.1 track 的可见性控制

```
track 为空数组 []     → 对象永不显示（合法，用于暂时隐藏）
track 有节点          → 只在节点覆盖的时间段内渲染
track 未设置          → 等同于空数组，对象不可见
```

> **注意**：V1 的 `alwaysVisible: true` 已废弃，全程可见的对象用一个覆盖全时长的 TrackNode 表示。

### 8.2 baseTransform 和关键帧的作用范围

```
TrackNode 无 baseTransform → 用 SceneObject.transform 的默认位置
TrackNode 有 baseTransform → 这段时间从 baseTransform 开始
TrackNode 有 keyframes    → 从 base 状态插值到关键帧状态
两个相邻 TrackNode 之间的间隙  → 对象不可见（不在任何 track 内）
```

### 8.3 camera 节点的时间覆盖

```
相机节点按 startTime 排序
当前时间落在哪个节点的 [startTime, startTime+duration) 内，就用那个节点的参数
两个节点之间如有间隙，保持上一个节点的最终状态（不飞行）
transition 是从上一个节点飞到当前节点的过场，第一个节点的 transition 忽略
```

### 8.4 Act.startTime 的维护

```
startTime 是冗余字段（可由 duration 累加推算），但存储以方便读取。
修改任意幕的 duration 后，必须重新计算该幕及之后所有幕的 startTime。
前端 store 提供 recalcActStartTimes() 统一处理，禁止直接修改 startTime。
```

### 8.5 线条对象的 transform

```
transform.lon/lat 取 components[0].points[0]（第一个线条组件的第一个点）
仅作为 AI 引用锚点，不参与渲染
move 操作：平移所有 LineComponent 的所有 points，同时更新 transform
```

### 8.6 关键帧插值的边界情况

```
无关键帧                    → 保持 base 状态不变
只有一个关键帧 (time=0)     → 立即应用该关键帧的值
只有一个关键帧 (time>0)     → 0~time 之间保持 base，time 之后应用关键帧
两个关键帧之间              → 按缓动函数插值
超过最后一个关键帧的时间    → 保持最后一个关键帧的状态
```

---

## 九、与模板系统的关系

对象的 `meta.templateId` 记录来源模板，但实例化后是**深拷贝**，与模板完全解耦：

```
模板更新 → 已有实例不受影响
模板删除 → 已有实例继续正常工作
实例修改 → 不影响模板
```

模板系统的数据结构在 `templates.json` 中单独定义（待设计）。

---

## 十、不在 project.json 里的内容

以下内容**不存储**在 project.json 中：

| 内容 | 存储位置 |
|------|---------|
| 模板定义 | `server/data/templates.json` |
| 内置地理数据 | `public/geo/index.json` + GeoJSON 文件 |
| 图片/音频/视频资产 | `server/data/assets.json` + uploads/ |
| 字幕内容 | 待设计（可能在 acts[].subtitles） |
| 音频轨道 | 待设计（可能在顶层 audioTracks） |
| 视频导出配置 | 不持久化，每次导出时配置 |
