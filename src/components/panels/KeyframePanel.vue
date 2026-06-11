<template>
  <div class="keyframe-panel">
    <div class="panel-header">
      <h3>关键帧</h3>
      <span class="obj-name">{{ object.name }}</span>
    </div>

    <div class="kf-time-row">
      <label>时间（相对块起点）</label>
      <input type="number" :value="keyframe.time" step="0.1" min="0"
        @change="emit('update', { time: parseFloat(($event.target as HTMLInputElement).value) })" />
      <span class="unit">秒</span>
    </div>

    <div v-if="!isCamera" class="kf-easing-row">
      <label>缓动</label>
      <select :value="keyframe.easing || 'linear'" @change="emit('update', { easing: ($event.target as HTMLSelectElement).value as EasingType })">
        <option value="linear">linear</option>
        <option value="ease-in">ease-in</option>
        <option value="ease-out">ease-out</option>
        <option value="ease-in-out">ease-in-out</option>
        <option value="step">step</option>
      </select>
    </div>

    <template v-if="isCamera">
      <div class="section-title">
        相机
        <button class="btn-pick" @click="emit('capture-camera')" title="捕获当前地图视角">📷</button>
      </div>
      <div class="prop-grid">
        <div class="prop-row" :class="{ active: hasCameraDiff('position', 'lon') }">
          <label>经度</label>
          <input type="number" :value="cameraState.position.lon" step="0.001"
            @change="updateCameraPosition('lon', ($event.target as HTMLInputElement).value)" />
        </div>
        <div class="prop-row" :class="{ active: hasCameraDiff('position', 'lat') }">
          <label>纬度</label>
          <input type="number" :value="cameraState.position.lat" step="0.001"
            @change="updateCameraPosition('lat', ($event.target as HTMLInputElement).value)" />
        </div>
        <div class="prop-row" :class="{ active: hasCameraDiff('position', 'height') }">
          <label>高度</label>
          <input type="number" :value="cameraState.position.height" step="1000"
            @change="updateCameraPosition('height', ($event.target as HTMLInputElement).value)" />
          <span class="unit">米</span>
        </div>
        <div class="prop-row" :class="{ active: hasCameraDiff('orientation', 'heading') }">
          <label>航向</label>
          <input type="number" :value="cameraState.orientation.heading" step="1"
            @change="updateCameraOrientation('heading', ($event.target as HTMLInputElement).value)" />
          <span class="unit">度</span>
        </div>
        <div class="prop-row" :class="{ active: hasCameraDiff('orientation', 'pitch') }">
          <label>俯仰</label>
          <input type="number" :value="cameraState.orientation.pitch" step="1"
            @change="updateCameraOrientation('pitch', ($event.target as HTMLInputElement).value)" />
          <span class="unit">度</span>
        </div>
        <div class="prop-row" :class="{ active: hasCameraDiff('orientation', 'roll') }">
          <label>翻滚</label>
          <input type="number" :value="cameraState.orientation.roll" step="1"
            @change="updateCameraOrientation('roll', ($event.target as HTMLInputElement).value)" />
          <span class="unit">度</span>
        </div>
      </div>

      <!-- 从本帧飞到下一帧的方式 -->
      <div class="section-title">到下一帧</div>
      <div class="prop-grid">
        <div class="prop-row">
          <label>类型</label>
          <select :value="cameraState.transition?.type || 'cut'"
            @change="updateTransition('type', ($event.target as HTMLSelectElement).value)">
            <option value="cut">切换</option>
            <option value="fly">飞行</option>
          </select>
        </div>
        <template v-if="cameraState.transition?.type === 'fly'">
          <div class="prop-row">
            <label>飞行模式</label>
            <select :value="cameraState.transition?.flyMode || 'direct'"
              @change="updateTransition('flyMode', ($event.target as HTMLSelectElement).value)">
              <option value="direct">直线</option>
              <option value="arc">弧线</option>
              <option value="orbit">环绕</option>
              <option value="zoom-out-in">拉远推近</option>
              <option value="dive">俯冲</option>
            </select>
          </div>
          <div class="prop-row">
            <label>运动缓动</label>
            <select :value="cameraState.transition?.easing || 'linear'"
              @change="updateTransition('easing', ($event.target as HTMLSelectElement).value)">
              <option value="linear">匀速</option>
              <option value="ease-in">渐入</option>
              <option value="ease-out">渐出</option>
              <option value="ease-in-out">渐入渐出</option>
            </select>
          </div>
          <div class="prop-row">
            <label>时长</label>
            <input type="number" :value="cameraState.transition?.duration ?? 2"
              :max="maxTransitionDuration" min="0.5" step="0.5"
              @change="updateTransition('duration', Math.min(parseFloat(($event.target as HTMLInputElement).value), maxTransitionDuration ?? Infinity))" />
            <span class="unit">秒</span>
          </div>
          <div v-if="maxTransitionDuration !== undefined" class="prop-hint">
            上限 {{ maxTransitionDuration }}s（从本帧起点开始）
          </div>
        </template>
      </div>
    </template>

    <template v-else-if="motionPosition">
      <div class="section-title">位置</div>
      <div class="prop-hint">
        当前轨道使用运动路径，位置由 motion 决定；关键帧位置和相对偏移不参与计算。
      </div>
    </template>

    <!-- 绝对位置（无父对象 或 follow.position=false，且无 motion） -->
    <template v-else-if="!followPosition">
      <div class="section-title">
        绝对位置
        <button class="btn-pick" :class="{ active: picker.isActive.value }" @click="pickPosition" title="在地图上选点">📍</button>
      </div>
      <div class="prop-grid">
        <div class="prop-row" :class="{ active: hasDiff('transform', 'lon') }">
          <label>经度</label>
          <input type="number" :value="keyframe.transform?.lon ?? baseTransform.lon ?? ''" step="0.001" placeholder="继承"
            @change="updateTransform('lon', ($event.target as HTMLInputElement).value)" />
        </div>
        <div class="prop-row" :class="{ active: hasDiff('transform', 'lat') }">
          <label>纬度</label>
          <input type="number" :value="keyframe.transform?.lat ?? baseTransform.lat ?? ''" step="0.001" placeholder="继承"
            @change="updateTransform('lat', ($event.target as HTMLInputElement).value)" />
        </div>
        <div class="prop-row" :class="{ active: hasDiff('transform', 'height') }">
          <label>高度</label>
          <input type="number" :value="keyframe.transform?.height ?? baseTransform.height ?? 0" step="100"
            @change="updateTransform('height', ($event.target as HTMLInputElement).value)" />
          <span class="unit">米</span>
        </div>
        <div class="prop-row" :class="{ active: hasDiff('transform', 'scale') }">
          <label>缩放</label>
          <input type="number" :value="keyframe.transform?.scale ?? baseTransform.scale ?? 1" step="0.1"
            @change="updateTransform('scale', ($event.target as HTMLInputElement).value)" />
        </div>
        <div class="prop-row" :class="{ active: hasDiff('transform', 'rotation') }">
          <label>旋转</label>
          <input type="number" :value="keyframe.transform?.rotation ?? baseTransform.rotation ?? 0" step="5"
            @change="updateTransform('rotation', ($event.target as HTMLInputElement).value)" />
          <span class="unit">度</span>
        </div>
      </div>
    </template>

    <!-- 相对偏移（有父对象 且 follow.position=true） -->
    <template v-else>
      <div class="section-title">
        相对偏移（跟随父对象）
        <button class="btn-pick" :class="{ active: picker.isActive.value }" @click="pickOffset" title="在地图上选点（相对父对象）">📍</button>
      </div>
      <div class="prop-grid">
        <div class="prop-row" :class="{ active: keyframe.offset?.lon !== undefined }">
          <label>经度偏移</label>
          <input type="number" :value="keyframe.offset?.lon ?? 0" step="0.001"
            @change="updateOffset('lon', ($event.target as HTMLInputElement).value)" />
          <span class="unit">度</span>
        </div>
        <div class="prop-row" :class="{ active: keyframe.offset?.lat !== undefined }">
          <label>纬度偏移</label>
          <input type="number" :value="keyframe.offset?.lat ?? 0" step="0.001"
            @change="updateOffset('lat', ($event.target as HTMLInputElement).value)" />
          <span class="unit">度</span>
        </div>
        <div class="prop-row" :class="{ active: keyframe.offset?.rotation !== undefined }">
          <label>旋转偏移</label>
          <input type="number" :value="keyframe.offset?.rotation ?? 0" step="5"
            @change="updateOffset('rotation', ($event.target as HTMLInputElement).value)" />
          <span class="unit">度</span>
        </div>
      </div>
      <!-- 旋转（绝对，follow.rotation=false 时才有意义，但统一显示） -->
      <div class="section-title">绝对旋转 / 缩放</div>
      <div class="prop-grid">
        <div class="prop-row" :class="{ active: hasDiff('transform', 'rotation') }">
          <label>旋转</label>
          <input type="number" :value="keyframe.transform?.rotation ?? baseTransform.rotation ?? 0" step="5"
            @change="updateTransform('rotation', ($event.target as HTMLInputElement).value)" />
          <span class="unit">度</span>
        </div>
        <div class="prop-row" :class="{ active: hasDiff('transform', 'scale') }">
          <label>缩放</label>
          <input type="number" :value="keyframe.transform?.scale ?? baseTransform.scale ?? 1" step="0.1"
            @change="updateTransform('scale', ($event.target as HTMLInputElement).value)" />
        </div>
      </div>
    </template>

    <template v-if="!isCamera">
      <!-- Style -->
      <div class="section-title">样式</div>
      <div class="prop-grid">
        <div class="prop-row prop-row-color" :class="{ active: hasDiff('style', 'color') }">
          <label>颜色</label>
          <input type="color" :value="keyframe.style?.color || baseStyle.color || '#ffffff'"
            @input="updateStyle('color', ($event.target as HTMLInputElement).value)" />
        </div>
        <div class="prop-row" :class="{ active: hasDiff('style', 'opacity') }">
          <label>透明度</label>
          <input type="number" :value="keyframe.style?.opacity ?? baseStyle.opacity ?? 1" step="0.1" min="0" max="1"
            @change="updateStyle('opacity', ($event.target as HTMLInputElement).value)" />
        </div>
      </div>

      <!-- ComponentProps -->
      <div class="section-title">组件属性</div>
      <div class="prop-grid">
        <div class="prop-row" :class="{ active: hasDiff('componentProps', 'radius') }">
          <label>半径</label>
          <input type="number" :value="keyframe.componentProps?.radius ?? ''" step="100" placeholder="继承"
            @change="updateComp('radius', ($event.target as HTMLInputElement).value)" />
          <span class="unit">米</span>
        </div>
        <div class="prop-row" :class="{ active: hasDiff('componentProps', 'drawProgress') }">
          <label>绘制进度</label>
          <input type="number" :value="drawProgressInputValue" step="5" min="0" max="100" placeholder="继承"
            @change="updateDrawProgress(($event.target as HTMLInputElement).value)" />
          <span class="unit">%</span>
        </div>
        <div class="prop-row" :class="{ active: hasDiff('componentProps', 'labelText') }">
          <label>文本内容</label>
          <textarea :value="keyframe.componentProps?.text ?? keyframe.componentProps?.labelText ?? ''" rows="2" placeholder="继承"
            @change="updateComp('text', ($event.target as HTMLTextAreaElement).value)" />
        </div>
        <div class="prop-row" :class="{ active: hasDiff('componentProps', 'fontSize') }">
          <label>字号</label>
          <input type="number" :value="keyframe.componentProps?.fontSize ?? ''" step="1" placeholder="继承"
            @change="updateComp('fontSize', ($event.target as HTMLInputElement).value)" />
          <span class="unit">px</span>
        </div>
        <div class="prop-row" :class="{ active: hasDiff('componentProps', 'color') }">
          <label>文字颜色</label>
          <input type="color" :value="keyframe.componentProps?.color ?? '#ffffff'"
            @input="updateComp('color', ($event.target as HTMLInputElement).value)" />
        </div>
        <div class="prop-row" :class="{ active: hasLayoutDiff('x') }">
          <label>屏幕 X</label>
          <input type="number" :value="keyframe.componentProps?.screenLayout?.x ?? ''" step="0.01" min="0" max="1" placeholder="继承"
            @change="updateScreenLayout('x', ($event.target as HTMLInputElement).value)" />
        </div>
        <div class="prop-row" :class="{ active: hasLayoutDiff('y') }">
          <label>屏幕 Y</label>
          <input type="number" :value="keyframe.componentProps?.screenLayout?.y ?? ''" step="0.01" min="0" max="1" placeholder="继承"
            @change="updateScreenLayout('y', ($event.target as HTMLInputElement).value)" />
        </div>
        <div class="prop-row" :class="{ active: hasLayoutDiff('width') }">
          <label>屏幕宽</label>
          <input type="number" :value="keyframe.componentProps?.screenLayout?.width ?? ''" step="0.01" min="0.01" max="1" placeholder="继承"
            @change="updateScreenLayout('width', ($event.target as HTMLInputElement).value)" />
        </div>
        <div class="prop-row" :class="{ active: hasLayoutDiff('height') }">
          <label>屏幕高</label>
          <input type="number" :value="keyframe.componentProps?.screenLayout?.height ?? ''" step="0.01" min="0.01" max="1" placeholder="继承"
            @change="updateScreenLayout('height', ($event.target as HTMLInputElement).value)" />
        </div>
      </div>
    </template>

    <div class="panel-actions">
      <button class="btn-danger" @click="emit('delete')">删除关键帧</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Keyframe, SceneObject, EasingType, Transform, Style, CameraState } from '../../types/project'
import { useMapPicker } from '../../composables/useMapPicker'

const props = defineProps<{
  keyframe:  Keyframe
  object:    SceneObject
  hasParent?: boolean
  hasMotion?: boolean
  maxTransitionDuration?: number
}>()

const emit = defineEmits<{
  update: [patch: Partial<Keyframe>]
  delete: []
  'capture-camera': []
  'pick-offset': [payload: { lon: number; lat: number }]
}>()

const picker = useMapPicker()

const baseTransform = computed<Transform>(() => props.object.transform ?? {})
const baseStyle = computed<Style>(() => props.object.style ?? {})
const isCamera = computed(() => props.object.space === 'camera' || props.object.components?.some(c => c.type === 'camera'))
const cameraState = computed<CameraState>(() => ({
  position: {
    lon: props.keyframe.cameraState?.position?.lon ?? props.object.transform.lon ?? 121.47,
    lat: props.keyframe.cameraState?.position?.lat ?? props.object.transform.lat ?? 31.23,
    height: props.keyframe.cameraState?.position?.height ?? props.object.transform.height ?? 1200000,
  },
  orientation: {
    heading: props.keyframe.cameraState?.orientation?.heading ?? props.object.transform.rotation ?? 0,
    pitch: props.keyframe.cameraState?.orientation?.pitch ?? -60,
    roll: props.keyframe.cameraState?.orientation?.roll ?? 0,
  },
  transition: props.keyframe.cameraState?.transition,
}))

// follow.position=true 且有父对象时，位置用 offset 编辑
const followPosition = computed(() =>
  props.hasParent && props.object.follow?.position !== false
)
const motionPosition = computed(() => !followPosition.value && !!props.hasMotion)
const drawProgressInputValue = computed(() => {
  const value = props.keyframe.componentProps?.drawProgress
  if (value === undefined || value === null || !Number.isFinite(value)) return ''
  const percent = value <= 1 ? value * 100 : value
  return Number(percent.toFixed(2))
})

function hasDiff(category: 'transform' | 'style' | 'componentProps', key: string): boolean {
  const kfVal = (props.keyframe[category] as any)?.[key]
  return kfVal !== undefined && kfVal !== null
}

function hasLayoutDiff(key: string): boolean {
  const kfVal = props.keyframe.componentProps?.screenLayout?.[key as keyof typeof props.keyframe.componentProps.screenLayout]
  return kfVal !== undefined && kfVal !== null
}

function hasCameraDiff(group: 'position' | 'orientation', key: string): boolean {
  return (props.keyframe.cameraState?.[group] as any)?.[key] !== undefined
}

function updateTransform(key: string, raw: string) {
  const val = raw === '' ? undefined : parseFloat(raw)
  emit('update', { transform: { ...props.keyframe.transform, [key]: val } })
}

function updateOffset(key: 'lon' | 'lat' | 'rotation', raw: string) {
  const val = raw === '' ? undefined : parseFloat(raw)
  emit('update', { offset: { ...props.keyframe.offset, [key]: val } })
}

function updateStyle(key: string, raw: string) {
  const val = raw === '' ? undefined : key === 'opacity' ? parseFloat(raw) : raw
  emit('update', { style: { ...props.keyframe.style, [key]: val } })
}

function updateCameraPosition(key: 'lon' | 'lat' | 'height', raw: string) {
  const val = raw === '' ? undefined : parseFloat(raw)
  emit('update', {
    cameraState: {
      ...cameraState.value,
      position: { ...cameraState.value.position, [key]: val },
    },
  })
}

function updateCameraOrientation(key: 'heading' | 'pitch' | 'roll', raw: string) {
  const val = raw === '' ? undefined : parseFloat(raw)
  emit('update', {
    cameraState: {
      ...cameraState.value,
      orientation: { ...cameraState.value.orientation, [key]: val },
    },
  })
}

function updateTransition(key: string, value: any) {
  const existing = cameraState.value.transition ?? { type: 'cut' as const }
  const next = { ...existing, [key]: key === 'duration' ? Number(value) : value }
  emit('update', { cameraState: { ...cameraState.value, transition: next as any } })
}

function updateComp(key: string, raw: string) {
  let val: any = raw === '' ? undefined : raw
  if (key === 'radius' || key === 'drawProgress' || key === 'fontSize' || key === 'fontWeight' || key === 'lineHeight') {
    val = raw === '' ? undefined : parseFloat(raw)
  }
  const patch: any = { ...props.keyframe.componentProps, [key]: val }
  if (key === 'text') patch.labelText = val
  emit('update', { componentProps: patch })
}

function updateDrawProgress(raw: string) {
  const parsed = raw === '' ? undefined : parseFloat(raw)
  const val = parsed === undefined || Number.isFinite(parsed) ? parsed : undefined
  const patch: any = { ...props.keyframe.componentProps, drawProgress: val }
  emit('update', { componentProps: patch })
}

function updateScreenLayout(key: 'x' | 'y' | 'width' | 'height' | 'zIndex', raw: string) {
  const val = raw === '' ? undefined : parseFloat(raw)
  emit('update', {
    componentProps: {
      ...props.keyframe.componentProps,
      screenLayout: {
        ...(props.keyframe.componentProps?.screenLayout ?? {}),
        [key]: val,
      },
    },
  })
}

function pickPosition() {
  picker.start((lon, lat) => {
    emit('update', { transform: { ...props.keyframe.transform, lon, lat } })
  }, '点击地图选取关键帧位置')
}

function pickOffset() {
  picker.start((lon, lat) => {
    emit('pick-offset', { lon, lat })
  }, '点击地图选取位置')
}

</script>

<style scoped>
.keyframe-panel {
  padding: 10px 12px;
  overflow-y: auto;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.panel-header {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(255,255,255,0.1);
}
.panel-header h3 { margin: 0; font-size: 13px; color: #fff; font-weight: 500; }
.obj-name { font-size: 11px; color: #888; }

.kf-time-row,
.kf-easing-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.kf-time-row label,
.kf-easing-row label { font-size: 11px; color: #888; min-width: 80px; }
.kf-time-row input,
.kf-easing-row select {
  flex: 1;
  padding: 4px 6px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 3px;
  color: #fff;
  font-size: 12px;
}
.unit { font-size: 11px; color: #555; }

.section-title {
  font-size: 10px;
  color: #666;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.btn-pick {
  padding: 1px 5px;
  background: transparent;
  border: 1px solid rgba(255,255,255,0.15);
  border-radius: 3px;
  cursor: pointer;
  font-size: 11px;
  line-height: 1.4;
  color: #666;
  margin-left: auto;
}
.btn-pick:hover { border-color: #4a9eff; }
.btn-pick.active { border-color: #4a9eff; background: rgba(74,158,255,0.15); }

.prop-grid {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.prop-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 3px;
  background: rgba(255,255,255,0.02);
  transition: background 0.15s;
}
.prop-row.active {
  background: rgba(255,224,102,0.08);
  border-left: 2px solid rgba(255,224,102,0.5);
  padding-left: 4px;
}
.prop-row label {
  font-size: 11px;
  color: #666;
  min-width: 60px;
}
.prop-row.active label { color: #ffe066; }
.prop-row select,
.prop-row input[type="number"],
.prop-row input[type="text"] {
  flex: 1;
  padding: 3px 6px;
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 3px;
  color: #ddd;
  font-size: 11px;
}
.prop-row.active input { border-color: rgba(255,224,102,0.3); }
.prop-row input::placeholder { color: #555; }
.prop-hint {
  font-size: 10px;
  color: #555;
  padding: 2px 6px 4px;
}
.prop-row-color input[type="color"] {
  width: 40px;
  height: 24px;
  padding: 1px;
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 3px;
  cursor: pointer;
}

.panel-actions {
  padding-top: 8px;
  border-top: 1px solid rgba(255,255,255,0.08);
  flex-shrink: 0;
}
.btn-danger {
  width: 100%;
  padding: 6px 12px;
  background: rgba(231,76,60,0.12);
  border: 1px solid rgba(231,76,60,0.25);
  border-radius: 4px;
  color: #e74c3c;
  font-size: 12px;
  cursor: pointer;
}
.btn-danger:hover { background: rgba(231,76,60,0.22); }
</style>
