# 特效添加清单

每个条目标注：实现方式 / 挂载方式 / 难度

- **挂载方式**：`effect`（EffectComponent 新增 effectType）、`material`（改现有组件材质属性）、`particle`（新 Component 类型）、`global`（场景级别，按幕开关）
- **难度**：低 = 纯 GLSL/参数，中 = 需改类型定义+渲染函数，高 = 需新的生命周期管理

---

## P1 — 最优先（架构零改动，直接加 effectType）

- [x] **stripe** — 条纹扫描圆 `effect`
  - 顺时针斜纹 + 旋转动画，适合防线区域（塔山防线、十纵阻击防线）围绕战场的威胁感
  - 实现：自定义 GLSL，与 pulse/radar/grid 完全同模式，挂 ellipse
  - 难度：低

- [x] **ripple** — 单次扩散波 `effect`
  - 从中心向外扩散一次后消失（pulse 是循环的，ripple 是触发式的）
  - 适合城市陷落、战役关键时刻的一次性视觉冲击
  - 实现：GLSL，time 驱动 0→1 单程，alpha 到边缘归零
  - 难度：低

- [x] **arc-dome** — 穹顶防御罩 `effect`
  - 半透明网格半球覆盖在城市上，表示"被包围/防御中"
  - 比 radar 更有立体感（用 ellipse 做底面 + shader 模拟球面弧线）
  - 难度：低

- [x] **scan-line** — 水平扫描线 `effect`
  - 横向亮线从下到上循环扫过圆形区域，卫星/情报监控氛围
  - 适合作为"情报节点"的特效（哈尔滨、沈阳等后方司令部）
  - 难度：低

---

## P2 — 高收益（需改现有组件材质，5-20 行）

- [x] **flow-line** — 流动线 `material`（LineComponent 新增 `flow?: boolean`）
  - 沿线方向 UV 持续流动，视觉上箭头/粒子沿路径滑动
  - 适合军队推进箭头、铁路运兵方向
  - 实现：自定义 GLSL PolylineMaterialProperty
  - 难度：低-中

- [x] **outline-pulse** — 外边框闪烁 `material`（polygon/ellipse 的 outlineColor CallbackProperty）
  - 对象外边框在选中或高亮时以正弦波变化 alpha，不改变内部填充
  - 比改整体颜色更精细
  - 难度：低

- [x] **stripe-polygon** — 条纹填充 `material`（PolygonComponent 新增 `fill?: 'stripe' | 'solid'`）
  - 军事地图经典斜纹填充，替换现有纯色 polygon
  - 使用 Cesium 内置 `Material.fromType('Stripe')`，无需自定义 GLSL
  - 难度：低

- [x] **water** — 动态水面 `material`（新 effectType 或 CircleComponent 扩展）
  - 辽东湾区域大范围 polygon 覆盖动态水波
  - 使用 Cesium 内置 `Material.fromType('Water')`
  - 难度：低

- [x] **fade-ring** — 渐变边缘圆 `effect`
  - 从中心透明→边缘实色（与现有 pulse 相反），适合包围圈"封锁感"
  - 替换或补充现有 blockade 纯色，边缘渐变消隐
  - 难度：低

---

## P3 — 粒子系统（需新增 ParticleComponent 类型）

- [x] **particle-smoke** — 烟雾粒子 `particle`
  - 城市被围/攻克时灰黑色烟雾向上扩散
  - 实现：`Cesium.ParticleSystem` + `ConeEmitter`，灰色粒子，lifetime 3-5s
  - 难度：中

- [x] **particle-fire** — 燃烧火焰 `particle`
  - 橙红色火焰粒子，适合锦州攻克等高潮段落
  - 实现：`ConeEmitter`，小半径，高频率，橙黄到红渐变
  - 难度：中

- [x] **particle-dust** — 行军扬尘 `particle`
  - 沿部队移动方向尾部跟随低矮扬尘
  - 实现：`CircleEmitter`，位置跟随 track 插值位置
  - 难度：高（需与 track 动画位置同步）

- [ ] **particle-shell** — 炮击弹道 `particle`
  - 从源点到目标点抛物线粒子流
  - 实现：初速度矢量 + 重力模拟，`BoxEmitter`
  - 难度：高

---

## P4 — 全局后处理（场景级，按幕开关）

- [ ] **bloom** — 发光 Bloom `global`
  - 给关键战役节点加光晕（包围圈展开那一幕）
  - 实现：`PostProcessStageLibrary.createBloomStage()`，接场景事件开关
  - 难度：中（全局强度需调校避免过曝）

- [ ] **silhouette** — 选中轮廓线 `global`
  - 选中对象时显示彩色轮廓，比现在改颜色更直观
  - 实现：`PostProcessStageLibrary.createSilhouetteStage()`，对选中 entity 生效
  - 难度：中

- [ ] **elevation-contour** — 地形等高线 `global`
  - 讲述塔山/黑山地形战时开启，直观呈现制高点意义
  - 实现：`Material.fromType('ElevationContour')` 挂 globe.material
  - 难度：中（需按幕切换 globe 材质，切换时有短暂重绘）

- [ ] **depth-of-field** — 景深虚化 `global`
  - 镜头推进特写时，背景模糊，视线聚焦到前景目标
  - 实现：`PostProcessStageLibrary.createDepthOfFieldStage()`
  - 难度：中（focalDistance 需跟随相机距离动态调整）

- [ ] **night-vision** — 夜视绿 `global`
  - 夜战氛围段落（可配合时间轴某幕触发）
  - 实现：`PostProcessStageLibrary.createNightVisionStage()`，一行开关
  - 难度：低

- [ ] **black-and-white** — 黑白滤镜 `global`
  - 历史感或"回顾"段落的氛围处理
  - 实现：`PostProcessStageLibrary.createBlackAndWhiteStage()`
  - 难度：低

---

## 实现顺序建议

```
P1 全部 (stripe, ripple, arc-dome, scan-line)
  → flow-line + stripe-polygon
    → particle-smoke + particle-fire
      → bloom + silhouette
        → elevation-contour + depth-of-field
          → particle-dust + particle-shell
```

P1 四个特效共用现有 EffectComponent 路径，合并一次 PR 即可。
