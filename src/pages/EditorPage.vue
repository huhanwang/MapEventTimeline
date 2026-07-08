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
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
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
import type { CameraNode, Act, SceneObject, TrackNode, Keyframe, ObjectKF, Component, OutputRatio, ScreenLayout, CameraState, MapTool } from '../types/project'
import type { Asset } from '../api/assets'
import { createPrefab, fetchPrefab, updatePrefab, snapshotObject, collectAssetIds, instantiatePrefab, type Prefab } from '../api/prefabs'
import { useMapPicker } from '../composables/useMapPicker'
import { useGeoPicker, type GeoFeatureCollection, type ImportedGeoItem } from '../composables/useGeoPicker'
import { simplifyGeoPoints, type LonLat } from '../utils/geoSimplify'
import { cameraNodesFromObject, cameraStateAtTrackTime, ensureCameraObject, findCameraObject, isCameraObject, normalizeCameraState } from '../utils/cameraObject'
import { normalizeRailwayComponent, RAILWAY_STYLE_DEFAULTS } from '../utils/railwayStyle'

interface MapStyleSettings { brightness: number; saturation: number; contrast: number; hue: number; gamma: number }

const MAP_STYLE_PRESETS: { id: string; label: string; style: MapStyleSettings }[] = [
  { id: 'default', label: '默认', style: { brightness: 1.00, saturation: 1.00, contrast: 1.00, hue: 0.00, gamma: 1.00 } },
  { id: 'sandbox', label: '沙盘', style: { brightness: 0.82, saturation: 0.18, contrast: 1.12, hue: 0.06, gamma: 1.05 } },
  { id: 'military', label: '军事', style: { brightness: 0.68, saturation: 0.22, contrast: 1.25, hue: 0.00, gamma: 0.92 } },
  { id: 'night', label: '夜视', style: { brightness: 0.42, saturation: 0.00, contrast: 1.35, hue: 0.30, gamma: 0.85 } },
]

function loadMapStyle(): MapStyleSettings {
  try {
    const saved = JSON.parse(localStorage.getItem('editor_map_style') ?? 'null')
    if (saved && typeof saved.brightness === 'number') return saved
  } catch {}
  return { brightness: 1, saturation: 1, contrast: 1, hue: 0, gamma: 1 }
}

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

// ─── 面板尺寸（可拖拽，自动持久化到 localStorage） ──────────
const LAYOUT_KEY = 'editor_layout'

function loadLayout() {
  try { return JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? '{}') } catch { return {} }
}
function saveLayout() {
  localStorage.setItem(LAYOUT_KEY, JSON.stringify({
    hierarchyWidth: hierarchyWidth.value,
    propsWidth:     propsWidth.value,
    timelineHeight: timelineHeight.value,
  }))
}

const _layout = loadLayout()
const hierarchyWidth = ref<number>(_layout.hierarchyWidth ?? 180)
const propsWidth     = ref<number>(_layout.propsWidth     ?? 300)
const timelineHeight = ref<number>(_layout.timelineHeight ?? 220)

function startResizeHierarchy(e: MouseEvent) {
  const startX = e.clientX
  const startW = hierarchyWidth.value
  const onMove = (ev: MouseEvent) => {
    hierarchyWidth.value = Math.max(140, Math.min(320, startW + ev.clientX - startX))
  }
  const onUp = () => {
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
    saveLayout()
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}

function startResizeProps(e: MouseEvent) {
  const startX = e.clientX
  const startW = propsWidth.value
  const onMove = (ev: MouseEvent) => {
    propsWidth.value = Math.max(240, Math.min(420, startW - (ev.clientX - startX)))
  }
  const onUp = () => {
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
    saveLayout()
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}

function startResizeTimeline(e: MouseEvent) {
  const startY = e.clientY
  const startH = timelineHeight.value
  const onMove = (ev: MouseEvent) => {
    timelineHeight.value = Math.max(120, Math.min(500, startH - (ev.clientY - startY)))
  }
  const onUp = () => {
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
    saveLayout()
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}

// ─── 面板 Tab ─────────────────────────────────────────────
type PanelTab = 'props' | 'agent'
const activePanelTab = ref<PanelTab>('props')

// ─── 地图工具 ─────────────────────────────────────────────
const activeTool      = ref<MapTool>('select')
const createMenuOpen  = ref(false)
const ratioMenuOpen   = ref(false)
const mapStyleOpen    = ref(false)
const createBtnRef    = ref<HTMLElement>()
const ratioBtnRef     = ref<HTMLElement>()
const mapStyleBtnRef  = ref<HTMLElement>()
const dropdownPos     = ref({ top: 0, left: 0 })
const mapStylePanelPos = ref({ top: 0, left: 0 })
const childTypePickerOpen = ref(false)
const pendingChildParentId = ref<string | null>(null)
const mapStyle = ref<MapStyleSettings>(loadMapStyle())

function openCreateMenu() {
  if (createBtnRef.value) {
    const r = createBtnRef.value.getBoundingClientRect()
    dropdownPos.value = { top: r.bottom + 4, left: r.left }
  }
  createMenuOpen.value = true
}
watch(ratioMenuOpen, () => {
  if (ratioBtnRef.value) {
    const r = ratioBtnRef.value.getBoundingClientRect()
    dropdownPos.value = { top: r.bottom + 4, left: r.left }
  }
})
function closeCreateMenu() { createMenuOpen.value = false }
const isMapStyleModified = computed(() =>
  mapStyle.value.brightness !== 1 || mapStyle.value.saturation !== 1 ||
  mapStyle.value.contrast !== 1 || mapStyle.value.hue !== 0 || mapStyle.value.gamma !== 1
)
const activePresetId = computed(() => {
  const s = mapStyle.value
  return MAP_STYLE_PRESETS.find(p =>
    Math.abs(p.style.brightness - s.brightness) < 0.005 &&
    Math.abs(p.style.saturation - s.saturation) < 0.005 &&
    Math.abs(p.style.contrast - s.contrast) < 0.005 &&
    Math.abs(p.style.hue - s.hue) < 0.005 &&
    Math.abs(p.style.gamma - s.gamma) < 0.005
  )?.id ?? null
})
function toggleMapStylePanel() {
  if (!mapStyleOpen.value && mapStyleBtnRef.value) {
    const r = mapStyleBtnRef.value.getBoundingClientRect()
    mapStylePanelPos.value = { top: r.bottom + 4, left: Math.max(8, r.right - 286) }
  }
  mapStyleOpen.value = !mapStyleOpen.value
}
function updateMapStyle(key: keyof MapStyleSettings, value: number) {
  mapStyle.value = { ...mapStyle.value, [key]: value }
  mapAreaRef.value?.applyImageryStyle(mapStyle.value)
  localStorage.setItem('editor_map_style', JSON.stringify(mapStyle.value))
}
function applyPreset(id: string) {
  const preset = MAP_STYLE_PRESETS.find(p => p.id === id)
  if (!preset) return
  mapStyle.value = { ...preset.style }
  mapAreaRef.value?.applyImageryStyle(mapStyle.value)
  localStorage.setItem('editor_map_style', JSON.stringify(mapStyle.value))
}
const showAllObjects = ref(true)
const sceneMode      = ref<'3D' | '2D'>('3D')
const terrainEnabled = ref(false)
const ratioOptions: OutputRatio[] = ['16:9', '9:16', '4:3', '1:1']
const selectedOutputRatio = ref<OutputRatio | null>(null)
const ratioMap: Record<OutputRatio, number> = { '16:9': 16 / 9, '9:16': 9 / 16, '4:3': 4 / 3, '1:1': 1 }
const outputRatioActive = computed(() => selectedOutputRatio.value !== null)
const outputRatioLabel = computed(() => selectedOutputRatio.value ? `输出 ${selectedOutputRatio.value}` : '自由画布')
const effectiveShowAllObjects = computed(() => recordingMode.value ? false : showAllObjects.value)
const outputStageStyle = computed(() => {
  if (!selectedOutputRatio.value) return {}
  const ratioValue = String(ratioMap[selectedOutputRatio.value])
  return {
    aspectRatio: ratioValue,
    '--ratio': ratioValue,
  }
})

const recordingMode = ref(false)
const recordingUiHidden = ref(false)
const recordingPreparing = ref(false)
const recordingCountdown = ref(0)
const recordingDelaySeconds = ref(3)
let recordingTimer: number | null = null

const recordingStatusText = computed(() => {
  if (recordingPreparing.value) return `正在预加载瓦片，${recordingCountdown.value} 秒后隐藏界面并播放。`
  if (recordingUiHidden.value) return '界面已隐藏，按 Esc 恢复控制条。'
  return '请在录制控制页开始录制，当前页只负责播放和隐藏界面。'
})

function enterRecordingMode() {
  if (!selectedOutputRatio.value) selectedOutputRatio.value = '16:9'
  activeTool.value = 'select'
  recordingMode.value = true
  recordingUiHidden.value = false
}

function openRecordControl() {
  const query = route.query.projectId ? `?projectId=${encodeURIComponent(String(route.query.projectId))}` : ''
  window.open(`/record-control${query}`, '_blank', 'noopener')
}

function exitRecordingMode() {
  clearRecordingTimer()
  recordingPreparing.value = false
  recordingUiHidden.value = false
  recordingMode.value = false
  store.pause()
}

async function startRecordingPlayback() {
  if (!recordingMode.value || recordingPreparing.value) return
  clearRecordingTimer()
  store.pause()
  recordingPreparing.value = true
  recordingCountdown.value = Math.max(0, Math.min(30, Math.round(Number(recordingDelaySeconds.value) || 0)))
  const start = store.currentTime
  const end = store.totalDuration
  void mapAreaRef.value?.warmupPlayback?.(start, end, recordingCountdown.value * 1000)
  if (recordingCountdown.value > 0) {
    await new Promise<void>((resolve) => {
      recordingTimer = window.setInterval(() => {
        recordingCountdown.value -= 1
        if (recordingCountdown.value <= 0) {
          clearRecordingTimer()
          resolve()
        }
      }, 1000)
    })
  }
  if (!recordingMode.value) return
  recordingPreparing.value = false
  recordingUiHidden.value = true
  store.play({ endTime: store.totalDuration })
}

function clearRecordingTimer() {
  if (recordingTimer !== null) {
    window.clearInterval(recordingTimer)
    recordingTimer = null
  }
}

// ─── 资产库 ────────────────────────────────────────────────
const assetBrowserOpen = ref(false)

// asset-based placement: map icon/model first pick asset then click map; screen media creates immediately
const pendingPlaceTool = ref<'icon' | 'model' | 'image' | 'video' | null>(null)
const pendingAsset = ref<Asset | null>(null)

function cancelPendingAssetPlace() {
  if (!pendingPlaceTool.value) return
  pendingPlaceTool.value = null
  pendingAsset.value = null
  pendingChildParentId.value = null
}

function onAssetSelectedForPlace(item: Asset | Prefab) {
  const asset = item as Asset
  pendingAsset.value = asset
  pendingPlaceTool.value = null
  if (asset.type === 'image' || asset.type === 'video') {
    createScreenMediaObject(asset)
    return
  }
  activeTool.value = asset.type as MapTool
}

function createScreenMediaObject(asset: Asset) {
  const id = `media-${Date.now()}`
  const component: Component =
    asset.type === 'video'
      ? { type: 'media', mediaType: 'video', assetId: asset.id, fit: 'cover', muted: true, volume: 1, playbackRate: 1, trimIn: 0, trimOut: 0 }
      : { type: 'media', mediaType: 'image', assetId: asset.id, fit: 'cover' }
  const obj = buildScreenObject(id, asset.name, component, asset, {
    x: 0.5,
    y: 0.3,
    width: 0.32,
    height: 0.18,
    zIndex: 20,
    fit: 'cover',
  })
  store.upsertObject(obj)
  attachPendingChild(obj.id)
  store.select('object', id)
}

function attachPendingChild(id: string) {
  const parentId = pendingChildParentId.value
  if (!parentId) return
  store.reparentObject(id, parentId)
  const obj = store.findObjectById(store.project?.objects ?? [], id)
  if (obj) {
    store.upsertObject({
      ...obj,
      follow: { ...obj.follow, position: false, rotation: false },
    })
  }
  pendingChildParentId.value = null
}

function createScreenLabelObject() {
  const id = `screen-label-${Date.now()}`
  const name = getNextObjectName('屏幕文本')
  const component: Component = {
    type: 'screen-label',
    text: name,
    fontSize: 28,
    color: '#ffffff',
    background: true,
    backgroundColor: '#000000',
    fontWeight: 600,
    lineHeight: 1.35,
    textAlign: 'center',
    verticalAlign: 'middle',
    padding: 10,
  }
  const obj = buildScreenObject(id, name, component, { type: 'screen-label' }, {
    x: 0.5,
    y: 0.7,
    width: 0.64,
    height: 0.12,
    zIndex: 30,
    fit: 'contain',
  })
  obj.meta.semanticType = 'screen-label'
  store.upsertObject(obj)
  store.select('object', id)
}

function closeChildTypePicker() {
  childTypePickerOpen.value = false
  pendingChildParentId.value = null
}

function createChildObject(type: MapTool | 'empty') {
  const parentId = pendingChildParentId.value
  childTypePickerOpen.value = false
  if (!parentId) return
  if (type === 'empty') {
    createEmptyObject(parentId)
    pendingChildParentId.value = null
    return
  }
  if (type === 'icon' || type === 'model') {
    pendingPlaceTool.value = type
    pendingAsset.value = null
  } else {
    activeTool.value = type
  }
}

function createEmptyObject(parentId?: string) {
  if (!store.project) {
    console.error('[createEmptyObject] store.project is null, cannot create object')
    return
  }
  const obj = buildNewObject(getNextObjectName('新建对象'), parentId)
  store.upsertObject(obj)
  if (parentId) {
    store.reparentObject(obj.id, parentId)
    const latest = store.findObjectById(store.project.objects, obj.id)
    if (latest) store.upsertObject({ ...latest, follow: { position: false, rotation: false } })
  }
  store.select('object', obj.id)
}

// 点击菜单项，进入对应绘制模式
function startCreateTool(tool: MapTool) {
  if (tool === 'icon' || tool === 'model' || tool === 'image' || tool === 'video') {
    pendingPlaceTool.value = tool
    pendingAsset.value = null
  } else {
    activeTool.value = tool
  }
}

// ─── 预制体 ────────────────────────────────────────────────
const createPrefabTarget = ref<SceneObject | null>(null)
const createPrefabDialogOpen = ref(false)
const prefabPickerOpen = ref(false)
const pendingPrefab = ref<Prefab | null>(null)

const picker = useMapPicker()

function onHierarchyCreatePrefab(objectId: string) {
  const obj = findObjectById(store.project?.objects ?? [], objectId)
  if (!obj) return
  createPrefabTarget.value = obj
  createPrefabDialogOpen.value = true
}

async function onCreatePrefabConfirm(payload: { name: string; prefabType: 'static' | 'dynamic'; group?: string; description?: string }) {
  const obj = createPrefabTarget.value
  if (!obj) return
  createPrefabDialogOpen.value = false
  try {
    const snapshot = snapshotObject(obj, payload.prefabType)
    const requiredAssets = collectAssetIds(obj)
    const created = await createPrefab({
      name: payload.name,
      prefabType: payload.prefabType,
      group: payload.group,
      description: payload.description,
      requiredAssets,
      snapshot,
    })
    stampPrefabMeta(obj, created)
    store.upsertObject({ ...obj })
    alert(`预制体「${payload.name}」已创建`)
  } catch {
    alert('创建预制体失败')
  }
  createPrefabTarget.value = null
}

async function onHierarchyUpdatePrefab(objectId: string) {
  const obj = findObjectById(store.project?.objects ?? [], objectId)
  const prefabId = obj?.meta.prefabId
  if (!obj || !prefabId) return
  if (!confirm(`用当前对象「${obj.name}」覆盖来源预制体「${obj.meta.prefabName ?? prefabId}」？`)) return
  try {
    const source = await fetchPrefab(prefabId)
    const snapshot = snapshotObject(obj, source.prefabType)
    const requiredAssets = collectAssetIds(obj)
    const updated = await updatePrefab(prefabId, {
      snapshot,
      requiredAssets,
      prefabType: source.prefabType,
      name: source.name,
      group: source.group,
      description: source.description,
      thumbnail: source.thumbnail,
    })
    stampPrefabMeta(obj, updated)
    store.upsertObject({ ...obj })
    alert(`预制体「${updated.name}」已更新`)
  } catch {
    alert('更新预制体失败')
  }
}

function onHierarchyDetachPrefab(objectId: string) {
  const obj = findObjectById(store.project?.objects ?? [], objectId)
  if (!obj) return
  if (!confirm(`清除「${obj.name}」及其子对象的预制体来源记录？`)) return
  detachPrefabMeta(obj)
  store.upsertObject({ ...obj })
}

function openPrefabPicker() {
  prefabPickerOpen.value = true
  closeCreateMenu()
}

// 递归给预制体实例化出的对象树补上默认 track
function attachDefaultTracks(obj: SceneObject, hasParent: boolean) {
  if (obj.track?.length) {
    for (const child of obj.children ?? []) attachDefaultTracks(child, true)
    return
  }
  const currentAct = store.project?.acts.find(a =>
    store.currentTime >= a.startTime && store.currentTime < a.startTime + a.duration
  )
  const startTime = store.currentTime
  const duration = currentAct
    ? Math.max(1, currentAct.startTime + currentAct.duration - store.currentTime) || currentAct.duration
    : 10
  const baseTransform = { ...obj.transform }
  obj.track = [{
    id: `track-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    startTime,
    duration,
    baseTransform,
    keyframes: [],
    meta: { actSeq: currentAct?.seq },
  }]
  for (const child of obj.children ?? []) {
    attachDefaultTracks(child, true)
  }
}

async function onPrefabSelected(item: Asset | Prefab) {
  const prefab = item as Prefab
  prefabPickerOpen.value = false
  let full: Prefab
  try {
    full = await fetchPrefab(prefab.id)
  } catch {
    alert('加载预制体失败')
    return
  }

  if (full.prefabType === 'static') {
    const obj = instantiatePrefab(full)
    attachDefaultTracks(obj, false)
    stampPrefabMeta(obj, full)
    store.upsertObject(obj)
    store.select('object', obj.id)
  } else {
    pendingPrefab.value = full
    picker.start((lon, lat) => {
      if (!pendingPrefab.value) return
      const obj = instantiatePrefab(pendingPrefab.value, lon, lat)
      attachDefaultTracks(obj, false)
      stampPrefabMeta(obj, pendingPrefab.value)
      store.upsertObject(obj)
      store.select('object', obj.id)
      pendingPrefab.value = null
    })
  }
}

function stampPrefabMeta(obj: SceneObject, prefab: Prefab) {
  obj.meta = {
    ...obj.meta,
    prefabId: prefab.id,
    prefabName: prefab.name,
    prefabVersion: prefab.updatedAt,
  }
  for (const child of obj.children ?? []) stampPrefabMeta(child, prefab)
}

function detachPrefabMeta(obj: SceneObject) {
  const { prefabId, prefabName, prefabVersion, ...meta } = obj.meta
  obj.meta = meta
  for (const child of obj.children ?? []) detachPrefabMeta(child)
}

function toggleSceneMode() {
  sceneMode.value = sceneMode.value === '3D' ? '2D' : '3D'
  mapAreaRef.value?.toggleSceneMode(sceneMode.value)
}
function toggleTerrain() {
  terrainEnabled.value = !terrainEnabled.value
  mapAreaRef.value?.toggleTerrain(terrainEnabled.value)
}
function resetView() { mapAreaRef.value?.resetView() }

// ─── 显示过滤 ─────────────────────────────────────────────

const hiddenObjectIds = computed(() => {
  const ids = new Set<string>()
  collectHiddenObjectIds(store.project?.objects ?? [], ids)
  return ids
})

const pinnedTimelineObjects = computed(() => {
  const rows: SceneObject[] = []
  collectPinnedTimelineObjects(store.project?.objects ?? [], rows)
  return rows
})

const pinnedObjectIds = computed(() => new Set(pinnedTimelineObjects.value.map(obj => obj.id)))

function collectHiddenObjectIds(objects: SceneObject[], ids: Set<string>) {
  for (const obj of objects) {
    if (obj.hidden) ids.add(obj.id)
    if (obj.children?.length) collectHiddenObjectIds(obj.children, ids)
  }
}

function collectPinnedTimelineObjects(objects: SceneObject[], out: SceneObject[]) {
  for (const obj of objects) {
    if (obj.meta?.pinnedToTimeline) out.push(obj)
    if (obj.children?.length) collectPinnedTimelineObjects(obj.children, out)
  }
}

function toggleHidden(id: string) {
  const obj = store.findObjectById(store.project?.objects ?? [], id)
  if (!obj) return
  obj.hidden = !obj.hidden
  store.markDirty()
}

function togglePinnedTimeline(id: string) {
  const obj = store.findObjectById(store.project?.objects ?? [], id)
  if (!obj) return
  store.upsertObject({
    ...obj,
    meta: {
      ...obj.meta,
      pinnedToTimeline: !obj.meta?.pinnedToTimeline,
    },
  })
}

function handleUpdateGroup(payload: { id: string; group: string }) {
  const obj = store.findObjectById(store.project?.objects ?? [], payload.id)
  if (!obj) return
  store.upsertObject({
    ...obj,
    meta: {
      ...obj.meta,
      group: payload.group || undefined,
    },
  })
}

// 递归过滤掉 hidden 的对象（父隐藏则子也不显示）
function filterHidden(objects: SceneObject[]): SceneObject[] {
  return objects
    .filter(obj => !hiddenObjectIds.value.has(obj.id))
    .map(obj => obj.children?.length
      ? { ...obj, children: filterHidden(obj.children) }
      : obj
    )
}

const displayObjects = computed(() => {
  if (!store.project) return undefined
  const base = showAllObjects.value
    ? store.project.objects
    : filterObjectsAtTime(store.project.objects)
  return hiddenObjectIds.value.size > 0 ? filterHidden(base) : base
})

const displayMapObjects = computed(() => {
  if (!store.project) return undefined
  const filtered = hiddenObjectIds.value.size > 0 ? filterHidden(store.project.objects) : store.project.objects
  return filterMapObjects(filtered)
})

function isObjectVisibleAtTime(obj: SceneObject): boolean {
  // 新关键帧系统：可见性交由渲染层（getObjectStateAtTime）处理，这里始终保留对象
  if (obj.keyframes?.length) return true
  if (!obj.track?.length) return true
  return obj.track.some(n => store.currentTime >= n.startTime && store.currentTime < n.startTime + n.duration)
}

function filterObjectsAtTime(objects: SceneObject[]): SceneObject[] {
  return objects.flatMap((obj) => {
    const children = obj.children?.length ? filterObjectsAtTime(obj.children) : undefined
    if (isObjectVisibleAtTime(obj)) {
      return [{ ...obj, children }]
    }
    if (children?.length) {
      return [{ ...obj, components: [], children }]
    }
    return []
  })
}

function filterMapObjects(objects: SceneObject[]): SceneObject[] {
  return objects
    .filter(obj => obj.space !== 'screen' && obj.space !== 'camera')
    .map(obj => obj.children?.length
      ? { ...obj, children: filterMapObjects(obj.children) }
      : obj
    )
}

// ─── 选中项 ────────────────────────────────────────────────
const selectedAct = computed(() => {
  if (store.selectedType !== 'act' || !store.project) return null
  return store.project.acts.find(a => `act-${a.seq}` === store.selectedId) ?? null
})
// 当前选中相机关键帧到下一帧的最大运动时长
const maxTransitionDuration = computed(() => {
  if (store.selectedType !== 'keyframe' || !selectedKeyframeInfo.value) return undefined
  const { obj, track, kf } = selectedKeyframeInfo.value
  if (!isCameraObject(obj)) return undefined
  const kfs = [...(track.keyframes ?? [])].filter(k => !!k.cameraState).sort((a, b) => a.time - b.time)
  const idx = kfs.indexOf(kf)
  if (idx < 0 || idx >= kfs.length - 1) return undefined
  return +(kfs[idx + 1].time - kfs[idx].time).toFixed(1)
})
const selectedObject = computed(() => {
  if (!store.project) return null
  if (store.selectedType === 'object') {
    return findObjectById(store.project.objects, store.selectedId!) ?? null
  }
  // track 或 keyframe 选中时，也保持对象轨道可见
  if ((store.selectedType === 'track' || store.selectedType === 'keyframe') && store.selectedId) {
    const [objectId] = store.selectedId.split(':')
    return findObjectById(store.project.objects, objectId) ?? null
  }
  return null
})

const timelineSelectedObject = computed(() => {
  if (!store.project) return null
  if (store.selectedType === 'act') {
    return cameraObject.value
      ?? findObjectById(store.project.objects, 'camera-main')
      ?? null
  }
  return selectedObject.value
})

const timelineRootObject = computed(() => {
  if (!store.project || !timelineSelectedObject.value) return null
  const selected = timelineSelectedObject.value
  const parent = findParentAndIndex(store.project.objects, selected.id).parent
  return parent ?? selected
})

// 选中对象是否有父对象（用于 ObjectPanel 显示 follow 开关）
const selectedObjectHasParent = computed(() => {
  if (!store.project || !store.selectedId) return false
  const id = store.selectedType === 'object'
    ? store.selectedId
    : store.selectedId.split(':')[0]
  return findParentAndIndex(store.project.objects, id).parent !== null
})

// track 选中：selectedId 格式为 "{objectId}:{trackId}"
const selectedTrackInfo = computed(() => {
  if (store.selectedType !== 'track' || !store.selectedId || !store.project) return null
  const [objectId, trackId] = store.selectedId.split(':')
  const obj = findObjectById(store.project.objects, objectId)
  if (!obj) return null
  const track = obj.track?.find(n => n.id === trackId)
  if (!track) return null
  return { obj, track }
})

// keyframe 选中：selectedId 格式为 "{objectId}:{trackId}:{index}"
const selectedKeyframeInfo = computed(() => {
  if (store.selectedType !== 'keyframe' || !store.selectedId || !store.project) return null
  // 新关键帧系统用 "objectId::kfId" 格式，跳过
  if (store.selectedId.includes('::')) return null
  const [objectId, trackId, indexStr] = store.selectedId.split(':')
  const obj = findObjectById(store.project.objects, objectId)
  if (!obj) return null
  const track = obj.track?.find(n => n.id === trackId)
  if (!track) return null
  const index = parseInt(indexStr)
  const kf = track.keyframes?.[index]
  if (!kf) return null
  return { obj, track, kf, index }
})

// 新关键帧系统：选中的 ObjectKF
const selectedObjectKeyframeInfo = computed(() => {
  if (store.selectedType !== 'keyframe' || !store.selectedId || !store.project) return null
  if (!store.selectedId.includes('::')) return null
  const [objectId, kfId] = store.selectedId.split('::')
  const obj = findObjectById(store.project.objects, objectId)
  if (!obj) return null
  const kf = obj.keyframes?.find(k => k.id === kfId)
  if (!kf) return null
  return { obj, kf }
})

// 选中关键帧的"下一个位置关键帧"（用于路径驱动）
const kfNextPosKf = computed(() => {
  const info = selectedObjectKeyframeInfo.value
  if (!info?.kf.position) return null
  const posKFs = (info.obj.keyframes ?? [])
    .filter(k => k.position !== undefined)
    .sort((a, b) => a.time - b.time)
  const idx = posKFs.findIndex(k => k.id === info.kf.id)
  return idx >= 0 && idx < posKFs.length - 1 ? posKFs[idx + 1] : null
})

// 路径终点（下一位置关键帧的坐标，供 MapArea 预览虚线使用）
const kfPathEndPoint = computed(() => {
  const next = kfNextPosKf.value
  return next?.position ? { lon: next.position.lon, lat: next.position.lat } : null
})

// 下一关键帧的 incomingPath（= 从选中帧到下一帧的路径配置）
const kfOutgoingPathConfig = computed(() => {
  const next = kfNextPosKf.value
  return next?.position?.incomingPath ?? null
})

// 递归查找（支持 children）
function findObjectById(objects: SceneObject[], id: string): SceneObject | undefined {
  for (const obj of objects) {
    if (obj.id === id) return obj
    if (obj.children) {
      const found = findObjectById(obj.children, id)
      if (found) return found
    }
  }
}

// ─── 相机 ──────────────────────────────────────────────────
const activeCamera = computed(() => {
  const cams = cameraTrack.value
  if (!cams?.length) return null
  const t = store.currentTime
  let active: CameraNode | null = null
  for (const cam of cams) {
    if (cam.startTime <= t) active = cam
    else break
  }
  return active
})
const cameraObject = computed(() => store.project ? findCameraObject(store.project.objects) ?? null : null)
const cameraTrack = computed(() => cameraNodesFromObject(cameraObject.value))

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
function getNextObjectName(prefix: string): string {
  if (!store.project) return `${prefix} 1`
  const allNames: string[] = []
  function collect(objs: SceneObject[]) {
    for (const o of objs) { allNames.push(o.name); if (o.children) collect(o.children) }
  }
  collect(store.project.objects)
  let n = 1
  while (allNames.includes(`${prefix} ${n}`)) n++
  return `${prefix} ${n}`
}

function buildNewObject(name: string, parentId?: string): SceneObject {
  let center = mapAreaRef.value?.getViewportCenter() ?? { lon: 121.47, lat: 31.23 }

  // 如果有父对象，用父对象的坐标
  if (parentId && store.project) {
    const parent = store.findObjectById(store.project.objects, parentId)
    if (parent) {
      center = { lon: parent.transform.lon ?? 0, lat: parent.transform.lat ?? 0 }
    }
  }

  const currentAct = store.project?.acts.find(a =>
    store.currentTime >= a.startTime && store.currentTime < a.startTime + a.duration
  )
  const startTime = store.currentTime
  const duration = currentAct ? (currentAct.startTime + currentAct.duration - store.currentTime) || currentAct.duration : 10
  const baseTransform = { lon: center.lon, lat: center.lat, height: 0 }
  const dur = Math.max(1, duration)
  return {
    id: `obj-${Date.now()}`,
    name,
    transform: baseTransform,
    components: [],
    keyframes: [
      { id: `kf-appear-${Date.now()}`, time: startTime, visible: true, position: { lon: baseTransform.lon, lat: baseTransform.lat, height: baseTransform.height } },
      { id: `kf-disappear-${Date.now()}`, time: startTime + dur, visible: false },
    ],
    follow: { position: true, rotation: true },
    meta: { _origin: 'human' }
  }
}

function onCreateObject(parentId?: string) {
  if (parentId) {
    pendingChildParentId.value = parentId
    childTypePickerOpen.value = true
    return
  }
  if (!store.project) {
    console.error('[onCreateObject] store.project is null, cannot create object')
    return
  }
  createEmptyObject()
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

// 递归查找对象的父级和索引
function findParentAndIndex(objects: SceneObject[], targetId: string, parent: SceneObject | null = null): { parent: SceneObject | null; index: number } {
  for (let i = 0; i < objects.length; i++) {
    if (objects[i].id === targetId) return { parent, index: i }
    if (objects[i].children) {
      const result = findParentAndIndex(objects[i].children!, targetId, objects[i])
      if (result.index >= 0) return result
    }
  }
  return { parent: null, index: -1 }
}

// ─── 保存 ──────────────────────────────────────────────────
async function handleSave() { await store.saveProject() }

// ─── Geo Picker ────────────────────────────────────────────
const { importedItems: geoImportedItems, openPicker: openGeoPicker } = useGeoPicker()
const geoPendingNodeIds = new Set<string>()
type GeoFeature = GeoFeatureCollection['features'][number]

function openGeoPickerFromToolbar() {
  openGeoPicker()
}

watch(
  geoImportedItems,
  (items) => {
    if (!store.project) return
    for (const item of items) {
      if (geoPendingNodeIds.has(item.nodeId)) continue
      const obj = geoItemToSceneObject(item)
      if (!obj) continue
      store.upsertObject(obj)
      store.select('object', obj.id)
      geoPendingNodeIds.add(item.nodeId)
    }
  },
  { deep: true }
)

function extractPolygons(geometry: any): LonLat[][] {
  if (!geometry) return []
  if (geometry.type === 'Polygon') {
    return [(geometry.coordinates[0] as number[][]).map(([lon, lat]) => ({ lon, lat }))]
  }
  if (geometry.type === 'MultiPolygon') {
    return (geometry.coordinates as number[][][][]).map(poly =>
      (poly[0] ?? []).map(([lon, lat]) => ({ lon, lat }))
    ).filter(r => r.length > 0)
  }
  return []
}

function extractLines(geometry: any): LonLat[][] {
  if (!geometry) return []
  if (geometry.type === 'LineString') {
    return [(geometry.coordinates as number[][]).map(([lon, lat]) => ({ lon, lat }))]
  }
  if (geometry.type === 'MultiLineString') {
    return (geometry.coordinates as number[][][]).map(line =>
      line.map(([lon, lat]) => ({ lon, lat }))
    ).filter(l => l.length >= 2)
  }
  return []
}

function isRailGeoItem(item: Pick<ImportedGeoItem, 'kind' | 'subtype' | 'category' | 'name'>): boolean {
  const haystack = `${item.kind} ${item.subtype} ${item.category} ${item.name}`.toLowerCase()
  return /rail|railway|hsr|conventional|铁路|高铁|普铁|铁路线/.test(haystack)
}

function isRiverGeoItem(item: Pick<ImportedGeoItem, 'kind' | 'subtype' | 'category' | 'name'>): boolean {
  const haystack = `${item.kind} ${item.subtype} ${item.category} ${item.name}`.toLowerCase()
  return /river|water|hydro|lake|河|江|水系|湖/.test(haystack)
}

function geoFeatureCode(feature: GeoFeature): string | undefined {
  const props = feature.properties ?? {}
  const code = props.code ?? props.adcode ?? props.ADM0_A3 ?? props.ISO_A3 ?? props.iso_a3
  return code === undefined || code === null ? undefined : String(code).toUpperCase()
}

function filterGeoFeaturesByCode(features: GeoFeature[], featureCode?: string | number): GeoFeature[] {
  if (featureCode === undefined || featureCode === null) return features
  const code = String(featureCode).toUpperCase()
  const filtered = features.filter((feature) => geoFeatureCode(feature) === code)
  return filtered.length > 0 ? filtered : features
}

function geoItemToSceneObject(item: ImportedGeoItem): SceneObject | null {
  const features = filterGeoFeaturesByCode(item.previewGeojson.features ?? [], item.featureCode)
  const { actSeq, startTime, duration } = getCurrentActInfo()

  const isPolygon = item.category === 'admin' || item.category === 'maritime' || item.kind === 'lake'
  const now = Date.now()
  const isRail = isRailGeoItem(item)
  const density = Math.max(0.05, Math.min(1, isRail ? 0.22 : item.featureCount > 20000 ? 0.3 : item.featureCount > 5000 ? 0.5 : 0.8))

  if (isPolygon) {
    const polygons = features.flatMap((f: GeoFeature) => extractPolygons(f.geometry))
    if (!polygons.length) return null
    const isWater = item.kind === 'lake' || item.category === 'maritime'
    const color = isWater ? '#58b8ff' : '#4488ff'
    const centerLon = polygons[0].reduce((s: number, p: LonLat) => s + p.lon, 0) / polygons[0].length
    const centerLat = polygons[0].reduce((s: number, p: LonLat) => s + p.lat, 0) / polygons[0].length
    const transform = { lon: centerLon, lat: centerLat, height: 0 }
    const components: Component[] = polygons.map((pts: LonLat[]) => {
      const sourcePoints = pts
      const points = simplifyGeoPoints(sourcePoints, density)
      return {
        type: 'polygon' as const,
        points,
        geoSourcePoints: sourcePoints,
        geoDensity: density,
        geoPreset: isWater ? 'river' : 'boundary',
        fillColor: color,
        fillOpacity: isWater ? 0.22 : 0.15,
        strokeColor: color,
        strokeWidth: 1.5,
      }
    })
    return {
      id: `geo-${item.nodeId}-${now}`,
      name: item.name,
      transform,
      style: { color, opacity: 1 },
      components,
      keyframes: [
        { id: `kf-appear-${now}`, time: startTime, visible: true, position: { lon: transform.lon ?? 0, lat: transform.lat ?? 0, height: transform.height } },
        { id: `kf-disappear-${now}`, time: startTime + duration, visible: false },
      ],
      meta: {
        _origin: 'human',
        semanticType: item.kind,
        purpose: 'geo',
        geo: {
          sourceName: item.name,
          category: item.category,
          kind: item.kind,
          subtype: item.subtype,
          nodeId: item.nodeId,
          fullRef: item.fullRef,
          featureCode: item.featureCode,
          originalPointCount: polygons.reduce((sum, pts) => sum + pts.length, 0),
          density,
          preset: isWater ? 'river' : 'boundary',
          lockedType: item.kind,
        },
      },
    }
  }

  // Line → one component per LineString segment. MultiLineString data should not be collapsed.
  const lines = features.flatMap((f: GeoFeature) => extractLines(f.geometry))
  if (!lines.length) return null
  const validLines = lines.filter((l: LonLat[]) => l.length >= 2)
  if (!validLines.length) return null

  const transform = item.bbox
    ? { lon: (item.bbox[0] + item.bbox[2]) / 2, lat: (item.bbox[1] + item.bbox[3]) / 2, height: 0 }
    : { lon: validLines[0][0].lon, lat: validLines[0][0].lat, height: 0 }
  const isRiver = isRiverGeoItem(item)
  const color = isRiver ? '#58b8ff' : isRail ? '#888888' : '#d7a11d'
  const compType: 'line' | 'railway' = isRail ? 'railway' : 'line'

  const components: Component[] = validLines.map((points: LonLat[]) => {
    const sourcePoints = points
    const simplified = simplifyGeoPoints(sourcePoints, density)
    const comp = {
      type: compType,
      points: simplified,
      geoSourcePoints: sourcePoints,
      geoDensity: density,
      geoPreset: isRail ? 'railway' : isRiver ? 'river' : 'road',
      width: isRail ? 4 : isRiver ? 2.5 : 3,
      color: isRail ? '#111111' : color,
      secondaryColor: isRail ? '#f5f5f5' : undefined,
      outlineColor: isRail ? '#111111' : undefined,
      outlineWidth: isRail ? 1.25 : undefined,
      dashLength: isRail ? 18 : undefined,
      railPattern: isRail ? 'alternating' : undefined,
      patternLength: isRail ? 18 : undefined,
      railGauge: isRail ? 18 : undefined,
      railAlternatingWidth: isRail ? 4.8 : undefined,
      railAlternatingLength: isRail ? 18 : undefined,
      sleeperColor: isRail ? '#111111' : undefined,
      sleeperWidth: isRail ? 2.2 : undefined,
      sleeperLength: isRail ? 18 : undefined,
    } as Component
    return isRail ? normalizeRailwayComponent({ ...comp, ...RAILWAY_STYLE_DEFAULTS } as Component) : comp
  })

  return {
    id: `geo-${item.nodeId}-${now}`,
    name: item.name,
    transform,
    style: { color, opacity: 1 },
    components,
    keyframes: [
      { id: `kf-appear-${now}`, time: startTime, visible: true, position: { lon: transform.lon ?? 0, lat: transform.lat ?? 0, height: transform.height } },
      { id: `kf-disappear-${now}`, time: startTime + duration, visible: false },
    ],
    meta: {
      _origin: 'human',
      semanticType: item.kind,
      purpose: 'geo',
      geo: {
        sourceName: item.name,
        category: item.category,
        kind: item.kind,
        subtype: item.subtype,
        nodeId: item.nodeId,
        fullRef: item.fullRef,
        featureCode: item.featureCode,
        originalPointCount: validLines.reduce((sum, pts) => sum + pts.length, 0),
        density,
        preset: isRail ? 'railway' : isRiver ? 'river' : 'road',
        lockedType: item.kind,
      },
    },
  }
}

async function hydrateSavedGeoObjects() {
  if (!store.project) return
  const geoObjects: SceneObject[] = []
  function collect(objects: SceneObject[]) {
    for (const obj of objects) {
      if (obj.meta.geo?.fullRef && !obj.components?.some((comp: any) => Array.isArray(comp.points) && comp.points.length > 0)) {
        geoObjects.push(obj)
      }
      if (obj.children) collect(obj.children)
    }
  }
  collect(store.project.objects)

  for (const obj of geoObjects) {
    const geo = obj.meta.geo
    if (!geo?.fullRef) continue
    try {
      const res = await fetch(`${useGeoPicker().GEO_BASE_URL}/geo/output/${geo.fullRef}`)
      if (!res.ok) continue
      const previewGeojson = await res.json()
      const lockedKind = (geo as any).lockedType ?? geo.kind ?? geo.preset ?? 'road'
      const hydrated = geoItemToSceneObject({
        nodeId: geo.nodeId ?? obj.id,
        name: geo.sourceName ?? obj.name,
        category: geo.category ?? 'transport',
        kind: lockedKind,
        subtype: geo.subtype ?? geo.preset ?? lockedKind,
        featureCount: geo.originalPointCount ?? 0,
        previewGeojson,
        fullRef: geo.fullRef,
        featureCode: geo.featureCode,
      })
      if (!hydrated) continue
      const preset = geo.preset
      const density = geo.density
      const components = hydrated.components?.map((comp: any) => {
        const existing = obj.components?.find((current: any) => current.type === comp.type || current.geoPreset === comp.geoPreset) as any
        const sourcePoints = comp.geoSourcePoints ?? comp.points ?? []
        const preset = geo.preset ?? comp.geoPreset
        const nextType = preset === 'railway' && comp.type !== 'polygon' ? 'railway' : comp.type
        const railwayFallback = preset === 'railway' ? RAILWAY_STYLE_DEFAULTS : {}
        return normalizeRailwayComponent({
          ...railwayFallback,
          ...comp,
          ...existing,
          type: nextType,
          points: simplifyGeoPoints(sourcePoints, density ?? comp.geoDensity ?? 0.5),
          geoDensity: density ?? comp.geoDensity,
          geoPreset: preset,
          geoSourcePoints: sourcePoints,
        } as Component)
      })
      store.upsertObject({
        ...obj,
        transform: obj.transform,
        style: obj.style ?? hydrated.style,
        components,
        meta: {
          ...obj.meta,
          geo: {
            ...hydrated.meta.geo,
            ...geo,
          },
        },
      })
    } catch (error) {
      console.warn('[geo] failed to hydrate geo object', obj.id, error)
    }
  }
  store.isDirty = false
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

const displayScreenObjects = computed(() => filterScreenObjects(displayObjects.value ?? []))

function filterScreenObjects(objects: SceneObject[]): SceneObject[] {
  return objects
    .filter(obj => obj.space === 'screen')
    .map(obj => obj.children?.length
      ? { ...obj, children: filterScreenObjects(obj.children) }
      : obj
    )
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

// 辅助：获取当前幕信息
function getCurrentActInfo() {
  const currentAct = store.project?.acts.find(a =>
    store.currentTime >= a.startTime && store.currentTime < a.startTime + a.duration
  )
  return {
    actSeq:    currentAct?.seq ?? 1,
    startTime: store.currentTime,
    duration:  currentAct ? Math.max(1, currentAct.startTime + currentAct.duration - store.currentTime) : 10,
  }
}

// 辅助：构建带 track 的新对象
function buildObjectWithComponents(
  id: string,
  name: string,
  transform: { lon: number; lat: number; height: number },
  components: Component[],
  style?: { color: string; opacity: number }
): SceneObject {
  const { startTime, duration } = getCurrentActInfo()
  const now = Date.now()
  return {
    id,
    name,
    space: 'map',
    transform,
    style,
    components,
    keyframes: [
      { id: `kf-appear-${now}`, time: startTime, visible: true, position: { lon: transform.lon, lat: transform.lat, height: transform.height } },
      { id: `kf-disappear-${now}`, time: startTime + duration, visible: false },
    ],
    meta: { _origin: 'human' }
  }
}

function buildScreenObject(
  id: string,
  name: string,
  component: Component,
  asset: { type: string },
  screenLayout: { x: number; y: number; width: number; height: number; zIndex?: number; fit?: 'cover' | 'contain' | 'fill' }
): SceneObject {
  const { actSeq, startTime, duration } = getCurrentActInfo()
  const screenLayouts = selectedOutputRatio.value
    ? { [selectedOutputRatio.value]: screenLayout }
    : undefined
  return {
    id,
    name,
    space: 'screen',
    screenLayout,
    ...(screenLayouts ? { screenLayouts } : {}),
    transform: { height: 0 },
    components: [component],
    track: [{
      id: `track-${Date.now()}`,
      startTime,
      duration,
      baseTransform: { height: 0 },
      baseScreenLayout: screenLayout,
      keyframes: [],
      meta: { actSeq },
    }],
    meta: { _origin: 'human', semanticType: asset.type }
  }
}

// 单点放置（circle / label / icon / model / rings）
function onPlaceSinglePoint(lon: number, lat: number) {
  const tool = activeTool.value
  let name = getNextObjectName(toolDefaultName(tool))
  const id   = `${tool}-${Date.now()}`
  const transform = { lon, lat, height: 0 }
  let components: Component[] = []
  let style: { color: string; opacity: number } | undefined

  if (tool === 'circle') {
    style = { color: '#e84040', opacity: 0.3 }
    components = [
      { type: 'circle', radius: 50000 },
      { type: 'label', text: name, fontSize: 14, offset: { x: 0, y: -30 } }
    ]
  } else if (tool === 'rings') {
    style = { color: '#e84040', opacity: 0.8 }
    components = [{ type: 'rings', radii: [30000, 60000, 90000] }]
  } else if (tool === 'label') {
    components = [{ type: 'label', text: name, fontSize: 16, offset: { x: 0, y: 0 } }]
  } else if (tool === 'icon') {
    const assetId = pendingAsset.value?.id ?? ''
    if (pendingAsset.value?.name) name = pendingAsset.value.name
    components = [
      { type: 'icon', assetId, width: 32, height: 32 },
      { type: 'label', text: name, fontSize: 12, offset: { x: 0, y: 20 } }
    ]
    pendingAsset.value = null
  } else if (tool === 'model') {
    const assetId = pendingAsset.value?.id ?? ''
    if (pendingAsset.value?.name) name = pendingAsset.value.name
    const asset = pendingAsset.value as any
    components = [
      {
        type: 'model',
        assetId,
        scale: asset?.scale ?? 1,
        rotationX: asset?.rotationX ?? 0,
        rotationY: asset?.rotationY ?? asset?.rotation ?? 0,
        rotationZ: asset?.rotationZ ?? 0,
        offsetX: asset?.offsetX ?? 0,
        offsetY: asset?.offsetY ?? 0,
        offsetZ: asset?.offsetZ ?? 0,
      },
      { type: 'label', text: name, fontSize: 12, offset: { x: 0, y: 20 } }
    ]
    pendingAsset.value = null
  } else if (tool === 'trapezoid') {
    style = { color: '#4488ff', opacity: 0.3 }
    components = [{ type: 'polygon', points: [], shape: 'trapezoid', size: 60000, depth: 30000, topRatio: 0.5, heading: 0 }]
  } else if (tool === 'triangle') {
    style = { color: '#4488ff', opacity: 0.3 }
    components = [{ type: 'polygon', points: [], shape: 'triangle', size: 60000, depth: 40000, heading: 0 }]
  } else if (tool === 'rectangle') {
    style = { color: '#4488ff', opacity: 0.3 }
    components = [{ type: 'polygon', points: [], shape: 'rectangle', size: 60000, depth: 30000, heading: 0 }]
  }

  const obj = buildObjectWithComponents(id, name, transform, components, style)
  store.upsertObject(obj)
  attachPendingChild(id)
  store.select('object', id)
  activeTool.value = 'select'
}

// 多点放置（polygon / line / railway / blockade）
function onPlaceMultiPoint(points: { lon: number; lat: number }[]) {
  const tool = activeTool.value
  const name = getNextObjectName(toolDefaultName(tool))
  const id   = `${tool}-${Date.now()}`

  let transform: { lon: number; lat: number; height: number }
  let components: Component[] = []
  let style: { color: string; opacity: number } | undefined

  if (tool === 'polygon') {
    const centerLon = points.reduce((s, p) => s + p.lon, 0) / points.length
    const centerLat = points.reduce((s, p) => s + p.lat, 0) / points.length
    transform = { lon: centerLon, lat: centerLat, height: 0 }
    style = { color: '#4488ff', opacity: 0.25 }
    components = [
      { type: 'polygon', points, },
      { type: 'label', text: name, fontSize: 14, offset: { x: 0, y: 0 } }
    ]
  } else if (tool === 'line') {
    transform = { lon: points[0].lon, lat: points[0].lat, height: 0 }
    style = { color: '#ff8200', opacity: 1 }
    components = [
      { type: 'line', points, width: 3 },
      { type: 'label', text: name, fontSize: 14, offset: { x: 0, y: -20 } }
    ]
  } else if (tool === 'railway') {
    transform = { lon: points[0].lon, lat: points[0].lat, height: 0 }
    style = { color: '#888888', opacity: 1 }
    components = [{ type: 'railway', points, width: 3 }]
  } else if (tool === 'blockade') {
    transform = { lon: points[0].lon, lat: points[0].lat, height: 0 }
    style = { color: '#e74c3c', opacity: 1 }
    components = [{
      type: 'blockade',
      points,
      width: 2,
      blockadePattern: 'half-sleeper',
      blockadeSide: 'right',
      patternLength: 8,
      sleeperColor: '#111111',
      sleeperWidth: 2.2,
      sleeperLength: 12,
      outlineColor: '#111111',
    }]
  } else if (tool === 'tactical-trend') {
    transform = { lon: points[0].lon, lat: points[0].lat, height: 0 }
    style = { color: '#e84040', opacity: 1 }
    components = [{ type: 'tactical', style: 'trend', color: '#e84040', points }]
  } else if (tool === 'kf-path') {
    // 路径绘制完成：把点存入下一关键帧的 incomingPath
    const next = kfNextPosKf.value
    const info = selectedObjectKeyframeInfo.value
    if (next?.position && info) {
      const existing = next.position.incomingPath ?? { points: [] }
      store.updateObjectKeyframe(info.obj.id, next.id, {
        position: { ...next.position, incomingPath: { ...existing, points } }
      })
    }
    activeTool.value = 'select'
    return
  } else {
    return
  }

  const obj = buildObjectWithComponents(id, name, transform!, components, style)
  store.upsertObject(obj)
  attachPendingChild(id)
  store.select('object', id)
  activeTool.value = 'select'
}

function toolDefaultName(tool: MapTool): string {
  const map: Record<string, string> = {
    circle: '圆形', rings: '同心圆', polygon: '多边形',
    trapezoid: '梯形', triangle: '三角形', rectangle: '矩形',
    line: '线条', railway: '铁路线', blockade: '封锁线',
    label: '标注', icon: '图标', model: '模型',
    'tactical-trend': '趋势箭头',
  }
  return map[tool] ?? '新建对象'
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
