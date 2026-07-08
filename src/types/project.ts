// project.json 类型定义 — 基于 keyframe-design.md v1.0

// ─── 基础类型 ─────────────────────────────────────────────

export interface Transform {
  lon?:      number   // 经度
  lat?:      number   // 纬度
  height?:   number   // 米，默认 0
  scale?:    number   // 默认 1
  rotation?: number   // 度，顺时针，默认 0
}

export type ObjectSpace = 'map' | 'screen' | 'camera'
export type ScreenFit = 'cover' | 'contain' | 'fill'
export type OutputRatio = '16:9' | '9:16' | '4:3' | '1:1'
export type MapTool =
  | 'select'
  | 'circle'
  | 'polygon'
  | 'rings'
  | 'line'
  | 'railway'
  | 'blockade'
  | 'label'
  | 'icon'
  | 'model'
  | 'image'
  | 'video'
  | 'tactical-trend'
  | 'trapezoid'
  | 'triangle'
  | 'rectangle'
  | 'kf-path'

export interface ScreenLayout {
  x: number        // 0~1, center x
  y: number        // 0~1, center y
  width: number    // 0~1
  height: number   // 0~1
  zIndex?: number
  fit?: ScreenFit
  rotation?: number
}

export type EasingType = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'step'
export type PathInterpolation = 'linear' | 'smooth' | 'chaikin' | 'bspline'

export interface Style {
  color?:   string   // 显式颜色
  opacity?: number   // 0~1，默认 1
}

export type EffectType = 'pulse' | 'radar' | 'grid'

export interface TrackLoop {
  enabled: boolean
  mode: 'repeat' | 'pingpong'
  period: number
  delay?: number
  count?: number
}

// ─── 关键帧 ───────────────────────────────────────────────

// 组件可动画属性（只记录变化的，diff）
export interface ComponentProps {
  // 线条/多边形 — 形状变化
  // 点数不要求一致，渲染时按距离重采样后插值
  points?:       { lon: number; lat: number }[]

  // 线条 — 动态绘制进度（兼容 0~1；面板按百分比 0~100 编辑）
  // 渲染时按 drawProgress 截取 points 长度
  drawProgress?: number

  // 圆形
  radius?:       number

  // 标注
  labelText?:    string
  text?:         string
  fontSize?:     number
  color?:        string
  background?:   boolean
  backgroundColor?: string
  fontWeight?:   number
  lineHeight?:   number
  textAlign?:    'left' | 'center' | 'right'

  // 图标/模型
  iconScale?:    number

  // 线条样式
  width?:        number

  // 屏幕媒体布局
  screenLayout?: Partial<ScreenLayout>

  // 流动动画（趋势箭头 / 线条）
  flow?:      boolean
  flowSpeed?: number
}

export interface Keyframe {
  time:            number              // 相对于 TrackNode.startTime 的秒数
  transform?:      Partial<Transform>  // 绝对坐标关键帧（follow.position=false 时用）
  cameraState?:    Partial<CameraState>
  offset?: {                           // 相对父对象偏移关键帧（follow.position=true 时用）
    lon?:      number   // 度
    lat?:      number   // 度
    rotation?: number   // 度
  }
  style?:           Partial<Style>
  componentProps?:  ComponentProps
  easing?:          EasingType          // 从上一帧到这一帧的缓动，默认 linear
}

// ─── 组件类型 ─────────────────────────────────────────────

export interface CircleComponent {
  type:         'circle'
  radius:       number    // 米
  color?:       string    // 覆盖对象级 style.color
  opacity?:     number    // 整体透明度，覆盖对象级 style.opacity
  fillOpacity?: number    // 填充透明度（独立于描边），默认 0.35
  outlinePulse?: boolean
}

export interface PolygonComponent {
  type:          'polygon'
  points:        { lon: number; lat: number }[]   // shape='custom' 时手动画点；其他 shape 由参数生成，此字段忽略
  geoSourcePoints?: { lon: number; lat: number }[] // 地理导入原始点
  geoDensity?:   number   // 0~1，地理导入抽稀密度
  geoPreset?:    string   // 地理导入样式预设

  // 预设形状（默认 'custom' = 手动画点）
  shape?:        'custom' | 'trapezoid' | 'triangle' | 'rectangle'
  // 形状参数（shape != 'custom' 时生效，单位：米）
  size?:         number   // 主尺寸（梯形/矩形=宽，三角形=底边），默认 60000
  depth?:        number   // 纵深（梯形/矩形=高），默认 30000
  topRatio?:     number   // 梯形上底/下底比，0~1，默认 0.5
  heading?:      number   // 朝向，度，默认 0（正北）
  offsetX?:      number   // 本地横向偏移，米
  offsetY?:      number   // 本地纵向偏移，米

  fillColor?:    string
  fillOpacity?:  number   // 默认 0.4
  strokeColor?:  string
  strokeWidth?:  number   // 默认 1
  fillPattern?:  'solid' | 'stripe'
  outlinePulse?: boolean
}

export interface RingsComponent {
  type:    'rings'
  radii:   number[]   // 米，多个半径
  color?:  string     // 覆盖对象级 style.color
}

export interface LineComponent {
  type:         'line' | 'railway' | 'blockade'
  points:       { lon: number; lat: number }[]
  geoSourcePoints?: { lon: number; lat: number }[] // 地理导入原始点
  geoDensity?:   number   // 0~1，地理导入抽稀密度
  geoPreset?:    string   // 地理导入样式预设
  width?:       number     // 像素，默认 2
  color?:       string     // 覆盖对象级 style.color
  interpolation?: PathInterpolation
  tension?:     number     // smooth 张力 0~1，默认 1.0
  iterations?:  number     // chaikin 细分次数 1~5，默认 3
  dashPattern?: number[]   // 虚线模式，如 [8, 4]，默认实线
  dashLength?:  number     // 虚线长度，铁路纹理默认 20
  glow?:        boolean
  glowPower?:   number
  taperPower?:  number
  flow?:        boolean
  flowSpeed?:   number
  outline?:     boolean
  secondaryColor?: string  // 铁路轨芯色
  outlineColor?: string    // 铁路外轮廓色
  outlineWidth?: number
  railPattern?: 'alternating' | 'sleeper' | 'solid' | 'double'
  patternLength?: number
  railGauge?: number
  railAlternatingWidth?: number
  railAlternatingLength?: number
  sleeperColor?: string
  sleeperWidth?: number
  sleeperLength?: number
  blockadePattern?: 'dash' | 'half-sleeper'
  blockadeSide?: 'left' | 'right'
  arrowHead?:   'none' | 'end' | 'both'   // 默认 none
  arrowSize?:   number     // 像素，默认 12
}

export type GeoObjectType = 'road' | 'river' | 'boundary' | 'railway' | 'waterway' | 'lake' | 'ocean' | 'region' | 'country' | 'province' | 'city' | 'county'

export interface IconComponent {
  type:     'icon'
  assetId:  string
  width?:   number   // 像素，默认 32
  height?:  number   // 像素，默认 32
  anchor?:  { x: number; y: number }   // 0~1，默认 { x: 0.5, y: 0.5 }
  color?:   string   // 叠加色（乘法混合）
  opacity?: number   // 0~1，默认 1
  visibilityMode?: 'fixed' | 'scale' | 'fade' | 'hide'
  nearDistance?:   number
  farDistance?:    number
  farScale?:       number
  fadeOut?:        boolean
}

export interface ModelComponent {
  type:           'model'
  assetId:        string
  scale?:         number   // 默认 1
  rotationX?:     number
  rotationY?:     number
  rotationZ?:     number
  offsetX?:       number
  offsetY?:       number
  offsetZ?:       number
  color?:         string   // 叠加色，如 '#ff0000'
  colorBlendMode?: 'highlight' | 'mix' | 'replace'  // 默认 highlight
  colorBlendAmount?: number  // mix 模式下 0~1，默认 0.5
  opacity?:       number   // 整体透明度 0~1，默认 1
  brightness?:    number   // 亮度倍数，默认 1（>1 提亮，<1 变暗，范围 0~3）
}

export interface MediaComponent {
  type:         'media'
  mediaType:    'image' | 'video'
  assetId:      string
  fit?:         ScreenFit
  muted?:       boolean
  volume?:      number
  playbackRate?: number
  trimIn?:      number
  trimOut?:     number
}

export interface LabelComponent {
  type:        'label'
  text:        string
  symbol?:     string   // 符号字符；设置后进入符号模式，text 字段仅作备用
  fontSize?:   number   // 像素；文本模式默认 14，符号模式默认 30
  color?:      string   // 文字颜色，默认白色
  outlineColor?: string
  outlineWidth?: number // 像素；文本模式默认 0，符号模式默认 2
  fontWeight?: number   // 字重；符号模式默认 700
  offset?:     { x: number; y: number }   // 像素偏移
  background?: boolean
  backgroundColor?: string
  visibilityMode?: 'fixed' | 'scale' | 'fade' | 'hide'
  nearDistance?:   number  // 近距离临界（米），默认 50000
  farDistance?:    number  // 远距离临界（米），默认 650000
  farScale?:       number  // 远距缩放比，默认 0.45
  fadeOut?:        boolean
}

export interface EffectComponent {
  type:       'effect'
  effectType: EffectType
  color?:     string
  radius?:    number
  width?:     number
  speed?:     number
  intensity?: number
  ringCount?: number
  sweepAngle?: number
  text?:      string
  fontSize?:  number
}

export type ParticleType = 'smoke' | 'fire' | 'dust' | 'explosion'

export interface ParticleComponent {
  type:         'particle'
  particleType: ParticleType
  color?:       string
  size?:        number
  rate?:        number
  lifetime?:    number
  duration?:    number
  loop?:        boolean
  speed?:       number
  emitHeight?:  number
}

export interface FogComponent {
  type:                'fog'
  enabled?:            boolean
  density?:            number
  visualDensityScalar?: number
  heightFalloff?:      number
  maxHeight?:          number
  minimumBrightness?:  number
}

export interface ScreenLabelComponent {
  type:             'screen-label'
  text:             string
  fontSize?:        number
  color?:           string
  background?:      boolean
  backgroundColor?: string
  fontWeight?:      number
  lineHeight?:      number
  textAlign?:       'left' | 'center' | 'right'
  verticalAlign?:   'top' | 'middle' | 'bottom'
  padding?:         number
}

export interface GeoComponent {
  type:    'geo'
  uid:     string   // 内置地理数据库 uid
  geoType: GeoObjectType
}

export interface CameraComponent {
  type:       'camera'
  label?:     string
  fov?:       number
  targetObjectId?: string
}

export type Component =
  | CircleComponent
  | PolygonComponent
  | RingsComponent
  | LineComponent
  | IconComponent
  | ModelComponent
  | MediaComponent
  | LabelComponent
  | EffectComponent
  | ParticleComponent
  | FogComponent
  | ScreenLabelComponent
  | GeoComponent
  | CameraComponent
  | TacticalComponent

export interface TacticalComponent {
  type:         'tactical'
  style:        'trend'
  color?:       string
  outlineColor?: string
  outlineWidth?: number
  points?: { lon: number; lat: number }[]

  // 趋势箭头尺寸（米，不填则自动按路径长度计算）
  sizeScale?:  number   // 整体缩放，默认 1
  tailWidth?:  number   // 尾部展开宽度
  headWidth?:  number   // 箭头头部半宽（翼展的一半）
  headLength?: number   // 箭头头部长度

  // 流动渐变动画
  flow?:       boolean  // 开启流动效果
  flowSpeed?:  number   // 流速，默认 0.6
}

// ─── 时间轴节点 ───────────────────────────────────────────

export interface MotionPath {
  points:         { lon: number; lat: number; height?: number }[]  // 路径点（height 单位：米）
  interpolation?: PathInterpolation
  tension?:       number        // smooth 张力 0~1，默认 1.0
  iterations?:    number        // chaikin 细分次数 1~5，默认 3
  followHeading?: boolean       // 朝向自动对准路径方向

  motionType?:    'normal' | 'missile'  // 默认 normal
  peakHeight?:    number        // missile 模式抛物线最高点（米），默认 50000

  showTrail?:     'none' | 'full' | 'history' | 'navigation'  // 默认 none
  trailStyle?: {
    color?:       string
    width?:       number
    dashPattern?: number[]
  }
}

export interface TrackNode {
  id:        string
  startTime: number   // 绝对时间，秒
  duration:  number   // 秒
  extendToEnd?: boolean // 自动延长到最后一幕结束时间

  // 块的基础状态（进入块时的初始值，不设置时用 SceneObject 的默认值）
  baseTransform?: Transform
  baseStyle?:     Style
  baseScreenLayout?: ScreenLayout

  // 运动路径（有则用路径插值位置，关键帧里的位置字段被忽略）
  motion?: MotionPath

  // 循环播放，用于闪烁/呼吸/往复动画
  loop?: TrackLoop

  // 块内部的关键帧（时间相对于 startTime）
  keyframes?: Keyframe[]

  // 元数据
  meta?: {
    actSeq?: number                // 关联的幕序号（可选）
    role?:   'actor' | 'scenery'   // 角色类型
    _origin?: 'ai' | 'human'
  }
}

// ─── 场景对象 ─────────────────────────────────────────────

export interface SceneObject {
  id:   string
  name: string

  // 绝对世界坐标（所有对象统一用绝对坐标）
  transform: Transform

  // map 对象走 Cesium，经纬度生效；screen 对象走屏幕叠加层
  space?: ObjectSpace
  // 旧字段：作为无比例布局的兼容回退
  screenLayout?: ScreenLayout
  screenLayouts?: Partial<Record<OutputRatio, ScreenLayout>>

  // 样式（子对象继承父对象）
  style?: Style

  // 组件（决定长什么样）
  components?: Component[]

  // 子对象（递归，结构完全一样）
  // 强约束：父对象不可见时，子对象强制不可见
  children?: SceneObject[]

  // 编辑器显隐状态；父对象隐藏时子对象随父对象一起隐藏
  hidden?: boolean

  // 旧时间轴（块列表），仅用于迁移和相机对象
  /** @deprecated 新对象使用 keyframes */
  track?: TrackNode[]

  // 新关键帧系统（扁平、绝对时间）
  keyframes?: ObjectKF[]

  // 父对象移动时是否同步移动本对象（仅编辑器操作层生效，默认 true）。
  followParent?: boolean

  // 旧父子跟随配置，仅用于兼容旧项目；新 UI 只使用 followParent。
  follow?: {
    position: boolean
    rotation: boolean
  }

  // 路径对齐：移动时朝向自动对准路径方向
  alignToPath?: boolean

  // 元数据
  meta: {
    templateId?:      string
    prefabId?:        string
    prefabName?:      string
    prefabVersion?:   string
    semanticType?:    string
    group?:           string
    pinnedToTimeline?: boolean
    aliases?:         string[]
    purpose?:         string
    geo?: {
      sourceName?: string
      category?: string
      kind?: string
      subtype?: string
      nodeId?: string
      fullRef?: string
      featureCode?: string | number
      originalPointCount?: number
      density?: number
      preset?: string
      lockedType?: string
    }
    _origin?:         'ai' | 'human'
    _lastModifiedBy?: 'ai' | 'human'
    _lastModifiedAt?: string
  }
}

// ─── 幕 ───────────────────────────────────────────────────

export interface Act {
  seq:       number   // 从 1 开始，唯一
  title:     string
  narration: string
  goal?:     string
  duration:  number   // 秒
  startTime: number   // 绝对时间，秒；幕块可拖动调整，重叠时后续幕自动避让
}

// ─── 镜头节点 ─────────────────────────────────────────────

export interface CameraState {
  position: {
    lon:    number
    lat:    number
    height: number
  }
  orientation: {
    heading: number
    pitch:   number
    roll:    number
  }
  fov?: number
  followTargetId?: string | null
  followMode?: 'lock' | 'look-at' | 'orbit' | 'chase'
  followOffset?: {
    lon?: number
    lat?: number
    height?: number
    heading?: number
    pitch?: number
    roll?: number
  }
  targetObjectId?: string
  transition?: CameraTransition
}

export interface CameraTransition {
  type:        'cut' | 'fly'
  flyMode?:    'direct' | 'arc' | 'orbit' | 'zoom-out-in' | 'dive'
  duration?:   number   // 秒，默认 2
  easing?:     'linear' | 'ease-in' | 'ease-out' | 'ease-in-out'
  orbitAngle?: number   // 度，orbit 模式专用
}

export interface CameraNode {
  id:        string
  startTime: number   // 绝对时间，秒
  duration:  number

  position: {
    lon:    number
    lat:    number
    height: number   // 米
  }
  orientation: {
    heading: number   // 度，顺时针，0 = 正北
    pitch:   number   // 度，负值向下，-90 = 垂直俯视
    roll:    number   // 度，默认 0
  }

  // 从上一个镜头飞到这个镜头的过场；第一个节点的 transition 忽略
  transition?: CameraTransition
  _transitionTiming?: 'incoming' | 'outgoing'

  _origin?: 'ai' | 'human'
}

// ─── 预制体 ───────────────────────────────────────────────

export interface PrefabSnapshot {
  name: string
  transform: Transform
  space?: ObjectSpace
  screenLayout?: ScreenLayout
  screenLayouts?: Partial<Record<OutputRatio, ScreenLayout>>
  style?: Style
  components?: Component[]
  children?: PrefabSnapshot[]
  keyframes?: ObjectKF[]
  track?: TrackNode[]
  follow?: { position: boolean; rotation: boolean }
  alignToPath?: boolean
  meta: SceneObject['meta']
}

export interface Prefab {
  id: string
  name: string
  prefabType: 'static' | 'dynamic'
  description?: string
  group?: string
  thumbnail?: string
  requiredAssets: string[]
  snapshot: PrefabSnapshot
  createdAt: string
  updatedAt: string
}

// ─── 项目文件 ─────────────────────────────────────────────

export interface ProjectMeta {
  id:          string
  title:       string
  background?: string
  goal?:       string
  colorScheme: { us: string; enemy: string; neutral: string }
  createdAt:   string
  updatedAt:   string
}

export interface ProjectFile {
  meta:    ProjectMeta
  acts:    Act[]
  objects: SceneObject[]
}

// ─── 新关键帧系统 ──────────────────────────────────────────

export interface PathConfig {
  points:         { lon: number; lat: number; height?: number }[]
  interpolation?: PathInterpolation
  followHeading?: boolean
  showTrail?:     'none' | 'full' | 'history'
  trailStyle?:    { color?: string; width?: number; dashPattern?: number[] }
}

export interface LoopMarker {
  role:    'start' | 'end'
  pairId:  string
  targets: Array<'position' | 'style' | 'components'>
  period?: number            // 每周期秒数，仅在 'start' 帧上设置
  mode?:   'repeat' | 'pingpong'  // 仅在 'start' 帧上设置
}

export interface PositionKF {
  lon:    number
  lat:    number
  height?: number
  /** Editor-only parent-relative offset in meters. Runtime rendering uses lon/lat/height. */
  local?: {
    x: number
    y: number
    z?: number
  }
  easing?: EasingType
  incomingPath?: PathConfig
}

export interface StyleKF {
  opacity?: number
  color?:   string
  easing?:  EasingType
}

export interface ComponentKF {
  index:   number
  props:   Partial<ComponentProps>
  easing?: EasingType
}

export interface ObjectKF {
  id:   string
  time: number               // 绝对时间，秒

  visible?:    boolean       // 阶跃函数，不插值
  position?:   PositionKF
  style?:      StyleKF
  components?: ComponentKF[]
  loop?:       LoopMarker
}
