<template>
  <div class="editor-page" :class="{ 'recording-mode': recordingMode, 'recording-ui-hidden': recordingUiHidden }">

    <!-- 顶部工具栏 -->
    <div class="editor-toolbar">
      <button class="toolbar-btn" @click="router.push('/')">← 主页</button>
      <div class="toolbar-title">{{ store.project?.meta.title || '未加载项目' }}</div>
      <div class="toolbar-spacer"></div>
      <span v-if="store.isDirty" class="dirty-hint">● 未保存</span>
      <button class="toolbar-btn" @click="assetBrowserOpen = true">📦 资产库</button>
      <button class="toolbar-btn" @click="enterRecordingMode">录屏模式</button>
      <button class="toolbar-btn primary" :disabled="store.isSaving" @click="handleSave">
        {{ store.isSaving ? '保存中…' : '保存' }}
      </button>
    </div>

    <!-- 地图工具条 -->
    <div class="map-toolbar">
      <!-- 新建下拉菜单 -->
      <div class="map-dropdown">
        <button ref="createBtnRef" class="map-btn map-btn-create" @click="createMenuOpen ? closeCreateMenu() : openCreateMenu()">
          ＋ 新建 ▾
        </button>
        <Teleport to="body">
          <div v-if="createMenuOpen" class="dropdown-mask" @click="closeCreateMenu()"></div>
          <div v-if="createMenuOpen" class="dropdown-panel" :style="{ top: dropdownPos.top + 'px', left: dropdownPos.left + 'px' }">
            <div class="dropdown-item" @click="onCreateObject(); closeCreateMenu()">📦 空对象</div>
            <div class="dropdown-sep"></div>
            <div class="dropdown-category">基础图形</div>
            <div class="dropdown-item" @click="startCreateTool('circle'); closeCreateMenu()">● 圆形</div>
            <div class="dropdown-item" @click="startCreateTool('polygon'); closeCreateMenu()">⬡ 多边形</div>
            <div class="dropdown-item" @click="startCreateTool('rings'); closeCreateMenu()">◎ 同心圆</div>
            <div class="dropdown-item" @click="startCreateTool('trapezoid'); closeCreateMenu()">⏢ 梯形</div>
            <div class="dropdown-item" @click="startCreateTool('triangle'); closeCreateMenu()">△ 三角形</div>
            <div class="dropdown-item" @click="startCreateTool('rectangle'); closeCreateMenu()">▭ 矩形</div>
            <div class="dropdown-item" @click="startCreateTool('line'); closeCreateMenu()">─ 线条</div>
            <div class="dropdown-sep"></div>
            <div class="dropdown-category">标注 & 图像</div>
            <div class="dropdown-item" @click="startCreateTool('label'); closeCreateMenu()">🏷 文字标注</div>
            <div class="dropdown-item" @click="createScreenLabelObject(); closeCreateMenu()">▣ 屏幕文本</div>
            <div class="dropdown-item" @click="startCreateTool('icon'); closeCreateMenu()">🖼 图标</div>
            <div class="dropdown-item" @click="startCreateTool('model'); closeCreateMenu()">🧊 3D 模型</div>
            <div class="dropdown-item" @click="startCreateTool('image'); closeCreateMenu()">🖼 屏幕图片</div>
            <div class="dropdown-item" @click="startCreateTool('video'); closeCreateMenu()">▶ 屏幕视频</div>
            <div class="dropdown-sep"></div>
            <div class="dropdown-category">战术要素</div>
            <div class="dropdown-item" @click="startCreateTool('railway'); closeCreateMenu()">═ 铁路线</div>
            <div class="dropdown-item" @click="startCreateTool('blockade'); closeCreateMenu()">⊣ 封锁线</div>
            <div class="dropdown-item" @click="startCreateTool('tactical-trend'); closeCreateMenu()">➤ 趋势箭头</div>
            <div class="dropdown-sep"></div>
            <div class="dropdown-item" @click="openPrefabPicker">🧩 从预制体导入</div>
          </div>
        </Teleport>
      </div>

      <div class="map-toolbar-sep"></div>
      <button class="map-btn map-btn-geo" title="打开地理数据选择器" @click="openGeoPickerFromToolbar">
        🌐 地理数据
      </button>
      <div class="map-dropdown">
        <button ref="mapStyleBtnRef" class="map-btn map-btn-style" :class="{ active: mapStyleOpen || isMapStyleModified }" title="地图风格" @click="toggleMapStylePanel">
          🎨 风格
        </button>
        <Teleport to="body">
          <div v-if="mapStyleOpen" class="dropdown-mask" @click="mapStyleOpen = false"></div>
          <div v-if="mapStyleOpen" class="style-panel" :style="{ top: mapStylePanelPos.top + 'px', left: mapStylePanelPos.left + 'px' }">
            <div class="dropdown-category">地图风格</div>
            <div class="style-presets">
              <button
                v-for="preset in MAP_STYLE_PRESETS"
                :key="preset.id"
                class="style-preset"
                :class="{ active: activePresetId === preset.id }"
                @click="applyPreset(preset.id)"
              >
                {{ preset.label }}
              </button>
            </div>
            <div class="dropdown-sep"></div>
            <div class="style-sliders">
              <label>亮度 <input type="range" min="0" max="2" step="0.01" :value="mapStyle.brightness" @input="updateMapStyle('brightness', Number(($event.target as HTMLInputElement).value))" /></label>
              <label>饱和 <input type="range" min="0" max="2" step="0.01" :value="mapStyle.saturation" @input="updateMapStyle('saturation', Number(($event.target as HTMLInputElement).value))" /></label>
              <label>对比 <input type="range" min="0" max="2" step="0.01" :value="mapStyle.contrast" @input="updateMapStyle('contrast', Number(($event.target as HTMLInputElement).value))" /></label>
              <label>色相 <input type="range" min="0" max="1" step="0.01" :value="mapStyle.hue" @input="updateMapStyle('hue', Number(($event.target as HTMLInputElement).value))" /></label>
              <label>伽马 <input type="range" min="0.5" max="1.5" step="0.01" :value="mapStyle.gamma" @input="updateMapStyle('gamma', Number(($event.target as HTMLInputElement).value))" /></label>
            </div>
          </div>
        </Teleport>
      </div>
      <div class="map-toolbar-sep"></div>

      <!-- 右侧视图控制 -->
      <div class="toolbar-spacer"></div>
      <button class="map-btn map-btn-view" :class="{ active: sceneMode === '2D' }" :title="sceneMode === '3D' ? '切换到平面投影' : '切换到球体视图'" @click="toggleSceneMode">
        {{ sceneMode === '3D' ? '🌐 3D' : '🗺 2D' }}
      </button>
      <button class="map-btn map-btn-terrain" :class="{ active: terrainEnabled }" title="3D 地形" @click="toggleTerrain">
        ⛰ {{ terrainEnabled ? '地形 ON' : '地形' }}
      </button>
      <button class="map-btn map-btn-reset" title="重置视角（上海）" @click="resetView">⌂ 重置</button>
      <button class="map-btn" :class="{ active: !showAllObjects }" :title="showAllObjects ? '全部显示' : '按时间轴过滤'" @click="showAllObjects = !showAllObjects">
        {{ showAllObjects ? '👁 全显' : '⏱ 时间轴' }}
      </button>
      <div class="map-dropdown">
        <button ref="ratioBtnRef" class="map-btn map-btn-create" @click="ratioMenuOpen = !ratioMenuOpen">
          {{ outputRatioLabel }} ▾
        </button>
        <Teleport to="body">
          <div v-if="ratioMenuOpen" class="dropdown-mask" @click="ratioMenuOpen = false"></div>
          <div v-if="ratioMenuOpen" class="dropdown-panel" :style="{ top: dropdownPos.top + 'px', left: dropdownPos.left + 'px' }">
            <div
              class="dropdown-item"
              :class="{ active: selectedOutputRatio === null }"
              @click="selectedOutputRatio = null; ratioMenuOpen = false"
            >
              自由画布
            </div>
            <div class="dropdown-sep"></div>
            <div
              v-for="r in ratioOptions"
              :key="r"
              class="dropdown-item"
              :class="{ active: selectedOutputRatio === r }"
              @click="selectedOutputRatio = r; ratioMenuOpen = false"
            >
              {{ r }}
            </div>
          </div>
        </Teleport>
      </div>
    </div>

    <!-- 中间区域 -->
    <div class="editor-main">

      <!-- Hierarchy 面板 -->
      <div class="hierarchy-wrap" :style="{ width: hierarchyWidth + 'px' }">
        <HierarchyPanel
          :objects="store.project?.objects"
          :selected-id="store.selectedId"
          :hidden-ids="hiddenObjectIds"
          :pinned-ids="pinnedObjectIds"
          @select="onHierarchySelect"
          @focus="onHierarchyFocus"
          @create-object="onCreateObject"
          @delete="onDeleteObject"
          @rename="onRenameObject"
          @reparent="onReparentObject"
          @toggle-hidden="toggleHidden"
          @toggle-pinned="togglePinnedTimeline"
          @create-prefab="onHierarchyCreatePrefab"
          @update-prefab="onHierarchyUpdatePrefab"
          @detach-prefab="onHierarchyDetachPrefab"
        />
      </div>

      <!-- Hierarchy 拖拽条 -->
      <div class="resize-handle resize-handle-v" @mousedown="startResizeHierarchy"></div>

    <!-- 地图区域 -->
      <div class="map-wrap">
        <div
          class="output-stage-wrap"
          :class="{ 'ratio-mode': outputRatioActive }"
          :style="outputStageStyle"
        >
          <MapArea
            ref="mapAreaRef"
            class="map-area"
            :objects="displayMapObjects"
            :current-time="store.currentTime"
            :camera-track="cameraTrack"
            :active-camera="activeCamera"
            :is-playing="store.isPlaying"
            :show-all-objects="effectiveShowAllObjects"
            :active-tool="activeTool"
            :edit-points="editGeometry"
            :kf-path-end-point="kfPathEndPoint"
            @pick-object="onPickObject"
            @place-single="onPlaceSinglePoint"
            @place-multi="onPlaceMultiPoint"
            @cancel-tool="activeTool = 'select'"
            @exit-edit="exitEditGeometry"
            @edit-point-move="onEditPointMove"
            @edit-point-commit="onEditPointCommit"
          />
          <ScreenStage
            v-if="selectedOutputRatio"
            class="screen-overlay"
            :objects="displayObjects"
            :current-time="store.currentTime"
            :camera-track="cameraTrack"
            :active-camera="activeCamera"
            :is-playing="store.isPlaying"
            :ratio="selectedOutputRatio"
            mode="edit"
            :selected-id="store.selectedId"
            :show-map="false"
            @select-object="store.select('object', $event)"
            @update-layout="handleUpdateScreenLayout"
            @commit-history="store.markDirty()"
          />
          <div v-if="!selectedOutputRatio && !recordingMode" class="free-stage-hint">
            自由地图编辑
          </div>
        </div>
        <div v-if="recordingMode && !recordingUiHidden" class="recording-panel">
          <div class="recording-title">录屏模式</div>
          <div class="recording-row">
            <label>比例</label>
            <select v-model="selectedOutputRatio" class="recording-input">
              <option v-for="r in ratioOptions" :key="r" :value="r">{{ r }}</option>
            </select>
          </div>
          <div class="recording-row">
            <label>倒计时</label>
            <input v-model.number="recordingDelaySeconds" class="recording-input" type="number" min="0" max="30" step="1" />
            <span>秒</span>
          </div>
          <div class="recording-hint">
            {{ recordingStatusText }}
          </div>
          <div class="recording-actions">
            <button class="toolbar-btn" :disabled="recordingPreparing" @click="exitRecordingMode">退出</button>
            <button class="toolbar-btn" @click="store.seek(0)">回到开头</button>
            <button class="toolbar-btn" @click="openRecordControl">录制控制页</button>
            <button class="toolbar-btn primary" :disabled="recordingPreparing" @click="startRecordingPlayback">
              {{ recordingPreparing ? `准备中 ${recordingCountdown}s` : '开始播放' }}
            </button>
          </div>
        </div>
      </div>

      <!-- 属性面板拖拽条 -->
      <div class="resize-handle resize-handle-v" @mousedown="startResizeProps"></div>

      <!-- 属性面板 -->
      <div class="props-panel" :style="{ width: propsWidth + 'px' }">
        <div class="panel-tabs">
          <button class="panel-tab" :class="{ active: activePanelTab === 'props' }" @click="activePanelTab = 'props'">属性</button>
          <button class="panel-tab" :class="{ active: activePanelTab === 'agent' }" @click="activePanelTab = 'agent'">Agent</button>
        </div>
        <div class="panel-content">
          <template v-if="activePanelTab === 'props'">
            <div v-if="!store.project" class="panel-empty">加载中...</div>
            <div v-else-if="!store.selectedId" class="panel-empty">点击对象或时间轴节点查看属性</div>
            <ActPanel    v-else-if="store.selectedType === 'act'"    :act="selectedAct"       @update="handleUpdateAct" @delete="handleDeleteAct" />
            <ObjectPanel v-else-if="store.selectedType === 'object'" :object="selectedObject" :has-parent="selectedObjectHasParent" :output-ratio="selectedOutputRatio ?? undefined"
              @update="handleUpdateObject" @delete="handleDeleteObject"
              @toggle-pinned="togglePinnedTimeline"
              @update-group="handleUpdateGroup"
              @edit-geom="(ci) => selectedObject && enterEditGeometry(selectedObject.id, ci)"
            />
            <TrackPanel  v-else-if="store.selectedType === 'track' && selectedTrackInfo"
              :track="selectedTrackInfo.track"
              :object-name="selectedTrackInfo.obj.name"
              :follow-position="selectedObjectHasParent && selectedTrackInfo.obj.follow?.position !== false"
              :disable-motion-path="selectedTrackInfo.obj.components?.some(c => c.type === 'tactical')"
              :total-duration="store.totalDuration"
              @update="handleUpdateTrack"
              @delete="handleDeleteTrack"
            />
            <ObjectKeyframePanel v-else-if="store.selectedType === 'keyframe' && selectedObjectKeyframeInfo"
              :keyframe="selectedObjectKeyframeInfo.kf"
              :object="selectedObjectKeyframeInfo.obj"
              :follows-parent="selectedObjectHasParent && selectedObjectKeyframeInfo.obj.followParent !== false"
              :has-next-pos-kf="!!kfNextPosKf"
              :outgoing-path-config="kfOutgoingPathConfig"
              @update="handleUpdateObjectKeyframe"
              @delete="handleDeleteObjectKeyframe"
              @draw-path="startDrawKfPath"
              @update-outgoing-path="handleUpdateOutgoingPath"
            />
            <KeyframePanel v-else-if="store.selectedType === 'keyframe' && selectedKeyframeInfo"
              :keyframe="selectedKeyframeInfo.kf"
              :object="selectedKeyframeInfo.obj"
              :has-parent="selectedObjectHasParent"
              :has-motion="!!selectedKeyframeInfo.track.motion?.points?.length"
              :max-transition-duration="maxTransitionDuration"
              @update="handleUpdateKeyframe"
              @pick-offset="handlePickKeyframeOffset"
              @delete="handleDeleteKeyframe"
              @capture-camera="handleCaptureKeyframeCamera"
            />
          </template>
          <div v-else class="panel-empty">Agent 功能待实现</div>
        </div>
      </div>

    </div>

    <!-- 时间轴拖拽条 -->
    <div class="resize-handle resize-handle-h" @mousedown="startResizeTimeline"></div>

    <!-- 时间轴 -->
    <div class="editor-timeline" :style="{ height: timelineHeight + 'px' }">
      <TimelineEditor
        v-if="store.project"
        :current-time="store.currentTime"
        :total-duration="store.totalDuration"
        :is-playing="store.isPlaying"
        :camera-track="cameraTrack"
        :acts="store.project.acts"
        :selected-type="store.selectedType"
        :selected-id="store.selectedId"
        :selected-object="timelineSelectedObject"
        :timeline-root-object="timelineRootObject"
        :pinned-objects="pinnedTimelineObjects"
        @seek="handleTimelineSeek"
        @play="store.play()"
        @pause="store.pause()"
        @add-act="store.addAct($event)"
        @select-act="store.select('act', $event)"
        @resize-act="store.updateActDuration($event.seq, $event.duration)"
        @move-act="store.moveAct($event.seq, $event.targetTime)"
        @select-camera="handleSelectCameraSegment"
        @resize-camera="handleResizeCamera"
        @move-camera="handleMoveCamera"
        @select-track="handleSelectTrack"
        @select-keyframe="handleSelectKeyframe"
        @add-keyframe-at="handleAddKeyframeAt"
        @select-keyframe-id="handleSelectKeyframeId"
        @move-keyframe="handleMoveKeyframe"
        @add-object-keyframe="handleAddObjectKeyframe"
        @fly-to="handleFlyToCamera"
        @resize-track="handleResizeTrack"
        @move-track="handleMoveTrack"
        @add-track="handleAddTrack"
        @commit-history="store.markDirty()"
      />
    </div>

  </div>

  <!-- 资产库浏览器 -->
  <AssetBrowser
    :visible="assetBrowserOpen"
    mode="manage"
    @close="assetBrowserOpen = false"
    @asset-calibration-changed="mapAreaRef?.refreshAssetCalibrations()"
  />

  <!-- icon/model 放置时的资产选择器 -->
  <AssetBrowser
    v-if="pendingPlaceTool"
    :visible="!!pendingPlaceTool"
    mode="pick"
    :pick-type="pendingPlaceTool"
    @close="cancelPendingAssetPlace"
    @select="onAssetSelectedForPlace"
  />

  <!-- 预制体选择器 -->
  <AssetBrowser
    v-if="prefabPickerOpen"
    :visible="prefabPickerOpen"
    mode="pick"
    pick-type="prefab"
    @close="prefabPickerOpen = false"
    @select="onPrefabSelected"
  />

  <!-- 创建预制体对话框 -->
  <CreatePrefabDialog
    :visible="createPrefabDialogOpen"
    :object-name="createPrefabTarget?.name"
    @close="createPrefabDialogOpen = false"
    @confirm="onCreatePrefabConfirm"
  />

  <div v-if="childTypePickerOpen" class="dropdown-mask" @click="closeChildTypePicker"></div>
  <div v-if="childTypePickerOpen" class="child-type-panel">
    <div class="child-type-title">添加附属对象</div>
    <div class="child-type-grid">
      <button class="child-type-item" @click="createChildObject('empty')">📦 空对象</button>
      <button class="child-type-item" @click="createChildObject('label')">🏷 文字标注</button>
      <button class="child-type-item" @click="createChildObject('circle')">● 圆形</button>
      <button class="child-type-item" @click="createChildObject('polygon')">⬡ 多边形</button>
      <button class="child-type-item" @click="createChildObject('line')">─ 线条</button>
      <button class="child-type-item" @click="createChildObject('blockade')">⊣ 封锁线</button>
      <button class="child-type-item" @click="createChildObject('tactical-trend')">➤ 趋势箭头</button>
      <button class="child-type-item" @click="createChildObject('model')">🧊 3D 模型</button>
      <button class="child-type-item" @click="createChildObject('icon')">🖼 图标</button>
    </div>
  </div>

</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import * as Cesium from 'cesium'
import { useEditorStore } from '../stores/editor'
import MapArea from '../components/MapArea.vue'
import ScreenStage from '../components/ScreenStage.vue'
import TimelineEditor from '../components/TimelineEditor.vue'
import HierarchyPanel from '../components/HierarchyPanel.vue'
import ActPanel from '../components/panels/ActPanel.vue'
import ObjectPanel from '../components/panels/ObjectPanel.vue'
import TrackPanel from '../components/panels/TrackPanel.vue'
import KeyframePanel from '../components/panels/KeyframePanel.vue'
import ObjectKeyframePanel from '../components/panels/ObjectKeyframePanel.vue'
import AssetBrowser from '../components/AssetBrowser.vue'
import CreatePrefabDialog from '../components/CreatePrefabDialog.vue'
import type { CameraNode, Act, SceneObject, TrackNode, Keyframe, ObjectKF, OutputRatio, ScreenLayout, CameraState, MapTool } from '../types/project'
import { useGeoPicker } from '../composables/useGeoPicker'
import { useEditorLayout } from '../composables/useEditorLayout'
import { useCreateTools, MAP_STYLE_PRESETS } from '../composables/useCreateTools'
import { useDisplayObjects } from '../composables/useDisplayObjects'
import { useGeoObjects } from '../composables/useGeoObjects'
import { useRecordingMode } from '../composables/useRecordingMode'
import { useSelectionBindings } from '../composables/useSelectionBindings'
import { findObjectById, findParentAndIndex } from '../utils/projectGraph'
import { cameraStateAtTrackTime, ensureCameraObject, isCameraObject, normalizeCameraState } from '../utils/cameraObject'

const route = useRoute()
const router = useRouter()
const store = useEditorStore()
const mapAreaRef = ref<InstanceType<typeof MapArea> | null>(null)
let timelineSeekRaf = 0
let pendingTimelineSeek: number | null = null

function handleTimelineSeek(time: number) {
  pendingTimelineSeek = time
  if (timelineSeekRaf) return
  timelineSeekRaf = requestAnimationFrame(() => {
    timelineSeekRaf = 0
    if (pendingTimelineSeek === null) return
    store.seek(pendingTimelineSeek)
    pendingTimelineSeek = null
  })
}

const {
  hierarchyWidth,
  propsWidth,
  timelineHeight,
  startResizeHierarchy,
  startResizeProps,
  startResizeTimeline,
} = useEditorLayout()

// ─── 面板 Tab ─────────────────────────────────────────────
type PanelTab = 'props' | 'agent'
const activePanelTab = ref<PanelTab>('props')

// ─── 地图工具 ─────────────────────────────────────────────
const activeTool      = ref<MapTool>('select')
const selectedOutputRatio = ref<OutputRatio | null>(null)
const selection = useSelectionBindings(mapAreaRef, activePanelTab)
const {
  selectedAct,
  selectedObject,
  selectedObjectHasParent,
  cameraObject,
  cameraTrack,
  activeCamera,
  timelineSelectedObject,
  timelineRootObject,
  selectedTrackInfo,
  selectedKeyframeInfo,
  selectedObjectKeyframeInfo,
  kfNextPosKf,
  kfPathEndPoint,
  kfOutgoingPathConfig,
  maxTransitionDuration,
} = selection

function handleKfPathComplete(points: { lon: number; lat: number }[]) {
  const next = kfNextPosKf.value
  const info = selectedObjectKeyframeInfo.value
  if (!next?.position || !info) return
  const existing = next.position.incomingPath ?? { points: [] }
  store.updateObjectKeyframe(info.obj.id, next.id, {
    position: { ...next.position, incomingPath: { ...existing, points } }
  })
}

const { importedItems: geoImportedItems, openPicker: openGeoPicker } = useGeoPicker()
const {
  createMenuOpen,
  ratioMenuOpen,
  mapStyleOpen,
  createBtnRef,
  ratioBtnRef,
  mapStyleBtnRef,
  dropdownPos,
  mapStylePanelPos,
  mapStyle,
  isMapStyleModified,
  activePresetId,
  showAllObjects,
  sceneMode,
  terrainEnabled,
  ratioOptions,
  outputRatioLabel,
  outputStageStyle,
  assetBrowserOpen,
  pendingPlaceTool,
  childTypePickerOpen,
  createPrefabTarget,
  createPrefabDialogOpen,
  prefabPickerOpen,
  openCreateMenu,
  closeCreateMenu,
  toggleMapStylePanel,
  updateMapStyle,
  applyPreset,
  startCreateTool,
  cancelPendingAssetPlace,
  onAssetSelectedForPlace,
  toggleSceneMode,
  toggleTerrain,
  resetView,
  openGeoPickerFromToolbar,
  onCreateObject,
  createChildObject,
  closeChildTypePicker,
  createScreenLabelObject,
  onPlaceSinglePoint,
  onPlaceMultiPoint,
  onHierarchyCreatePrefab,
  onCreatePrefabConfirm,
  onHierarchyUpdatePrefab,
  onHierarchyDetachPrefab,
  openPrefabPicker,
  onPrefabSelected,
  getCurrentActInfo,
} = useCreateTools(mapAreaRef, activeTool, selectedOutputRatio, openGeoPicker, handleKfPathComplete)

const outputRatioActive = computed(() => selectedOutputRatio.value !== null)
const effectiveShowAllObjects = computed(() => recordingMode.value ? false : showAllObjects.value)
const {
  hiddenObjectIds,
  pinnedTimelineObjects,
  pinnedObjectIds,
  displayObjects,
  displayMapObjects,
  displayScreenObjects,
  toggleHidden,
  togglePinnedTimeline,
  handleUpdateGroup,
} = useDisplayObjects(showAllObjects)
const { hydrateSavedGeoObjects } = useGeoObjects(getCurrentActInfo)
const {
  recordingMode,
  recordingUiHidden,
  recordingPreparing,
  recordingCountdown,
  recordingDelaySeconds,
  recordingStatusText,
  enterRecordingMode,
  exitRecordingMode,
  startRecordingPlayback,
  openRecordControl,
  clearRecordingTimer,
} = useRecordingMode(mapAreaRef, selectedOutputRatio, activeTool)

onMounted(async () => {
  window.addEventListener('keydown', onEditorKeydown)
  const projectId = route.query.projectId as string
  if (projectId) {
    await store.loadProject(projectId)
    await hydrateSavedGeoObjects()
  }
})
onBeforeUnmount(() => {
  clearRecordingTimer()
  if (timelineSeekRaf) cancelAnimationFrame(timelineSeekRaf)
  timelineSeekRaf = 0
  pendingTimelineSeek = null
  window.removeEventListener('keydown', onEditorKeydown)
  if (store.isDirty && !confirm('有未保存的修改，确认离开？')) return
})

function isTextEditingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable
}

function onEditorKeydown(e: KeyboardEvent) {
  if (recordingMode.value && e.key === 'Escape') {
    e.preventDefault()
    clearRecordingTimer()
    recordingPreparing.value = false
    recordingUiHidden.value = false
    return
  }
  const key = e.key.toLowerCase()
  const mod = e.ctrlKey || e.metaKey
  if (!mod) return
  if (key === 's') {
    e.preventDefault()
    handleSave()
    return
  }
  if (key === 'z' && !e.shiftKey && !isTextEditingTarget(e.target)) {
    e.preventDefault()
    store.undo()
    return
  }
  if ((key === 'z' && e.shiftKey) || key === 'y') {
    if (!isTextEditingTarget(e.target)) {
      e.preventDefault()
      store.redo()
    }
  }
}

// ─── Hierarchy 操作 ────────────────────────────────────────
function onHierarchySelect(id: string) {
  store.select('object', id)
}
function onHierarchyFocus(id: string) {
  store.select('object', id)
  const obj = store.findObjectById(store.project?.objects ?? [], id)
  if (obj) mapAreaRef.value?.focusObject(obj)
}
function onDeleteObject(id: string) {
  store.deleteObject(id)
  if (store.selectedId === id) store.clearSelection()
}
function onRenameObject(id: string, name: string) {
  const obj = findObjectById(store.project?.objects ?? [], id)
  if (obj) store.upsertObject({ ...obj, name })
}
function onReparentObject(payload: { id: string; targetId: string; position: 'before' | 'after' | 'inside' }) {
  if (!store.project) return
  const { id, targetId, position } = payload

  if (position === 'inside') {
    // 成为 targetId 的子节点
    store.reparentObject(id, targetId)
  } else {
    // before/after：找到 target 的父级和索引
    const { parent, index } = findParentAndIndex(store.project.objects, targetId)
    const newParentId = parent?.id ?? null
    const insertIndex = position === 'before' ? index : index + 1
    store.reparentObject(id, newParentId, insertIndex)
  }
}

// ─── 保存 ──────────────────────────────────────────────────
async function handleSave() {
  try {
    await store.saveProject()
  } catch (error) {
    alert(error instanceof Error ? error.message : '保存失败')
    throw error
  }
}

// ─── Act 操作 ──────────────────────────────────────────────
function handleUpdateAct(updates: Partial<Omit<Act, 'seq' | 'startTime'>>) {
  const act = selectedAct.value
  if (act) store.updateAct(act.seq, updates)
}

function handleDeleteAct() {
  const act = selectedAct.value
  if (!act) return
  if (!confirm(`确认删除「${act.title || `幕 ${act.seq}`}」？`)) return
  store.deleteAct(act.seq)
  store.clearSelection()
}

function handleCaptureKeyframeCamera() {
  const state = getViewerCameraState()
  if (!state || !selectedKeyframeInfo.value || !isCameraObject(selectedKeyframeInfo.value.obj)) return
  const { obj, track, index } = selectedKeyframeInfo.value
  store.updateKeyframe(obj.id, track.id, index, {
    cameraState: {
      ...normalizeCameraState(selectedKeyframeInfo.value.kf.cameraState),
      position: state.position,
      orientation: state.orientation,
    },
  })
}

function getViewerCameraState(): CameraState | null {
  const viewer = mapAreaRef.value?.getViewer()
  if (!viewer) return null
  const pos = viewer.camera.positionCartographic
  return {
    position: { lon: Cesium.Math.toDegrees(pos.longitude), lat: Cesium.Math.toDegrees(pos.latitude), height: pos.height },
    orientation: { heading: Cesium.Math.toDegrees(viewer.camera.heading), pitch: Cesium.Math.toDegrees(viewer.camera.pitch), roll: Cesium.Math.toDegrees(viewer.camera.roll) },
  }
}

function handleFlyToCamera(id: string) {
  const viewer = mapAreaRef.value?.getViewer()
  const cam = cameraTrack.value.find(c => c.id === id)
  if (!viewer || !cam) return
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(cam.position.lon, cam.position.lat, cam.position.height),
    orientation: {
      heading: Cesium.Math.toRadians(cam.orientation.heading),
      pitch:   Cesium.Math.toRadians(cam.orientation.pitch),
      roll:    Cesium.Math.toRadians(cam.orientation.roll),
    },
    duration: 1.2
  })
}

function resolveCameraKeyframeRef(id: string): { obj: SceneObject; track: TrackNode; index: number } | null {
  const obj = cameraObject.value
  const cam = cameraTrack.value.find(c => c.id === id)
  if (!obj || !cam) return null
  const track = obj.track?.find(t => id === t.id || id.startsWith(`${t.id}:kf-`))
  if (!track?.keyframes?.length) return null
  const index = track.keyframes.findIndex(k => Math.abs(track.startTime + k.time - cam.startTime) < 0.001)
  return index >= 0 ? { obj, track, index } : null
}

function handleSelectCameraSegment(id: string) {
  const ref = resolveCameraKeyframeRef(id)
  if (!ref) return
  store.select('keyframe', `${ref.obj.id}:${ref.track.id}:${ref.index}`)
  activePanelTab.value = 'props'
}

function handleResizeCamera(payload: { id: string; duration: number; preview?: boolean }) {
  handleUpdateCameraNodeById(payload.id, { duration: payload.duration }, payload.preview)
}

function handleMoveCamera(payload: { id: string; startTime: number; preview?: boolean }) {
  handleUpdateCameraNodeById(payload.id, { startTime: payload.startTime }, payload.preview)
}

function handleUpdateCameraNodeById(id: string, updates: Partial<CameraNode>, preview = false) {
  const ref = resolveCameraKeyframeRef(id)
  if (!ref) return
  const { obj, track, index } = ref
  const kf = track.keyframes?.[index]
  if (!kf) return
  const dirtyOptions = preview ? { history: false } : undefined
  if (updates.startTime !== undefined) {
    store.updateKeyframe(obj.id, track.id, index, {
      time: Math.max(0, Math.min(track.duration, updates.startTime - track.startTime)),
    }, dirtyOptions)
  }
  if (updates.duration !== undefined) {
    const nextKf = track.keyframes?.[index + 1]
    if (nextKf) {
      store.updateKeyframe(obj.id, track.id, index + 1, {
        time: Math.max(kf.time + 0.1, Math.min(track.duration, kf.time + updates.duration)),
      }, dirtyOptions)
    } else {
      store.updateTrackNode(obj.id, track.id, { duration: updates.duration }, dirtyOptions)
      syncEndKeyframe(obj.id, track.id, updates.duration, preview)
    }
  }
}
function handleResizeTrack(payload: { objectId: string; trackId: string; duration: number; preview?: boolean }) {
  const dirtyOptions = payload.preview ? { history: false } : undefined
  store.updateTrackNode(payload.objectId, payload.trackId, { duration: payload.duration }, dirtyOptions)
  syncEndKeyframe(payload.objectId, payload.trackId, payload.duration, payload.preview)
}

function handleMoveTrack(payload: { objectId: string; trackId: string; startTime: number; preview?: boolean }) {
  const obj = store.findObjectById(store.project?.objects ?? [], payload.objectId)
  const track = obj?.track?.find(n => n.id === payload.trackId)
  const patch: Partial<TrackNode> = { startTime: payload.startTime }
  if (track?.extendToEnd) {
    patch.duration = Math.max(0.1, store.totalDuration - payload.startTime)
  }
  const dirtyOptions = payload.preview ? { history: false } : undefined
  store.updateTrackNode(payload.objectId, payload.trackId, patch, dirtyOptions)
  if (patch.duration !== undefined && track?.keyframes?.length) {
    syncEndKeyframe(payload.objectId, payload.trackId, patch.duration, payload.preview)
  }
}

function handleAddTrack(payload: { objectId: string; startTime: number }) {
  const obj = store.project ? store.findObjectById(store.project.objects, payload.objectId) : undefined
  if (!obj) return
  const currentAct = store.project?.acts.find(a =>
    payload.startTime >= a.startTime && payload.startTime < a.startTime + a.duration
  )
  const duration = currentAct?.duration ?? 10
  const baseTransform = obj.transform ?? {}
  const newTrack: TrackNode = {
    id: `track-${Date.now()}`,
    startTime: payload.startTime,
    duration,
    baseTransform,
    baseStyle: obj.style ?? {},
    keyframes: [],
    meta: { actSeq: currentAct?.seq }
  }
  store.updateObjectTrack(payload.objectId, [...(obj.track ?? []), newTrack])
}

function handleSelectTrack(payload: { objectId: string; trackId: string }) {
  store.select('track', `${payload.objectId}:${payload.trackId}`)
  activePanelTab.value = 'props'
}

function handleSelectKeyframe(payload: { objectId: string; trackId: string; index: number }) {
  store.select('keyframe', `${payload.objectId}:${payload.trackId}:${payload.index}`)
  activePanelTab.value = 'props'
}

// ── 新关键帧系统处理 ──────────────────────────────────────

function handleSelectKeyframeId(payload: { objectId: string; kfId: string }) {
  store.select('keyframe', `${payload.objectId}::${payload.kfId}`)
  activePanelTab.value = 'props'
}

function handleMoveKeyframe(payload: { objectId: string; kfId: string; time: number; preview?: boolean }) {
  const dirtyOptions = payload.preview ? { history: false } : undefined
  store.updateObjectKeyframe(payload.objectId, payload.kfId, { time: payload.time }, dirtyOptions)
}

function handleAddObjectKeyframe(payload: { objectId: string; time: number }) {
  const obj = store.findObjectById(store.project?.objects ?? [], payload.objectId)
  if (!obj) return
  // 用当前解析位置作为新关键帧的位置基准
  const pos = store.getObjectWorldPosition(payload.objectId, payload.time)
    ?? { lon: obj.transform.lon ?? 0, lat: obj.transform.lat ?? 0 }
  const kf: ObjectKF = {
    id: `kf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    time: payload.time,
    position: { lon: pos.lon, lat: pos.lat, height: obj.transform.height },
  }
  store.addObjectKeyframe(payload.objectId, kf)
  store.select('keyframe', `${payload.objectId}::${kf.id}`)
  activePanelTab.value = 'props'
}

function handleUpdateObjectKeyframe(patch: Partial<ObjectKF>) {
  const info = selectedObjectKeyframeInfo.value
  if (!info) return
  store.updateObjectKeyframe(info.obj.id, info.kf.id, patch)
}

// 路径驱动：触发地图绘制模式
function startDrawKfPath() {
  if (!kfNextPosKf.value) return
  activeTool.value = 'kf-path'
}

// 路径驱动：更新下一关键帧的 incomingPath
function handleUpdateOutgoingPath(config: import('../types/project').PathConfig | null) {
  const info = selectedObjectKeyframeInfo.value
  const next = kfNextPosKf.value
  if (!info || !next?.position) return
  store.updateObjectKeyframe(info.obj.id, next.id, {
    position: { ...next.position, incomingPath: config ?? undefined }
  })
}

function handleDeleteObjectKeyframe() {
  const info = selectedObjectKeyframeInfo.value
  if (!info) return
  store.deleteObjectKeyframe(info.obj.id, info.kf.id)
  store.clearSelection()
}

function handleAddKeyframeAt(payload: { objectId: string; trackId: string; time: number }) {
  const obj = store.findObjectById(store.project?.objects ?? [], payload.objectId)
  const track = obj?.track?.find(n => n.id === payload.trackId)
  if (!track) return

  // 判断是否是跟随父对象的子对象（follow.position=true 且有父对象）
  const hasParent = store.project
    ? findParentAndIndex(store.project.objects, payload.objectId).parent !== null
    : false
  const followPos = hasParent && obj?.follow?.position !== false
  const cameraObj = isCameraObject(obj)
  const hasMotion = !!track.motion?.points?.length

  const hasExisting = (track.keyframes?.length ?? 0) > 0

  if (!hasExisting) {
    const base = track.baseTransform ?? obj?.transform ?? {}
    const relTime = Math.max(0, Math.min(payload.time, track.duration))
    const newKf: Keyframe = hasMotion
      ? { time: relTime, easing: 'linear' }
      : followPos
      ? { time: relTime, offset: { lon: 0, lat: 0 }, easing: 'linear' }
      : cameraObj
        ? { time: relTime, cameraState: cameraStateAtTrackTime(track, relTime) ?? normalizeCameraState(), easing: 'linear' }
      : { time: relTime, transform: { ...base }, easing: 'linear' }
    store.addKeyframe(payload.objectId, payload.trackId, newKf)
    const updatedTrack = store.findObjectById(store.project?.objects ?? [], payload.objectId)?.track?.find(n => n.id === payload.trackId)
    const index = updatedTrack?.keyframes?.findIndex(k => k.time === relTime) ?? -1
    if (index >= 0) store.select('keyframe', `${payload.objectId}:${payload.trackId}:${index}`)
  } else {
    const newKf: Keyframe = hasMotion
      ? { time: payload.time, easing: 'linear' }
      : followPos
      ? { time: payload.time, offset: { lon: 0, lat: 0 }, easing: 'linear' }
      : cameraObj
        ? { time: payload.time, cameraState: cameraStateAtTrackTime(track, payload.time) ?? normalizeCameraState(), easing: 'linear' }
      : { time: payload.time, easing: 'linear' }
    store.addKeyframe(payload.objectId, payload.trackId, newKf)
    const updatedTrack = store.findObjectById(store.project?.objects ?? [], payload.objectId)?.track?.find(n => n.id === payload.trackId)
    const index = updatedTrack?.keyframes?.findIndex(k => k.time === payload.time) ?? -1
    if (index >= 0) store.select('keyframe', `${payload.objectId}:${payload.trackId}:${index}`)
  }
  activePanelTab.value = 'props'
}

function handleUpdateTrack(updates: Partial<TrackNode>) {
  if (!selectedTrackInfo.value) return
  const { obj, track } = selectedTrackInfo.value
  const hasParent = store.project
    ? findParentAndIndex(store.project.objects, obj.id).parent !== null
    : false
  const followPos = hasParent && obj.follow?.position !== false
  if (followPos && updates.motion?.points?.length) {
    alert('跟随父对象位置时不能设置运动路径。请先在对象属性中关闭「跟随位置」。')
    return
  }
  const patch = { ...updates }
  if (patch.extendToEnd) {
    patch.duration = Math.max(0.1, store.totalDuration - track.startTime)
  }
  store.updateTrackNode(obj.id, track.id, patch)
  // duration 变化时，同步终点关键帧的 time
  if (patch.duration !== undefined && track.keyframes?.length) {
    syncEndKeyframe(obj.id, track.id, patch.duration)
  }
}

function syncEndKeyframe(objectId: string, trackId: string, newDuration: number, preview = false) {
  const obj = store.findObjectById(store.project?.objects ?? [], objectId)
  const track = obj?.track?.find(n => n.id === trackId)
  if (!track?.keyframes?.length) return
  // 找到最大 time 的关键帧，如果它等于旧 duration，更新为新 duration
  const maxTime = Math.max(...track.keyframes.map(k => k.time))
  const endIdx = track.keyframes.findIndex(k => k.time === maxTime)
  if (endIdx >= 0 && maxTime !== newDuration) {
    store.updateKeyframe(objectId, trackId, endIdx, { time: newDuration }, preview ? { history: false } : undefined)
  }
}

function handleDeleteTrack() {
  if (!selectedTrackInfo.value) return
  const { obj, track } = selectedTrackInfo.value
  if (!confirm(`确认删除轨道节点？`)) return
  const newTrack = obj.track?.filter(n => n.id !== track.id) ?? []
  store.updateObjectTrack(obj.id, newTrack)
  store.clearSelection()
}

function handleUpdateKeyframe(patch: Partial<Keyframe>) {
  if (!selectedKeyframeInfo.value) return
  const { obj, track, index } = selectedKeyframeInfo.value
  store.updateKeyframe(obj.id, track.id, index, sanitizeKeyframePatch(obj, track, patch))
}

function sanitizeKeyframePatch(obj: SceneObject, track: TrackNode, patch: Partial<Keyframe>): Partial<Keyframe> {
  const hasParent = store.project
    ? findParentAndIndex(store.project.objects, obj.id).parent !== null
    : false
  const followPos = hasParent && obj.follow?.position !== false
  const hasMotion = !!track.motion?.points?.length
  const next: Partial<Keyframe> = { ...patch }

  if (hasMotion) {
    if (next.transform) {
      next.transform = { ...next.transform, lon: undefined, lat: undefined, height: undefined }
    }
    if (next.offset) {
      next.offset = { ...next.offset, lon: undefined, lat: undefined }
    }
    return next
  }

  if (followPos && next.transform) {
    next.transform = { ...next.transform, lon: undefined, lat: undefined }
  }
  if (!followPos && next.offset) {
    next.offset = { ...next.offset, lon: undefined, lat: undefined }
  }
  return next
}

function handlePickKeyframeOffset(payload: { lon: number; lat: number }) {
  if (!selectedKeyframeInfo.value || !store.project) return
  const { obj, track, kf, index } = selectedKeyframeInfo.value
  const parent = findParentAndIndex(store.project.objects, obj.id).parent
  if (!parent) return
  const parentPos = store.getObjectWorldPosition(parent.id, track.startTime + kf.time)
  if (!parentPos) return
  store.updateKeyframe(obj.id, track.id, index, {
    offset: {
      ...kf.offset,
      lon: payload.lon - parentPos.lon,
      lat: payload.lat - parentPos.lat,
    },
    transform: kf.transform
      ? { ...kf.transform, lon: undefined, lat: undefined }
      : undefined,
  })
}

function handleDeleteKeyframe() {
  if (!selectedKeyframeInfo.value) return
  const { obj, track, index } = selectedKeyframeInfo.value
  store.deleteKeyframe(obj.id, track.id, index)
  store.select('track', `${obj.id}:${track.id}`)
}

// ─── Object 操作 ───────────────────────────────────────────
function handleUpdateObject(updates: Partial<SceneObject>) {
  const obj = selectedObject.value
  if (!obj) return
  // 位置变化时走 moveObject，触发子孙同步
  if (updates.transform && (
    updates.transform.lon !== obj.transform.lon ||
    updates.transform.lat !== obj.transform.lat
  )) {
    store.moveObject(obj.id, updates.transform.lon ?? obj.transform.lon ?? 0, updates.transform.lat ?? obj.transform.lat ?? 0)
    // 其余字段继续 upsert
    const { transform, ...rest } = updates
    if (Object.keys(rest).length) {
      const latest = findObjectById(store.project?.objects ?? [], obj.id) ?? obj
      store.upsertObject({ ...latest, ...rest })
    }
  } else {
    store.upsertObject({ ...obj, ...updates })
  }
}

function handleUpdateScreenLayout(payload: { id: string; layout: ScreenLayout; preview?: boolean }) {
  const obj = findObjectById(store.project?.objects ?? [], payload.id)
  const ratio = selectedOutputRatio.value
  if (!obj || !ratio) return
  const defaultLayout: ScreenLayout = {
    x: 0.5,
    y: 0.5,
    width: 0.32,
    height: 0.24,
    zIndex: 20,
    fit: 'cover',
    rotation: 0,
  }
  const current = obj.screenLayouts?.[ratio]
    ?? (obj.screenLayouts && Object.keys(obj.screenLayouts).length > 0 ? defaultLayout : obj.screenLayout)
    ?? defaultLayout
  store.upsertObject(
    {
      ...obj,
      screenLayouts: {
        ...(obj.screenLayouts ?? {}),
        [ratio]: {
          ...current,
          ...payload.layout,
          zIndex: payload.layout.zIndex ?? current.zIndex ?? 20,
          fit: payload.layout.fit ?? current.fit ?? 'cover',
          rotation: payload.layout.rotation ?? current.rotation ?? 0,
        },
      },
    },
    payload.preview ? { history: false } : undefined,
  )
}
function handleDeleteObject() {
  const obj = selectedObject.value
  if (!obj || !confirm(`确认删除「${obj.name}」？`)) return
  store.deleteObject(obj.id)
  store.clearSelection()
}

// ─── 地图交互 ──────────────────────────────────────────────
function onPickObject(objectId: string) {
  // 编辑模式下点击其他对象先退出编辑
  if (editGeometry.value) exitEditGeometry()
  store.select('object', objectId)
}

// ─── 几何编辑模式 ──────────────────────────────────────────
const editGeometry = ref<{ objectId: string; compIndex: number; points: { lon: number; lat: number }[] } | null>(null)

function enterEditGeometry(objectId: string, compIndex: number) {
  const obj = findObjectById(store.project?.objects ?? [], objectId)
  if (!obj) return
  const comp = obj.components?.[compIndex]
  if (!comp) return

  let pts: { lon: number; lat: number }[] = []

  if (comp.type === 'polygon') {
    if (comp.shape && comp.shape !== 'custom') {
      // 参数化图形：先转成 custom，把生成的点存入 comp.points
      const anchor = { lon: obj.transform.lon ?? 0, lat: obj.transform.lat ?? 0 }
      // 从渲染层借用 buildShapePoints 逻辑，这里直接内联
      pts = generateShapePoints(comp, anchor)
      const newComp = { ...comp, shape: 'custom' as const, points: pts }
      const components = [...(obj.components ?? [])]
      components[compIndex] = newComp
      store.upsertObject({ ...obj, components })
    } else {
      pts = [...(comp.points ?? [])]
    }
  } else if (comp.type === 'line' || comp.type === 'railway' || comp.type === 'blockade') {
    pts = [...(comp.points ?? [])]
  } else if (comp.type === 'tactical') {
    pts = [...(comp.points ?? [])]
  }

  if (pts.length === 0) return
  editGeometry.value = { objectId, compIndex, points: pts }
}

function exitEditGeometry() {
  editGeometry.value = null
}

// 实时更新单个点（拖拽中）
function onEditPointMove(payload: { objectId: string; compIndex: number; pointIndex: number; lon: number; lat: number }) {
  if (!editGeometry.value) return
  const pts = [...editGeometry.value.points]
  pts[payload.pointIndex] = { lon: payload.lon, lat: payload.lat }
  editGeometry.value = { ...editGeometry.value, points: pts }
  // 实时写入 store 触发重渲染
  applyEditPoints(payload.objectId, payload.compIndex, pts)
}

// 拖拽结束提交（trend 需要 rebuild）
function onEditPointCommit(payload: { objectId: string; compIndex: number; points: { lon: number; lat: number }[] }) {
  editGeometry.value = { ...editGeometry.value!, points: payload.points }
  applyEditPoints(payload.objectId, payload.compIndex, payload.points, true)
}

function applyEditPoints(
  objectId: string,
  compIndex: number,
  pts: { lon: number; lat: number }[],
  forceRebuild = false
) {
  const obj = findObjectById(store.project?.objects ?? [], objectId)
  if (!obj) return
  const comp = obj.components?.[compIndex]
  if (!comp) return

  const components = [...(obj.components ?? [])]
  if (comp.type === 'polygon' || comp.type === 'line' || comp.type === 'railway' || comp.type === 'blockade') {
    components[compIndex] = { ...comp, points: pts }
  } else if (comp.type === 'tactical') {
    components[compIndex] = { ...comp, points: pts }
    forceRebuild = true  // trend 始终需要 rebuild
  }
  store.upsertObject({ ...obj, components })
}

// 内联形状点集生成（和渲染层 buildShapePoints 保持一致）
function generateShapePoints(comp: any, anchor: { lon: number; lat: number }): { lon: number; lat: number }[] {
  const size     = comp.size  ?? 60000
  const depth    = comp.depth ?? 30000
  const topRatio = Math.max(0.05, Math.min(0.95, comp.topRatio ?? 0.5))
  const headingRad = (comp.heading ?? 0) * Math.PI / 180
  const rE =  Math.cos(headingRad), rN = -Math.sin(headingRad)
  const fE =  Math.sin(headingRad), fN =  Math.cos(headingRad)
  const hw = size / 2
  const latRad = anchor.lat * Math.PI / 180
  const mPerDegLat = 111320
  const mPerDegLon = Math.max(111320 * Math.cos(latRad), 1e-6)
  const off = (eM: number, nM: number) => ({
    lon: anchor.lon + eM / mPerDegLon,
    lat: anchor.lat + nM / mPerDegLat,
  })

  if (comp.shape === 'trapezoid') {
    const topHW = hw * topRatio
    const centroidFromFront = depth * (1 + 2 * topRatio) / (3 * (1 + topRatio))
    const front = off(fE * centroidFromFront, fN * centroidFromFront)
    const rear = off(-fE * (depth - centroidFromFront), -fN * (depth - centroidFromFront))
    return [
      { lon: front.lon - rE * hw / mPerDegLon, lat: front.lat - rN * hw / mPerDegLat },
      { lon: front.lon + rE * hw / mPerDegLon, lat: front.lat + rN * hw / mPerDegLat },
      { lon: rear.lon + rE * topHW / mPerDegLon, lat: rear.lat + rN * topHW / mPerDegLat },
      { lon: rear.lon - rE * topHW / mPerDegLon, lat: rear.lat - rN * topHW / mPerDegLat },
    ]
  }
  if (comp.shape === 'triangle') {
    const front = off(fE * depth * 2 / 3, fN * depth * 2 / 3)
    const rear = off(-fE * depth / 3, -fN * depth / 3)
    return [
      { lon: rear.lon - rE * hw / mPerDegLon, lat: rear.lat - rN * hw / mPerDegLat },
      { lon: rear.lon + rE * hw / mPerDegLon, lat: rear.lat + rN * hw / mPerDegLat },
      front,
    ]
  }
  if (comp.shape === 'rectangle') {
    const front = { lon: anchor.lon + fE * depth / 2 / mPerDegLon, lat: anchor.lat + fN * depth / 2 / mPerDegLat }
    const rear  = { lon: anchor.lon - fE * depth / 2 / mPerDegLon, lat: anchor.lat - fN * depth / 2 / mPerDegLat }
    return [
      { lon: front.lon - rE * hw / mPerDegLon, lat: front.lat - rN * hw / mPerDegLat },
      { lon: front.lon + rE * hw / mPerDegLon, lat: front.lat + rN * hw / mPerDegLat },
      { lon: rear.lon  + rE * hw / mPerDegLon, lat: rear.lat  + rN * hw / mPerDegLat },
      { lon: rear.lon  - rE * hw / mPerDegLon, lat: rear.lat  - rN * hw / mPerDegLat },
    ]
  }
  return comp.points ?? []
}

</script>

<style scoped>
.editor-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #12151f;
  color: #e0e0e0;
  overflow: hidden;
}

/* ─── 顶部工具栏 ─────────────────────────────────────────── */
.editor-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  height: 44px;
  background: #16213e;
  border-bottom: 1px solid rgba(255,255,255,0.08);
  flex-shrink: 0;
}
.toolbar-title { font-size: 14px; color: #ccc; margin-left: 4px; font-weight: 500; }
.toolbar-spacer { flex: 1; }
.toolbar-btn {
  padding: 4px 12px;
  background: rgba(255,255,255,0.05);
  color: #ccc;
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px;
  cursor: pointer;
  font-size: 13px;
  white-space: nowrap;
  transition: background 0.15s;
}
.toolbar-btn:hover { background: rgba(255,255,255,0.1); }
.toolbar-btn.primary { background: rgba(74,158,255,0.2); border-color: rgba(74,158,255,0.4); color: #4a9eff; }
.toolbar-btn.primary:hover { background: rgba(74,158,255,0.3); }
.toolbar-btn.active { background: rgba(231,76,60,0.2); border-color: rgba(231,76,60,0.45); color: #ff9b9b; }
.toolbar-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.dirty-hint { font-size: 12px; color: #e0a040; }

/* ─── 地图工具条 ─────────────────────────────────────────── */
.map-toolbar {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 8px;
  background: rgba(16,20,40,0.98);
  border-bottom: 1px solid rgba(255,255,255,0.07);
  flex-shrink: 0;
  overflow-x: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(255,255,255,0.12) transparent;
}
.map-toolbar::-webkit-scrollbar { height: 3px; }
.map-toolbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 2px; }
.map-toolbar-label { font-size: 11px; color: rgba(255,255,255,0.28); white-space: nowrap; padding: 0 2px; }
.map-toolbar-sep { width: 1px; height: 16px; background: rgba(255,255,255,0.1); flex-shrink: 0; margin: 0 3px; }
.map-btn {
  height: 28px;
  min-width: 76px;
  padding: 0 10px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px;
  color: rgba(255,255,255,0.65);
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background 0.12s;
}
.map-btn:hover { background: rgba(255,255,255,0.11); color: #fff; }
.map-btn.active { background: rgba(255,130,0,0.22); border-color: #ff8200; color: #ff8200; }
.map-btn-terrain { min-width: 88px; }
.map-btn-area { color: rgba(100,180,255,0.85); border-color: rgba(100,180,255,0.2); }
.map-btn-area:hover { background: rgba(100,180,255,0.1); }
.map-btn-area.active { background: rgba(100,180,255,0.22); border-color: #64b4ff; color: #64b4ff; }
.map-btn-path { color: #ff8200; border-color: rgba(255,130,0,0.25); }
.map-btn-path:hover { background: rgba(255,130,0,0.1); }
.map-btn-path.active { background: rgba(255,130,0,0.22); border-color: #ff8200; }
.map-btn-tactical { color: #e74c3c; border-color: rgba(231,76,60,0.25); }
.map-btn-tactical:hover { background: rgba(231,76,60,0.1); }
.map-btn-tactical.active { background: rgba(231,76,60,0.22); border-color: #e74c3c; }
.map-btn-view { color: rgba(180,140,255,0.85); border-color: rgba(180,140,255,0.2); }
.map-btn-view:hover { background: rgba(180,140,255,0.1); }
.map-btn-view.active { background: rgba(180,140,255,0.22); border-color: #b48cff; color: #b48cff; }
.map-btn-terrain { color: rgba(46,204,113,0.85); border-color: rgba(46,204,113,0.2); }
.map-btn-terrain:hover { background: rgba(46,204,113,0.1); }
.map-btn-terrain.active { background: rgba(46,204,113,0.2); border-color: #2ecc71; color: #2ecc71; }
.map-btn-reset { color: rgba(74,158,255,0.85); border-color: rgba(74,158,255,0.2); }
.map-btn-reset:hover { background: rgba(74,158,255,0.1); }
.map-btn-geo { color: rgba(127,196,255,0.9); border-color: rgba(74,158,255,0.28); }
.map-btn-geo:hover { background: rgba(74,158,255,0.12); }
.map-btn-style { color: rgba(255,196,100,0.92); border-color: rgba(255,196,100,0.24); }
.map-btn-style:hover { background: rgba(255,196,100,0.12); }
.map-btn-style.active { background: rgba(255,196,100,0.22); border-color: #ffc464; color: #ffc464; }

/* ─── 新建下拉菜单 ─────────────────────────────────────────── */
.map-dropdown {
  flex-shrink: 0;
}
.map-btn-create {
  min-width: 88px;
  background: rgba(46,204,113,0.15);
  border: 1px solid rgba(46,204,113,0.3);
  border-radius: 4px;
  color: #2ecc71;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s;
}
.map-btn-create:hover { background: rgba(46,204,113,0.25); }
.map-btn-create:active { background: rgba(46,204,113,0.3); }

.dropdown-mask {
  position: fixed;
  inset: 0;
  z-index: 999;
}
.dropdown-panel {
  position: fixed;
  min-width: 180px;
  background: #1e2a3a;
  border: 1px solid rgba(255,255,255,0.15);
  border-radius: 6px;
  padding: 6px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.5);
  z-index: 1000;
}
.dropdown-category {
  font-size: 11px;
  color: rgba(255,255,255,0.4);
  padding: 6px 10px 4px;
  font-weight: 500;
  letter-spacing: 0.3px;
}
.dropdown-item {
  display: block;
  width: 100%;
  padding: 6px 10px;
  background: none;
  border: none;
  border-radius: 4px;
  color: #d0d0d0;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background 0.1s;
}
.dropdown-item:hover { background: rgba(255,255,255,0.1); color: #fff; }
.dropdown-sep {
  height: 1px;
  background: rgba(255,255,255,0.08);
  margin: 4px 6px;
}

.style-panel {
  position: fixed;
  width: 286px;
  background: #1e2a3a;
  border: 1px solid rgba(255,255,255,0.15);
  border-radius: 6px;
  padding: 6px 0 8px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.5);
  z-index: 1000;
}
.style-presets {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  padding: 6px 10px 8px;
}
.style-preset {
  height: 28px;
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px;
  background: rgba(255,255,255,0.04);
  color: rgba(255,255,255,0.8);
  font-size: 12px;
  cursor: pointer;
}
.style-preset.active {
  border-color: #ffc464;
  color: #ffc464;
  background: rgba(255,196,100,0.16);
}
.style-sliders {
  display: grid;
  gap: 6px;
  padding: 0 10px 2px;
}
.style-sliders label {
  display: grid;
  grid-template-columns: 44px 1fr;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: rgba(255,255,255,0.7);
}
.style-sliders input[type="range"] { width: 100%; }

.child-type-panel {
  position: fixed;
  left: 50%;
  top: 50%;
  z-index: 1000;
  width: 360px;
  transform: translate(-50%, -50%);
  padding: 12px;
  background: #1e2a3a;
  border: 1px solid rgba(255,255,255,0.15);
  border-radius: 7px;
  box-shadow: 0 18px 60px rgba(0,0,0,0.5);
}
.child-type-title {
  padding: 2px 4px 10px;
  color: #eef4ff;
  font-size: 14px;
  font-weight: 700;
}
.child-type-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.child-type-item {
  min-height: 34px;
  padding: 7px 8px;
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 5px;
  background: rgba(255,255,255,0.04);
  color: #dce6f3;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.child-type-item:hover {
  background: rgba(74,158,255,0.16);
  border-color: rgba(74,158,255,0.45);
  color: #fff;
}

/* ─── 中间区域 ───────────────────────────────────────────── */
.editor-main {
  display: flex;
  flex: 1;
  overflow: hidden;
  min-height: 0;
}

/* ─── Hierarchy ──────────────────────────────────────────── */
.hierarchy-wrap {
  flex-shrink: 0;
  overflow: hidden;
  min-width: 140px;
  max-width: 320px;
}

/* ─── 地图区域 ───────────────────────────────────────────── */
.map-wrap {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  position: relative;
  container-type: size;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #070b12;
}
.output-stage-wrap {
  position: relative;
  width: 100%;
  height: 100%;
  background: #0a0f17;
}
.output-stage-wrap.ratio-mode {
  width: min(100cqw, calc(100cqh * var(--ratio, 1.777)));
  height: min(100cqh, calc(100cqw / var(--ratio, 1.777)));
  aspect-ratio: var(--ratio, 1.777);
  box-shadow: 0 18px 64px rgba(0,0,0,0.35);
}
.map-area { position: absolute; inset: 0; }
.screen-overlay { position: absolute; inset: 0; pointer-events: none; }
.recording-mode .editor-toolbar,
.recording-mode .map-toolbar,
.recording-mode .hierarchy-wrap,
.recording-mode .props-panel,
.recording-mode .editor-timeline,
.recording-mode .resize-handle {
  display: none;
}
.recording-mode .editor-main {
  flex: 1;
}
.recording-mode .map-wrap {
  flex: 1;
  width: 100vw;
  height: 100vh;
  background: #000;
}
.recording-mode .output-stage-wrap.ratio-mode {
  box-shadow: none;
}
.recording-ui-hidden .recording-panel {
  display: none;
}
.recording-panel {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 80;
  width: 280px;
  padding: 12px;
  border: 1px solid rgba(255,255,255,0.16);
  border-radius: 7px;
  background: rgba(14, 20, 31, 0.92);
  box-shadow: 0 14px 44px rgba(0,0,0,0.42);
  backdrop-filter: blur(8px);
}
.recording-title {
  margin-bottom: 10px;
  color: #eef4ff;
  font-size: 14px;
  font-weight: 700;
}
.recording-row {
  display: grid;
  grid-template-columns: 52px 1fr auto;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  color: rgba(255,255,255,0.68);
  font-size: 12px;
}
.recording-input {
  min-width: 0;
  height: 28px;
  padding: 3px 8px;
  border: 1px solid rgba(255,255,255,0.14);
  border-radius: 4px;
  background: rgba(0,0,0,0.28);
  color: #eef4ff;
  font-size: 12px;
}
.recording-hint {
  min-height: 34px;
  margin: 4px 0 10px;
  color: rgba(220,232,246,0.62);
  font-size: 12px;
  line-height: 1.45;
}
.recording-error {
  margin: 0 0 10px;
  padding: 6px 8px;
  border: 1px solid rgba(231,76,60,0.34);
  border-radius: 4px;
  background: rgba(231,76,60,0.1);
  color: #ff9b9b;
  font-size: 12px;
  line-height: 1.4;
}
.recording-result {
  margin: 0 0 10px;
}
.recording-preview {
  display: block;
  width: 100%;
  max-height: 150px;
  margin-bottom: 6px;
  border-radius: 4px;
  background: #000;
}
.recording-download {
  display: inline-block;
  color: #76b9ff;
  font-size: 12px;
  text-decoration: none;
}
.recording-download:hover {
  color: #b8d9ff;
  text-decoration: underline;
}
.recording-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}
.free-stage-hint {
  position: absolute;
  left: 12px;
  bottom: 12px;
  z-index: 8;
  padding: 4px 8px;
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px;
  background: rgba(8,12,20,0.72);
  color: rgba(255,255,255,0.5);
  font-size: 12px;
  pointer-events: none;
}
.preview-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #0a0e1a;
}
.preview-placeholder-text { color: #555; font-size: 14px; }

/* ─── 属性面板 ───────────────────────────────────────────── */
.props-panel {
  flex-shrink: 0;
  min-width: 240px;
  max-width: 420px;
  background: #161a2e;
  border-left: 1px solid rgba(255,255,255,0.07);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.panel-tabs {
  display: flex;
  flex-shrink: 0;
  border-bottom: 1px solid rgba(255,255,255,0.07);
}
.panel-tab {
  flex: 1;
  padding: 8px 0;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: rgba(255,255,255,0.4);
  font-size: 13px;
  cursor: pointer;
  transition: color 0.15s;
}
.panel-tab:hover { color: rgba(255,255,255,0.7); }
.panel-tab.active { color: #4a9eff; border-bottom-color: #4a9eff; }
.panel-tab-badge {
  display: inline-block;
  margin-left: 4px;
  background: rgba(74,158,255,0.25);
  color: #4a9eff;
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 8px;
  vertical-align: middle;
}
.panel-content {
  flex: 1;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(255,255,255,0.12) transparent;
}
.panel-content::-webkit-scrollbar { width: 4px; }
.panel-content::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 2px; }
.panel-empty { padding: 20px 16px; color: rgba(255,255,255,0.25); font-size: 13px; }

/* ─── 拖拽条 ─────────────────────────────────────────────── */
.resize-handle {
  flex-shrink: 0;
  background: transparent;
  transition: background 0.15s;
  z-index: 10;
}
.resize-handle:hover, .resize-handle:active { background: rgba(74,158,255,0.4); }
.resize-handle-v {
  width: 4px;
  cursor: col-resize;
  height: 100%;
}
.resize-handle-h {
  height: 4px;
  cursor: row-resize;
  width: 100%;
  flex-shrink: 0;
}

/* ─── 时间轴 ─────────────────────────────────────────────── */
.editor-timeline {
  flex-shrink: 0;
  min-height: 120px;
  max-height: 500px;
  background: #12151f;
  overflow: hidden;
}

.export-mask {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0,0,0,0.55);
}
.export-panel {
  width: 380px;
  padding: 18px;
  border: 1px solid rgba(255,255,255,0.14);
  border-radius: 7px;
  background: #151c27;
  box-shadow: 0 20px 70px rgba(0,0,0,0.45);
}
.export-title {
  font-size: 16px;
  font-weight: 700;
  color: #eef4ff;
}
.export-panel p {
  margin: 10px 0 16px;
  color: rgba(238,244,255,0.7);
  font-size: 13px;
  line-height: 1.5;
}
.export-status {
  margin-bottom: 14px;
  padding: 8px 10px;
  border: 1px solid rgba(74,158,255,0.25);
  border-radius: 6px;
  background: rgba(74,158,255,0.08);
  color: #9cc8ff;
  font-size: 12px;
}
.export-status-error {
  border-color: rgba(231,76,60,0.32);
  background: rgba(231,76,60,0.1);
  color: #ff9b9b;
}
.export-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
