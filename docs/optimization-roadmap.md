# 优化清单

> 更新日期：2026-06-11
> 目标：降低编辑器卡顿，提升后续功能迭代可维护性

---

## 一、当前判断

项目已经进入“功能可用但复杂度偏高”的阶段。现在最明显的问题是编辑态卡顿，尤其是地图对象、属性面板、时间轴频繁联动时，体感像每一帧都在做大量运算。

优先级应从渲染热路径开始，而不是先做大规模重构。第一阶段目标是让普通编辑操作不触发 Cesium 全量重建，让播放态和编辑态都只做必要更新。

---

## 二、P0：编辑态性能

### P0-1 Cesium 对象变化不要用 JSON.stringify 监听

**现状**

`src/components/MapArea.vue` 里通过 `JSON.stringify(props.objects)` 监听对象深层变化，然后调用 `doRebuild()`。这会导致：

- 每次响应式刷新都可能序列化整个对象树
- 对象越多，序列化成本越高
- 拖动对象、调整属性、编辑关键帧时容易触发全量重建
- Cesium entity 重建会带来额外 GPU/CPU 压力

**目标**

对象属性变化时只更新对应 entity；只有对象增删、组件结构变化、显示策略切换时才重建。

**任务清单**

- [x] 移除 `MapArea.vue` 中 `JSON.stringify(props.objects)` 的深层 watch
- [x] 为 `SceneObject` 建立扁平索引：`objectId -> object`（`flattenById()`）
- [x] 在渲染层维护 entity 注册表：`objectId -> 结构签名`（`objectRenderSigMap`）
- [x] 区分三类更新：
  - 结构更新：对象增删、组件增删、组件 type 改变 → `rebuildScene` 精确删除后重建
  - 属性更新：颜色、宽度、半径、文本等 → `updateScene` 原地更新 state
  - 时间更新：`currentTime` 改变 → 只走 `updateScene`
- [x] 给 `rebuildScene()` 增加粗粒度 diff，做到”对象级增量重建”
- [ ] 更细粒度：高频属性原地更新 Cesium entity property（目前通过 CallbackProperty + stateMap 已部分实现）

**执行记录**

- 2026-06-11：`MapArea.vue` 已改为结构签名监听。对象/组件/track/motion 结构变化触发 `rebuildScene()`；普通深层属性变化触发 `updateScene()`，避免属性编辑时走 `viewer.entities.removeAll()`。
- 2026-06-11：普通属性变化的 `updateScene()` 已改为 `requestAnimationFrame` 合并，同一帧内多次响应式变更只触发一次 Cesium state 更新。
- 2026-06-11：`rebuildScene()` 改为增量重建。新增 `objectRenderSigMap`（objectId → 结构签名）、`flattenById()`、`singleObjectSig()`、`removeObjectEntitiesById()`。`rebuildScene()` 现在只删除/重建结构变化或消失的对象，其余对象的 Cesium entity 保持不动，走 `update` 模式；motion path 仍全量重建以响应 `isPlaying` 切换。`viewer.entities.removeAll()` 已从正常路径移除。

**验收标准**

- 拖动单个对象时，不重建所有对象 ✅
- 修改单个对象颜色/半径/文本时，不重建所有对象 ✅
- `currentTime` 改变时，只走 `updateScene()`，不走 `rebuildScene()` ✅
- 打开 50+ 对象项目，拖动和属性输入没有明显卡顿

---

### P0-2 拆分 renderObjects 热路径

**现状**

`src/cesium/renderObjects.ts` 超过 2700 行，包含材质、几何生成、插值、entity 创建、更新等多种职责。现在很难判断一次变更到底会影响哪些渲染路径。

**目标**

先不改行为，只做有边界的拆分，为后续增量渲染铺路。

**任务清单**

- [ ] 抽出 `src/cesium/render/evaluateTrack.ts`
- [ ] 抽出 `src/cesium/render/materials.ts`
- [ ] 抽出 `src/cesium/render/geometry.ts`
- [ ] 抽出 `src/cesium/render/createEntity.ts`
- [ ] 保留 `renderObjects.ts` 作为兼容入口

**验收标准**

- `npm run build` 通过
- 导入路径稳定，外部调用方不需要大改
- 拆分后每个文件职责清晰，方便做对象级 diff

---

### P0-3 降低编辑态每帧 UI 响应式压力

**现状**

`currentTime`、对象树、选中状态、屏幕媒体层、时间轴都会联动。播放时这是必要的，但编辑态没有播放时不应该持续产生重计算。

**任务清单**

- [ ] 明确区分 `isPlaying` 和编辑态 seek
- [x] 编辑态拖动时间轴时节流 `currentTime` 更新，例如按 rAF 合并
- [ ] `ScreenStage.vue` 的 media/text entries 基于对象树版本缓存
- [ ] 视频同步只在播放、seek、进入/退出 clip 时执行
- [ ] Timeline 中对象行、关键帧点按选中对象缓存，避免全项目递归

**执行记录**

- 2026-06-11：`MapArea.vue` 对象属性变化已按 rAF 合并 `updateScene()`；时间轴 seek 仍待单独处理。
- 2026-06-11：`EditorPage.vue` 已对时间轴 seek 做 rAF 合并，播放头拖动时同一帧只更新一次 `currentTime`。
- 2026-06-11：`ScreenStage.vue` 视频同步拆分为两个 watch：`[mediaEntries key, isPlaying]` 控制播放逻辑 + 2s 漂移修正定时器；`currentTime` 只在非播放态（编辑拖动）时触发同步。播放中不再每帧调用 syncVideos。

**验收标准**

- 未播放时不出现持续的高频更新
- 拖动时间轴时地图和屏幕层稳定响应
- 浏览器 Performance 面板里无明显长任务尖峰

---

## 三、P1：状态与数据结构

### P1-1 优化 undo/redo

**现状**

`src/stores/editor.ts` 里每次 `markDirty()` 都保存完整项目 JSON 快照，最多 80 份。项目变大后，序列化和内存都会变重。

**任务清单**

- [x] 短期：拖动类操作只在 mouseup/pointerup 时提交历史
- [ ] 中期：按模块保存快照，如 `acts`、`objects`、`camera`
- [ ] 长期：改成操作 patch，例如 `update-object`、`move-track`、`update-keyframe`

**执行记录**

- 2026-06-11：时间轴相机块/对象轨道块拖动时，mousemove 阶段只做预览更新并标脏，不再写入 undo 历史；mouseup 时统一提交一次历史快照。
- 2026-06-11：屏幕媒体/文字的拖拽、缩放、旋转也改为拖动中预览更新，pointerup 时统一提交一次历史快照。

**验收标准**

- 拖动对象过程中不会连续压入几十个历史快照
- 连续撤销/重做结果稳定
- 大项目编辑时内存增长可控

---

### P1-2 抽出项目对象图工具

**现状**

对象查找、父子关系、世界坐标、follow 偏移等逻辑散在 `editor.ts` 和渲染层中。

**任务清单**

- [x] 新建 `src/utils/projectGraph.ts`
- [x] 抽出 `findObjectById`
- [x] 抽出 `findParentAndIndex`
- [x] 抽出 `flattenObjects` / `flattenObjectsById`
- [x] 抽出 `containsObjectId`
- [ ] 抽出世界坐标计算相关函数（在 editor.ts 内，待后续处理）

**验收标准**

- Store 只负责状态和动作，不承担大量递归算法 ✅
- 渲染层和编辑层共用同一套对象图工具 ✅
- 后续可以为这些纯函数补单元测试

---

### P1-3 增加项目数据校验

**任务清单**

- [ ] 保存前校验 `project.meta`、`acts`、`objects`
- [ ] 校验 track 时间：`duration > 0`，keyframe 在 track 范围内
- [ ] 校验对象 id 唯一
- [ ] 校验父子关系无循环
- [ ] 校验组件必要字段，例如 media 必须有 `assetId`

**验收标准**

- 坏数据不会静默保存
- 错误能定位到对象 id / track id / keyframe index

---

## 四、P2：工程治理

### P2-1 拆分 EditorPage

**现状**

`src/pages/EditorPage.vue` 超过 2600 行，创建工具、录屏、布局尺寸、对象操作、面板事件都在同一个文件中。

**任务清单**

- [x] 抽出 `useEditorLayout`（45 行，面板尺寸 + 拖拽）
- [x] 抽出 `useCreateTools`（467 行，工具状态 + 地图风格 + 资产/预制体 + 对象放置）
- [x] 抽出 `useRecordingMode`（82 行，录屏逻辑）
- [x] 抽出 `useSelectionBindings`（110 行，选中 computed + hierarchy 事件）
- [x] 抽出 `useObjectMutations`（467 行，CRUD handler + 几何编辑 + geo 导入）

**验收标准**

- 页面文件只保留布局和事件接线 ✅（script 从 ~1550 行降到 ~180 行）
- 每个 composable 可以独立阅读和修改 ✅

---

### P2-2 服务端 JSON 写入改成原子写

**现状**

`server/routes/projects.ts`、`assets.ts`、`prefabs.ts` 直接写 JSON 文件。单人本地使用问题不大，但写入中断或并发保存时有损坏风险。

**任务清单**

- [x] 新建 `server/utils/jsonStore.ts`，实现 `atomicWriteJson()`
- [x] 写入流程改成 `*.tmp` 后 `rename`
- [x] `projects.ts`、`assets.ts`、`prefabs.ts` 的 JSON index 写入全部改用 `atomicWriteJson`
- [ ] 关键写入增加错误日志

**验收标准**

- 保存中断时不会留下半截 JSON
- 多处 JSON 读写风格统一

---

### P2-3 增加检查脚本

**任务清单**

- [x] 增加 `typecheck`（`vue-tsc -b`）
- [x] 增加 `typecheck:server`（`tsc --project tsconfig.server.json --noEmit`）
- [x] 增加 `check`（串行执行两者）
- [ ] 后续引入 Vitest，先覆盖纯函数

**建议脚本**

```json
{
  "typecheck:client": "vue-tsc -b",
  "typecheck:server": "tsc --project tsconfig.server.json --noEmit",
  "check": "npm run typecheck:client && npm run typecheck:server"
}
```

---

## 五、建议执行顺序

1. P0-1：先去掉 `JSON.stringify` 深层监听，建立对象级增量重建
2. P0-3：处理编辑态高频更新，确认未播放时没有持续重算
3. P0-2：拆 `renderObjects.ts`，为更细粒度 entity 更新做准备
4. P1-1：拖动类操作合并历史提交
5. P1-2：抽项目对象图工具
6. P2-1：拆 `EditorPage.vue`
7. P2-2 / P2-3：补工程治理

---

## 六、第一轮性能排查记录点

实施 P0-1 前后建议记录这些指标，避免只凭体感判断：

- 项目对象数量
- 当前 Cesium entity 数量
- 拖动对象时 `rebuildScene()` 调用次数
- 拖动对象时 `updateScene()` 调用次数
- 修改属性时 `rebuildScene()` 调用次数
- 播放 10 秒内平均 FPS
- Chrome Performance 中长任务数量

可以先临时加开发日志或计数器，确认卡顿来自全量重建后再删除。
