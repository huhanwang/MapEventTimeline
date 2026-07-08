# 下一阶段开发目标

> 更新日期：2026-06-16
> 定位：面向沙盘讲解、新闻展示、历史事件回顾的通用地图叙事平台

## 一、范围取舍

下一阶段优先开发“和地图、时间轴、对象状态、叙事结构强相关”的通用能力。

暂不把纯视频后期能力放进主线，例如底部人物卡、字幕包装、片头片尾、花字、纯剪辑转场等。这类内容更适合在剪辑软件里完成，项目内只保留能驱动地图状态、镜头、对象显隐和事件讲解的结构化数据。

## 二、核心目标

1. 从“地图动画编辑器”升级为“时间轴地图叙事编辑器”。
2. 支持远景态势、中景战线、近景单位细节的语义缩放。
3. 支持战役、新闻、历史事件等不同题材复用同一套对象、事件、镜头、态势层逻辑。
4. 提升兵棋风格表达：战线、控制区、攻击箭头、单位状态、模型动画。
5. 保持数据结构可导演、可编辑，而不是一次性写死的视频效果。

## 三、P0：叙事与时间轴骨架

### P0-1 章节/镜头脚本

目标：把讲解从手动拖时间轴变成结构化章节。

能力：
- 章节标题
- 时间范围
- 镜头目标
- 出场对象
- 重点对象
- 默认显示层级
- 可选说明文本字段，但不负责字幕排版

适用场景：
- 沙盘：锦州攻势、塔山阻击、廖耀湘西进
- 新闻：事件起因、扩散路径、现场位置、后续影响
- 历史：阶段一、阶段二、转折点、结局

建议数据：

```ts
interface NarrativeChapter {
  id: string
  title: string
  startTime: number
  endTime: number
  cameraId?: string
  focusObjectIds?: string[]
  visibleLayerPreset?: string
  note?: string
}
```

验收：
- 可在时间轴上看到章节块。
- 点击章节能跳转时间和镜头。
- 播放章节时对象显隐和地图层级可跟随。

### P0-2 事件标记

目标：在时间轴上明确表达关键事件，而不是只靠对象轨道。

能力：
- 事件点/事件段
- 事件类型：战斗、占领、转移、会师、包围、公告、灾害、事故、政治事件
- 事件关联对象
- 点击事件定位地图
- 事件可触发对象样式、镜头、层级切换

建议数据：

```ts
interface TimelineEvent {
  id: string
  title: string
  time: number
  duration?: number
  category: string
  objectIds?: string[]
  cameraId?: string
  layerPreset?: string
}
```

验收：
- 时间轴支持事件轨道。
- 点击事件能选中相关对象并移动到对应时间。
- 导出时事件可作为外部剪辑字幕的数据来源。

## 四、P1：地图语义缩放与态势层

### P1-1 地图层级模式

目标：镜头拉远不是简单缩小对象，而是切换表达层级。

层级：
- 战略层：控制区、战线、关键城市、集团/兵团箭头
- 战役层：纵队/军团、主要攻击方向、防线、关键地点
- 战术层：师团、分队、局部路径、战斗特效、模型

建议字段：

```ts
type MapSemanticLevel = 'strategic' | 'operational' | 'tactical'

interface SceneObject {
  // existing fields...
  semanticLevel?: MapSemanticLevel
  minZoomLevel?: MapSemanticLevel
  maxZoomLevel?: MapSemanticLevel
  proxyObjectId?: string
}
```

验收：
- 远景隐藏师团细节，显示上级态势。
- 近景显示具体单位和局部轨迹。
- 用户可为对象手动设置显示层级。

### P1-2 远景代理对象

目标：同一事件在不同尺度下使用不同对象表达。

例子：
- 近景：一纵3师、独4师、独6师模型和符号。
- 远景：一纵/四纵趋势箭头和名称。

能力：
- 对象可声明远景代理。
- 代理对象可独立设置箭头、标注、控制区。
- 镜头层级变化时自动切换。

验收：
- 一组师团可以在远景合并成一个纵队态势箭头。
- 不需要复制时间轴逻辑，代理跟随原对象组的时间范围。

### P1-3 标注和符号 LOD 完善

目标：继续使用 Cesium 官方 `scaleByDistance`、`translucencyByDistance`、`distanceDisplayCondition`，形成稳定预设。

能力：
- 按对象类型自动套显示策略。
- 支持选中对象强制显示。
- 支持章节内临时提升某类标注优先级。

验收：
- 手机导出远景不被标签遮挡。
- 近景仍可读具体单位和地名。

## 五、P1：兵棋风格箭头与战线

### P1-4 HOI 风格战役箭头

目标：把当前趋势箭头升级为更有兵棋感的战役计划箭头。

样式：
- 宽尾窄头
- 半透明填充
- 阵营色渐变
- 外描边
- 内部流光/条纹
- 攻击、撤退、合围、牵制、防御等类型

建议字段：

```ts
interface TacticalComponent {
  // existing fields...
  arrowStyle?: 'plain' | 'battle-plan' | 'encircle' | 'retreat' | 'defense'
  fillGradient?: boolean
  flow?: boolean
  flowSpeed?: number
}
```

验收：
- 远景下箭头能表达主要攻势方向。
- 播放时箭头内部有方向感。
- 不依赖剪辑软件后期效果。

### P1-5 战线组件

目标：表达接触线、防线、推进线和目标线。

能力：
- 当前战线 `frontLine`
- 目标线 `objectiveLine`
- 防御线 `defenseLine`
- 攻击方向箭头连接当前线与目标线
- 时间轴关键帧驱动战线推进

适用场景：
- 沙盘战线推进
- 新闻事件扩散边界
- 历史事件势力范围变化

验收：
- 战线可随时间变化。
- 战线样式和阵营色绑定。
- 可与控制区联动。

### P1-6 县域/行政区控制区

目标：用行政区控制状态表达占领和战线，而不是手绘大面。

设计：
- 行政区不默认显示全部边界。
- 同阵营相邻行政区 dissolve/union 成控制区面。
- 敌我相邻行政区共享边界生成战线。
- 争夺区、包围区、新占领区使用不同状态。

建议数据：

```ts
interface RegionControlEvent {
  regionId: string
  time: number
  owner: string
  status?: 'controlled' | 'contested' | 'encircled' | 'neutral'
}
```

技术策略：
- 行政区 GeoJSON 预处理。
- 生成 `regionById`、`neighbors`、`sharedBoundary`。
- 只在控制状态变化的时间点重算控制面和战线。
- 缓存 `owner/status/timeStep -> MultiPolygon/MultiLineString`。

验收：
- 远景只看到控制面和战线，不显示密集县界。
- 状态变化时控制区推进自然发生。
- 可用于中国县域战役，也可用于新闻行政区事件。

## 六、P2：单位、势力与指挥系统

### P2-1 势力系统

目标：统一颜色、旗帜、控制区、箭头、单位符号。

建议数据：

```ts
interface Faction {
  id: string
  name: string
  shortName?: string
  color: string
  secondaryColor?: string
  flagAssetId?: string
}
```

对象字段：

```ts
factionId?: string
```

验收：
- 对象可从势力继承颜色。
- 箭头、控制区、标签、旗帜颜色一致。
- 可用于军事、新闻组织、国家、政党、机构等题材。

### P2-2 势力旗帜组件

目标：在地图上表达阵营归属。

能力：
- 小旗帜、圆章、横幅样式。
- 复用标注 LOD。
- 可挂在部队、城市、控制区、指挥部上。

验收：
- 关键单位和地点能显示阵营标识。
- 远景可替代部分文字标签。

### P2-3 将领/人物数据

目标：结构化人物，不把人物信息写死在标签里。

建议数据：

```ts
interface Person {
  id: string
  name: string
  factionId?: string
  portraitAssetId?: string
  title?: string
  role?: string
  summary?: string
  tags?: string[]
}
```

对象引用：

```ts
personId?: string
```

验收：
- 对象可关联人物。
- 选中对象时可读取人物信息。
- 人物头像可作为地图 marker 或导出给后期卡片使用。

### P2-4 地图头像 marker

目标：在地图上定位关键人物，而不是做完整视频卡片。

能力：
- 圆形头像 billboard。
- 阵营色外圈。
- LOD 显隐。
- 点击头像选中人物或关联对象。

验收：
- 关键人物位置清晰。
- 不形成头像墙。
- 适合战役、新闻人物、历史人物。

## 七、P2：模型与单位状态

### P2-5 glTF 动画支持

目标：支持播放 glTF/glb 内置动画，用关键帧切换状态。

能力：
- `Idle`
- `Walk/Run`
- `Attack`
- `Stop`
- 动画速度
- 循环/单次

建议字段：

```ts
interface ModelComponent {
  // existing fields...
  animationMode?: 'none' | 'all' | 'named'
  animationName?: string
  animationLoop?: boolean
  animationSpeed?: number
}
```

关键帧可覆盖：

```ts
modelAnimation?: {
  name: string
  loop?: boolean
  speed?: number
}
```

验收：
- 有动画的 glTF 能按名称播放。
- 时间轴可切换动画状态。
- 没有动画的模型不报错，可退化为静态模型。

### P2-6 地图单位轻动画

目标：即使模型没有骨骼动画，也能让单位有生命感。

能力：
- 行军轻微浮动
- 战斗抖动
- 选中脉冲
- 朝向跟随路径
- 停止时 idle 微动

验收：
- 不依赖模型资源。
- 播放态和导出态稳定。
- 可按对象状态启用。

### P2-7 战斗状态组件

目标：表达局部战斗状态，而不是只显示移动。

状态：
- 交火
- 攻击受阻
- 撤退
- 包围
- 增援
- 轰炸

表现：
- 烟尘、爆炸、火光
- 状态图标
- 短时脉冲圈
- 箭头颜色变化

验收：
- 战斗状态可绑定时间轴。
- 不同状态有不同视觉样式。

## 八、P3：编辑效率与复用

### P3-1 模板系统

目标：快速创建常用叙事对象。

模板：
- 进攻单位
- 防守阵地
- 战役箭头
- 控制区
- 战线
- 人物头像
- 势力旗帜
- 新闻地点
- 历史事件节点

验收：
- 新建对象不需要从零配置组件。
- 模板可保存和复用。

### P3-2 图例系统

目标：给观众解释颜色、箭头、符号含义。

能力：
- 地图图例对象
- 可随章节显示/隐藏
- 从势力和组件样式自动生成

验收：
- 视频导出时能短暂显示图例。
- 不依赖后期手工制作。

### P3-3 小地图/全局态势图

目标：在局部讲解时保留全局位置感。

能力：
- 角落小地图
- 当前镜头范围框
- 关键对象点位
- 可按章节开关

验收：
- 手机视频中观众知道当前局部位于哪里。
- 不遮挡主地图。

## 九、建议实施顺序

1. 章节/镜头脚本
2. 事件标记
3. 地图层级模式 + 远景代理对象
4. HOI 风格战役箭头
5. 战线组件
6. 县域/行政区控制区
7. 势力系统 + 旗帜组件
8. 人物数据 + 地图头像 marker
9. glTF 动画支持 + 单位轻动画
10. 战斗状态组件
11. 模板系统、图例、小地图

## 十、非目标

以下暂不纳入主线：

- 完整视频剪辑器
- 底部人物卡片的最终排版
- 字幕花字和复杂字幕动画
- 音频编辑
- 片头片尾包装
- 游戏式 AI 推演和战斗数值系统

这些可以通过导出结构化数据或素材，在剪辑软件中完成。
