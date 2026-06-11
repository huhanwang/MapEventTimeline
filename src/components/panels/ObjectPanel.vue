<template>
  <div class="object-panel">
    <div class="panel-header">
      <div class="panel-title">{{ object?.name || '对象' }}</div>
    </div>

    <!-- ─── 基础 ─────────────────────────────────────────── -->
    <div class="section">
      <div class="section-hd" @click="sec.basic = !sec.basic">
        <span class="arrow">{{ sec.basic ? '▾' : '▸' }}</span> 基础
      </div>
      <div v-if="sec.basic" class="section-bd">
        <div class="field-row">
          <label>名称</label>
          <input type="text" :value="object?.name"
            @input="emit('update', { name: ($event.target as HTMLInputElement).value })" />
        </div>
        <template v-if="followPosition">
          <div class="meta-row">位置由父对象位置 + 相对偏移决定。关闭「跟随位置」后可编辑绝对坐标。</div>
        </template>
        <template v-else>
          <div class="field-row">
            <label>经度</label>
            <input type="number" step="0.0001" :value="object?.transform.lon"
              @input="updateTransform('lon', Number(($event.target as HTMLInputElement).value))" />
          </div>
          <div class="field-row">
            <label>纬度</label>
            <input type="number" step="0.0001" :value="object?.transform.lat"
              @input="updateTransform('lat', Number(($event.target as HTMLInputElement).value))" />
          </div>
          <div class="field-row">
            <label></label>
            <button class="btn-pick" :class="{ active: picker.isActive.value }" @click="pickPosition">📍 地图选点</button>
          </div>
        </template>
      </div>
    </div>

    <!-- ─── 屏幕布局 ───────────────────────────────────────── -->
    <div v-if="object?.space === 'screen'" class="section">
      <div class="section-hd" @click="sec.screen = !sec.screen">
        <span class="arrow">{{ sec.screen ? '▾' : '▸' }}</span> 屏幕布局
      </div>
      <div v-if="sec.screen" class="section-bd">
        <div class="field-row">
          <label>中心 X</label>
          <input type="number" min="0" max="1" step="0.01" :value="currentScreenLayout.x"
            @change="updateScreenLayout('x', num($event))" />
        </div>
        <div class="field-row">
          <label>中心 Y</label>
          <input type="number" min="0" max="1" step="0.01" :value="currentScreenLayout.y"
            @change="updateScreenLayout('y', num($event))" />
        </div>
        <div class="field-row">
          <label>宽</label>
          <input type="number" min="0.01" max="1" step="0.01" :value="currentScreenLayout.width"
            @change="updateScreenLayout('width', num($event))" />
        </div>
        <div class="field-row">
          <label>高</label>
          <input type="number" min="0.01" max="1" step="0.01" :value="currentScreenLayout.height"
            @change="updateScreenLayout('height', num($event))" />
        </div>
        <div class="field-row">
          <label>旋转</label>
          <input type="number" step="1" :value="currentScreenLayout.rotation ?? 0"
            @change="updateScreenLayout('rotation', num($event))" />
        </div>
        <div class="field-row">
          <label>层级</label>
          <input type="number" step="1" :value="currentScreenLayout.zIndex ?? 20"
            @change="updateScreenLayout('zIndex', num($event))" />
        </div>
        <div class="field-row">
          <label>适配</label>
          <select :value="currentScreenLayout.fit ?? 'cover'" @change="updateScreenLayout('fit', ($event.target as HTMLSelectElement).value as any)">
            <option value="cover">cover</option>
            <option value="contain">contain</option>
            <option value="fill">fill</option>
          </select>
        </div>
      </div>
    </div>

    <!-- ─── 样式 ─────────────────────────────────────────── -->
    <div class="section">
      <div class="section-hd" @click="sec.style = !sec.style">
        <span class="arrow">{{ sec.style ? '▾' : '▸' }}</span> 样式
      </div>
      <div v-if="sec.style" class="section-bd">
        <div class="field-row">
          <label>颜色</label>
          <ColorPicker :model-value="object?.style?.color"
            @update:model-value="updateStyle('color', $event)" />
        </div>
        <div class="field-row">
          <label>透明度</label>
          <OpacitySlider :model-value="object?.style?.opacity ?? 1"
            @update:model-value="updateStyle('opacity', $event)" />
        </div>
      </div>
    </div>

    <!-- ─── 地理数据 ─────────────────────────────────────────── -->
    <div v-if="geoMeta" class="section">
      <div class="section-hd" @click="sec.geo = !sec.geo">
        <span class="arrow">{{ sec.geo ? '▾' : '▸' }}</span> 地理数据
      </div>
      <div v-if="sec.geo" class="section-bd">
        <div class="meta-row">来源: {{ geoMeta.sourceName }}</div>
        <div class="meta-row">类型: {{ geoMeta.kind }} / {{ geoMeta.subtype }}</div>
        <div class="meta-row">原始点数: {{ geoMeta.originalPointCount ?? 0 }}</div>
        <div class="geo-template-grid">
          <button class="geo-template-btn" :class="{ active: geoPreset === 'road' }" @click="updateGeoPreset('road')">道路</button>
          <button class="geo-template-btn" :class="{ active: geoPreset === 'railway' }" @click="updateGeoPreset('railway')">铁路</button>
          <button class="geo-template-btn" :class="{ active: geoPreset === 'river' }" @click="updateGeoPreset('river')">水系</button>
          <button class="geo-template-btn" :class="{ active: geoPreset === 'boundary' }" @click="updateGeoPreset('boundary')">边界</button>
        </div>
        <div v-if="geoRailwayStyle" class="geo-style-block">
          <div class="field-label-row">铁路整体样式（全部分段）</div>
          <div class="field-row">
            <label>宽度</label>
            <input type="number" min="1" max="20" step="0.5" :value="geoRailwayStyle.width ?? 4"
              @change="updateGeoRailwayStyle({ width: num($event) })" />
          </div>
          <div class="field-row">
            <label>纹理</label>
            <select :value="geoRailwayStyle.railPattern ?? 'alternating'"
              @change="updateGeoRailwayStyle({ railPattern: ($event.target as HTMLSelectElement).value as any })">
              <option value="alternating">黑白交错</option>
              <option value="sleeper">枕轨模式</option>
              <option value="solid">双色实线</option>
            </select>
          </div>
          <div class="field-row">
            <label>外边框</label>
            <input type="number" min="0" max="8" step="0.5" :value="geoRailwayStyle.outlineWidth ?? 1.25"
              @change="updateGeoRailwayStyle({ outlineWidth: num($event) })" />
          </div>
          <div class="field-row">
            <label>黑色</label>
            <ColorPicker :model-value="geoRailwayStyle.color ?? '#111111'"
              @update:model-value="updateGeoRailwayStyle({ color: $event })" />
          </div>
          <div class="field-row">
            <label>轨芯色</label>
            <ColorPicker :model-value="geoRailwayStyle.secondaryColor ?? '#f5f5f5'"
              @update:model-value="updateGeoRailwayStyle({ secondaryColor: $event })" />
          </div>
          <div class="field-row">
            <label>边框色</label>
            <ColorPicker :model-value="geoRailwayStyle.outlineColor ?? '#111111'"
              @update:model-value="updateGeoRailwayStyle({ outlineColor: $event })" />
          </div>
          <template v-if="(geoRailwayStyle.railPattern ?? 'alternating') === 'alternating'">
            <div class="field-row">
              <label>黑段宽</label>
              <input type="number" min="1" max="12" step="0.1" :value="geoRailwayStyle.railAlternatingWidth ?? 4.8"
                @change="updateGeoRailwayStyle({ railAlternatingWidth: num($event) })" />
            </div>
            <div class="field-row">
              <label>黑白长</label>
              <input type="number" min="4" max="60" step="1" :value="geoRailwayStyle.railAlternatingLength ?? geoRailwayStyle.patternLength ?? 18"
                @change="updateGeoRailwayStyle({ railAlternatingLength: num($event), dashLength: num($event) })" />
            </div>
          </template>
          <template v-if="geoRailwayStyle.railPattern === 'sleeper'">
            <div class="field-row">
              <label>枕轨间距</label>
              <input type="number" min="1" max="80" step="1" :value="geoRailwayStyle.patternLength ?? 18"
                @change="updateGeoRailwayStyle({ patternLength: num($event), dashLength: num($event) })" />
            </div>
            <div class="field-row">
              <label>枕轨色</label>
              <ColorPicker :model-value="geoRailwayStyle.sleeperColor ?? '#111111'"
                @update:model-value="updateGeoRailwayStyle({ sleeperColor: $event })" />
            </div>
            <div class="field-row">
              <label>枕轨宽</label>
              <input type="number" min="0.2" max="10" step="0.1" :value="geoRailwayStyle.sleeperWidth ?? 2.2"
                @change="updateGeoRailwayStyle({ sleeperWidth: num($event) })" />
            </div>
            <div class="field-row">
              <label>枕轨长</label>
              <input type="number" min="1" max="80" step="1" :value="geoRailwayStyle.sleeperLength ?? 18"
                @change="updateGeoRailwayStyle({ sleeperLength: num($event) })" />
            </div>
          </template>
        </div>
        <div class="field-row">
          <label>密度</label>
          <input type="range" min="0.05" max="1" step="0.05" :value="geoDensity"
            @input="updateGeoDensity(Number(($event.target as HTMLInputElement).value))" />
        </div>
        <div class="meta-row">当前密度: {{ Math.round(geoDensity * 100) }}%</div>
        <button class="btn-geo-reset" @click="resetGeoDensity">恢复原始精度</button>
      </div>
    </div>

    <!-- ─── 运动 ─────────────────────────────────────────── -->
    <div v-if="hasParent" class="section">
      <div class="section-hd" @click="sec.motion = !sec.motion">
        <span class="arrow">{{ sec.motion ? '▾' : '▸' }}</span> 运动
      </div>
      <div v-if="sec.motion" class="section-bd">
        <div class="field-row">
          <label>跟随位置</label>
          <label class="toggle">
            <input type="checkbox" :checked="object?.follow?.position !== false"
              @change="updateFollow('position', ($event.target as HTMLInputElement).checked)" />
            <span class="toggle-track"></span>
          </label>
        </div>
        <div class="field-row">
          <label>跟随朝向</label>
          <label class="toggle">
            <input type="checkbox" :checked="object?.follow?.rotation !== false"
              @change="updateFollow('rotation', ($event.target as HTMLInputElement).checked)" />
            <span class="toggle-track"></span>
          </label>
        </div>
        <div class="field-row">
          <label>对齐路径</label>
          <label class="toggle">
            <input type="checkbox" :checked="object?.alignToPath ?? false"
              @change="emit('update', { alignToPath: ($event.target as HTMLInputElement).checked })" />
            <span class="toggle-track"></span>
          </label>
        </div>
      </div>
    </div>
    <div v-else class="section">
      <div class="section-hd" @click="sec.motion = !sec.motion">
        <span class="arrow">{{ sec.motion ? '▾' : '▸' }}</span> 运动
      </div>
      <div v-if="sec.motion" class="section-bd">
        <div class="field-row">
          <label>对齐路径</label>
          <label class="toggle">
            <input type="checkbox" :checked="object?.alignToPath ?? false"
              @change="emit('update', { alignToPath: ($event.target as HTMLInputElement).checked })" />
            <span class="toggle-track"></span>
          </label>
        </div>
      </div>
    </div>

    <!-- ─── 外观组件 ─────────────────────────────────────── -->
    <div class="section">
      <div class="section-hd">
        <span class="arrow-placeholder"></span> 外观组件
        <button class="btn-add-comp" @click="showComponentPicker = true">+ 外观</button>
      </div>
      <div v-if="!object?.components?.length" class="empty-hint">暂无外观组件，点击「+ 外观」挂载</div>
      <div v-else class="component-cards">
        <div v-for="(comp, i) in object.components" :key="i" class="component-card">
          <div class="component-hd" @click="toggleExpand(i)">
            <span class="comp-icon">{{ componentIcon(comp.type) }}</span>
            <span class="comp-name">{{ componentName(comp.type, comp) }}</span>
            <button v-if="isGeomEditable(comp)" class="btn-edit-geom" title="在地图上编辑点"
              @click.stop="emit('edit-geom', i)">✏️</button>
            <button class="btn-del-comp" @click.stop="deleteComponent(i)">✕</button>
          </div>
          <div v-if="expandedIndex === i" class="component-bd">
            <CircleEditor   v-if="comp.type === 'circle'"   :comp="comp"  @update="updateComponent(i, $event)" />
            <RingsEditor    v-else-if="comp.type === 'rings'"    :comp="comp"  @update="updateComponent(i, $event)" />
            <PolygonEditor  v-else-if="comp.type === 'polygon'"  :comp="comp"  @update="updateComponent(i, $event)" />
            <LineEditor     v-else-if="comp.type === 'line'"     :comp="comp"  @update="updateComponent(i, $event)" />
            <RailwayEditor  v-else-if="comp.type === 'railway'"  :comp="comp"  @update="updateComponent(i, $event)" />
            <BlockadeEditor v-else-if="comp.type === 'blockade'" :comp="comp"  @update="updateComponent(i, $event)" />
            <LabelEditor    v-else-if="comp.type === 'label'"    :comp="comp"  @update="updateComponent(i, $event)" />
            <SymbolEditor   v-else-if="comp.type === 'symbol'"   :comp="comp"  @update="updateComponent(i, $event)" />
            <ScreenLabelEditor v-else-if="comp.type === 'screen-label'" :comp="comp" @update="updateComponent(i, $event)" />
            <IconEditor     v-else-if="comp.type === 'icon'"     :comp="comp"  @update="updateComponent(i, $event)" />
            <ModelEditor    v-else-if="comp.type === 'model'"    :comp="comp"  @update="updateComponent(i, $event)" />
            <MediaEditor    v-else-if="comp.type === 'media'"    :comp="comp"  @update="updateComponent(i, $event)" />
            <TacticalEditor v-else-if="comp.type === 'tactical'" :comp="comp"  @update="updateComponent(i, $event)" @edit-points="emit('edit-geom', i)" />
            <EffectEditor   v-else-if="comp.type === 'effect'"   :comp="comp"  @update="updateComponent(i, $event)" />
          </div>
        </div>
      </div>
    </div>

    <!-- ─── 元数据 ─────────────────────────────────────────── -->
    <div class="section">
      <div class="section-hd" @click="sec.meta = !sec.meta">
        <span class="arrow">{{ sec.meta ? '▾' : '▸' }}</span> 元数据
      </div>
      <div v-if="sec.meta" class="section-bd">
        <div class="meta-row">ID: {{ object?.id }}</div>
        <div v-if="object?.meta.semanticType" class="meta-row">类型: {{ object.meta.semanticType }}</div>
        <div v-if="object?.meta._origin" class="meta-row">来源: {{ object.meta._origin }}</div>
      </div>
    </div>

    <div class="panel-actions">
      <button class="btn-delete" @click="emit('delete')">删除对象</button>
    </div>

    <!-- ─── 外观组件选择器浮层 ─────────────────────────────── -->
    <Teleport to="body">
      <div v-if="showComponentPicker" class="picker-mask" @click="showComponentPicker = false"></div>
      <div v-if="showComponentPicker" class="picker-panel">
        <div class="picker-hd">
          <span>添加外观组件</span>
          <button class="picker-close" @click="showComponentPicker = false">✕</button>
        </div>
        <div class="picker-body">
          <div class="picker-cat">
            <div class="picker-cat-title">基础图形</div>
            <button class="picker-item" @click="addComponent('circle')">● 圆形</button>
            <button class="picker-item" @click="addComponent('polygon')">⬡ 多边形</button>
            <button class="picker-item" @click="addComponent('rings')">◎ 同心圆</button>
            <button class="picker-item" @click="addComponent('polygon-trapezoid')">⏢ 梯形</button>
            <button class="picker-item" @click="addComponent('polygon-triangle')">△ 三角形</button>
            <button class="picker-item" @click="addComponent('polygon-rectangle')">▭ 矩形</button>
          </div>
          <div class="picker-cat">
            <div class="picker-cat-title">标注 & 图像</div>
            <button class="picker-item" @click="addComponent('label')">🏷 文字标注</button>
            <button class="picker-item" @click="addComponent('symbol')">★ 符号图形</button>
            <button class="picker-item" @click="addComponent('screen-label')">▣ 屏幕文本</button>
            <button class="picker-item" @click="addComponent('icon')">🖼 图标</button>
            <button class="picker-item" @click="addComponent('model')">🧊 3D 模型</button>
          </div>
          <div class="picker-cat">
            <div class="picker-cat-title">特效</div>
            <button class="picker-item" @click="addComponent('effect-pulse')">◎ 脉冲扩散圆</button>
            <button class="picker-item" @click="addComponent('effect-radar')">⌖ 雷达扫描</button>
            <button class="picker-item" @click="addComponent('effect-grid')">▦ 警戒网格区</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, reactive } from 'vue'
import type { SceneObject, Component, LineComponent, OutputRatio, ScreenLayout } from '../../types/project'
import { useMapPicker } from '../../composables/useMapPicker'
import { simplifyGeoPoints } from '../../utils/geoSimplify'
import ColorPicker   from './editors/ColorPicker.vue'
import OpacitySlider from './editors/OpacitySlider.vue'
import CircleEditor   from './editors/CircleEditor.vue'
import RingsEditor    from './editors/RingsEditor.vue'
import PolygonEditor  from './editors/PolygonEditor.vue'
import LineEditor     from './editors/LineEditor.vue'
import RailwayEditor  from './editors/RailwayEditor.vue'
import BlockadeEditor from './editors/BlockadeEditor.vue'
import LabelEditor    from './editors/LabelEditor.vue'
import SymbolEditor   from './editors/SymbolEditor.vue'
import ScreenLabelEditor from './editors/ScreenLabelEditor.vue'
import IconEditor     from './editors/IconEditor.vue'
import ModelEditor    from './editors/ModelEditor.vue'
import MediaEditor    from './editors/MediaEditor.vue'

import TacticalEditor from './editors/TacticalEditor.vue'
import EffectEditor   from './editors/EffectEditor.vue'

const props = defineProps<{
  object: SceneObject | null
  hasParent?: boolean
  outputRatio?: OutputRatio
}>()

const emit = defineEmits<{
  update:       [updates: Partial<SceneObject>]
  delete:       []
  'edit-geom':  [compIndex: number]
}>()

const picker = useMapPicker()
const showComponentPicker = ref(false)
const expandedIndex = ref<number | null>(null)
// 各分区折叠状态：样式默认展开，其余折叠
const sec = reactive({ basic: false, style: true, screen: true, preview: false, motion: false, timeline: false, meta: false, geo: true })
const geoMeta = computed(() => props.object?.meta.geo ?? null)
const geoDensity = computed(() => geoMeta.value?.density ?? 1)
const geoPreset = computed(() => geoMeta.value?.preset ?? 'road')
const geoRailwayStyle = computed(() => {
  if (!props.object || geoPreset.value !== 'railway') return null
  return props.object.components?.find((comp): comp is LineComponent => comp.type === 'railway') ?? null
})
const followPosition = computed(() => !!props.hasParent && props.object?.follow?.position !== false)
type GeoPreset = 'road' | 'railway' | 'river' | 'boundary'

const defaultScreenLayout: ScreenLayout = {
  x: 0.5,
  y: 0.5,
  width: 0.32,
  height: 0.24,
  zIndex: 20,
  fit: 'cover',
  rotation: 0,
}

const railwayDefaults: Partial<LineComponent> = {
  width: 4,
  color: '#111111',
  secondaryColor: '#f5f5f5',
  outlineColor: '#111111',
  outlineWidth: 1.25,
  dashLength: 18,
  railPattern: 'alternating',
  patternLength: 18,
  railAlternatingWidth: 4.8,
  railAlternatingLength: 18,
  sleeperColor: '#111111',
  sleeperWidth: 2.2,
  sleeperLength: 18,
}

function updateTransform(key: string, value: number) {
  if (!props.object) return
  emit('update', { transform: { ...props.object.transform, [key]: value } })
}

function updateStyle(key: string, value: any) {
  if (!props.object) return
  emit('update', { style: { ...props.object.style, [key]: value } })
}

function updateScreenLayout(key: keyof ScreenLayout, value: any) {
  if (!props.object) return
  if (props.outputRatio) {
    emit('update', {
      screenLayouts: {
        ...(props.object.screenLayouts ?? {}),
        [props.outputRatio]: {
          ...currentScreenLayout.value,
          [key]: value,
        },
      },
    })
  } else {
    emit('update', {
      screenLayout: {
        ...currentScreenLayout.value,
        [key]: value,
      },
    })
  }
}

const currentScreenLayout = computed<ScreenLayout>(() => {
  const layout = resolveCurrentScreenLayout()
  const resolved = layout ?? defaultScreenLayout
  return {
    ...resolved,
    zIndex: resolved.zIndex ?? 20,
    fit: resolved.fit ?? 'cover',
    rotation: resolved.rotation ?? 0,
  }
})

function resolveCurrentScreenLayout(): ScreenLayout | undefined {
  const obj = props.object
  if (!obj) return undefined
  if (!props.outputRatio) return obj.screenLayout
  if (obj.screenLayouts?.[props.outputRatio]) return obj.screenLayouts[props.outputRatio]
  return obj.screenLayouts && Object.keys(obj.screenLayouts).length > 0
    ? defaultScreenLayout
    : obj.screenLayout
}

function updateFollow(key: 'position' | 'rotation', value: boolean) {
  if (!props.object) return
  if (key === 'position' && value && hasMotionPath.value) {
    alert('当前对象已有运动路径。要开启跟随位置，请先在轨道属性中移除运动路径。')
    return
  }
  emit('update', { follow: { position: true, rotation: true, ...props.object.follow, [key]: value } })
}

function pickPosition() {
  picker.start((lon, lat) => {
    if (!props.object) return
    emit('update', { transform: { ...props.object.transform, lon, lat } })
  }, '点击地图选取对象位置')
}

const hasMotionPath = computed(() =>
  props.object?.track?.some(track => (track.motion?.points?.length ?? 0) > 0) ?? false
)

function toggleExpand(i: number) {
  expandedIndex.value = expandedIndex.value === i ? null : i
}

function addComponent(type: string) {
  if (!props.object) return
  showComponentPicker.value = false
  const newComp = makeDefaultComponent(type)
  if (!newComp) return
  const components = [...(props.object.components ?? []), newComp]
  emit('update', { components })
  expandedIndex.value = components.length - 1
}

function deleteComponent(index: number) {
  if (!props.object) return
  const components = [...(props.object.components ?? [])]
  components.splice(index, 1)
  emit('update', { components })
  if (expandedIndex.value === index) expandedIndex.value = null
}

function updateComponent(index: number, patch: Partial<Component>) {
  if (!props.object) return
  const components = [...(props.object.components ?? [])]
  components[index] = { ...components[index], ...patch } as Component
  emit('update', { components })
}

function updateGeoDensity(density: number) {
  if (!props.object || !geoMeta.value) return
  const clamped = Math.max(0.05, Math.min(1, density))
  const components = (props.object.components ?? []).map(comp => {
    if (comp.type !== 'line' && comp.type !== 'railway' && comp.type !== 'blockade' && comp.type !== 'polygon') return comp
    const sourcePoints = comp.geoSourcePoints ?? comp.points ?? []
    return { ...comp, points: simplifyGeoPoints(sourcePoints, clamped), geoDensity: clamped }
  })
  emit('update', {
    components,
    meta: {
      ...props.object.meta,
      geo: {
        ...geoMeta.value,
        density: clamped,
      },
    },
  })
}

function updateGeoPreset(preset: GeoPreset) {
  if (!props.object || !geoMeta.value) return
  const colorMap: Record<string, string> = {
    road: '#d7a11d',
    railway: '#111111',
    river: '#58b8ff',
    boundary: '#4488ff',
  }
  const widthMap: Record<string, number> = {
    road: 3,
    railway: 4,
    river: 2.5,
    boundary: 1.5,
  }
  const components = (props.object.components ?? []).map(comp => {
    if (comp.type !== 'line' && comp.type !== 'railway' && comp.type !== 'blockade' && comp.type !== 'polygon') return comp
    const sourcePoints = comp.geoSourcePoints ?? comp.points ?? []
    const points = simplifyGeoPoints(sourcePoints, geoDensity.value)
    const nextType =
      preset === 'railway'
        ? (comp.type === 'polygon' ? 'polygon' : 'railway')
        : comp.type
    const dashPattern = preset === 'boundary' ? [8, 4] : undefined
    const dashLength = preset === 'railway' ? 18 : undefined
    const fillOpacity = comp.type === 'polygon'
      ? (preset === 'river' ? 0.22 : preset === 'boundary' ? 0.08 : comp.fillOpacity)
      : undefined
    return {
      ...comp,
      type: nextType as any,
      points,
      color: colorMap[preset],
      width: widthMap[preset],
      dashPattern,
      dashLength,
      ...(preset === 'railway' ? railwayDefaults : {
        secondaryColor: undefined,
        outlineColor: undefined,
        outlineWidth: undefined,
        railPattern: undefined,
        patternLength: undefined,
        railAlternatingWidth: undefined,
        railAlternatingLength: undefined,
        sleeperColor: undefined,
        sleeperWidth: undefined,
        sleeperLength: undefined,
      }),
      fillOpacity,
      geoPreset: preset,
    }
  })
  emit('update', {
    components,
    style: { ...props.object.style, color: colorMap[preset] ?? props.object.style?.color },
    meta: {
      ...props.object.meta,
      semanticType: preset,
      geo: {
        ...geoMeta.value,
        preset,
      },
    },
  })
}

function updateGeoRailwayStyle(patch: Partial<LineComponent>) {
  if (!props.object || !geoMeta.value) return
  const components = (props.object.components ?? []).map(comp => {
    const isRailSegment = comp.type === 'railway' || (geoPreset.value === 'railway' && (comp.type === 'line' || comp.type === 'blockade'))
    if (!isRailSegment) return comp
    return {
      ...railwayDefaults,
      ...comp,
      ...patch,
      type: 'railway',
      geoPreset: 'railway',
    } as LineComponent
  })
  emit('update', {
    components,
    style: { ...props.object.style, color: patch.color ?? props.object.style?.color },
    meta: {
      ...props.object.meta,
      semanticType: 'railway',
      geo: {
        ...geoMeta.value,
        preset: 'railway',
      },
    },
  })
}

function resetGeoDensity() {
  updateGeoDensity(1)
}

function num(e: Event) {
  return Number((e.target as HTMLInputElement).value)
}

function makeDefaultComponent(type: string): Component | null {
  switch (type) {
    case 'circle':   return { type: 'circle', radius: 50000 }
    case 'rings':    return { type: 'rings', radii: [30000, 60000, 90000] }
    case 'polygon':  return { type: 'polygon', points: [] }
    case 'label':    return { type: 'label', text: props.object?.name ?? '标注', fontSize: 14, offset: { x: 0, y: 0 } }
    case 'symbol':   return { type: 'symbol', symbol: '★', fontSize: 30, color: '#ffd54a', outlineColor: '#111111', outlineWidth: 2, fontWeight: 700, offset: { x: 0, y: 0 } }
    case 'screen-label': return {
      type: 'screen-label',
      text: props.object?.name ?? '屏幕文本',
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
    case 'icon':     return { type: 'icon', assetId: '', width: 32, height: 32 }
    case 'model':    return { type: 'model', assetId: '', scale: 1 }
    case 'effect-pulse': return { type: 'effect', effectType: 'pulse', color: '#4a9eff', radius: 20000 }
    case 'effect-radar': return { type: 'effect', effectType: 'radar', color: '#4a9eff', radius: 100000 }
    case 'effect-grid': return { type: 'effect', effectType: 'grid', color: '#4a9eff', radius: 40000, intensity: 0.9, ringCount: 4 }
    case 'polygon-trapezoid':  return { type: 'polygon', points: [], shape: 'trapezoid', size: 60000, depth: 30000, topRatio: 0.5, heading: 0 }
    case 'polygon-triangle':   return { type: 'polygon', points: [], shape: 'triangle',  size: 60000, depth: 40000, heading: 0 }
    case 'polygon-rectangle':  return { type: 'polygon', points: [], shape: 'rectangle', size: 60000, depth: 30000, heading: 0 }
    default:         return null
  }
}

function isGeomEditable(comp: Component): boolean {
  if (comp.type === 'line' || comp.type === 'railway' || comp.type === 'blockade') return true
  if (comp.type === 'tactical') return (comp.points?.length ?? 0) > 0
  if (comp.type === 'polygon') return true  // custom 有点，shape 参数化也支持（进入时自动转 custom）
  return false
}

function componentIcon(type: string): string {
  const map: Record<string, string> = {
    circle: '●', rings: '◎', polygon: '⬡',
    line: '─', railway: '═', blockade: '⊣',
    label: '🏷', symbol: '★', 'screen-label': '▣', icon: '🖼', model: '🧊', media: '▶', geo: '🌐',
    tactical: '⚔', effect: '✦',
  }
  return map[type] ?? '◆'
}

function componentName(type: string, comp?: any): string {
  if (type === 'tactical') {
    return comp?.style === 'formation' ? '大兵团部署态' : '趋势箭头'
  }
  const map: Record<string, string> = {
    circle: '圆形', rings: '同心圆', polygon: '多边形',
    line: '普通线', railway: '铁路线', blockade: '封锁线',
    label: '文字标注', symbol: '符号图形', 'screen-label': '屏幕文本', icon: '图标', model: '3D 模型', media: '媒体', geo: '地理数据', effect: '特效',
  }
  return map[type] ?? type
}

</script>

<style scoped>
.object-panel { padding: 8px 12px 16px; color: #e0e0e0; }

.panel-header { margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid #2a2a2a; }
.panel-title { font-size: 13px; font-weight: 500; color: #ccc; }

/* ─── 折叠分区 ─────────────────────────────────────────── */
.section { border-top: 1px solid rgba(255,255,255,0.06); }
.section:first-of-type { border-top: none; }

.section-hd {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 7px 0 6px;
  font-size: 11px;
  color: rgba(255,255,255,0.4);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  cursor: pointer;
  user-select: none;
}
.section-hd:hover { color: rgba(255,255,255,0.65); }

.arrow { font-size: 9px; width: 10px; flex-shrink: 0; }
.arrow-placeholder { width: 10px; flex-shrink: 0; }

.section-bd {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: 8px;
}

/* ─── 字段行 ───────────────────────────────────────────── */
.field-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.field-row label {
  font-size: 11px;
  color: rgba(255,255,255,0.45);
  min-width: 52px;
  flex-shrink: 0;
}
.field-row input[type="number"],
.field-row input[type="text"],
.field-row select {
  flex: 1;
  padding: 4px 7px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 3px;
  color: #e0e0e0;
  font-size: 12px;
}
.field-row input:focus,
.field-row select:focus { outline: none; border-color: rgba(74,158,255,0.5); }

.btn-pick {
  flex: 1;
  padding: 3px 8px;
  background: transparent;
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 3px;
  cursor: pointer;
  font-size: 11px;
  color: rgba(255,255,255,0.5);
  text-align: left;
}
.btn-pick:hover { border-color: #4a9eff; color: #4a9eff; }
.btn-pick.active { border-color: #4a9eff; background: rgba(74,158,255,0.12); color: #4a9eff; }

/* ─── toggle ───────────────────────────────────────────── */
.toggle { display: flex; align-items: center; cursor: pointer; }
.toggle input { display: none; }
.toggle-track {
  width: 30px; height: 15px; border-radius: 8px;
  background: rgba(255,255,255,0.12); position: relative; transition: background 0.2s;
}
.toggle-track::after {
  content: ''; position: absolute; top: 2px; left: 2px;
  width: 11px; height: 11px; border-radius: 50%;
  background: rgba(255,255,255,0.4); transition: transform 0.2s, background 0.2s;
}
.toggle input:checked + .toggle-track { background: rgba(74,158,255,0.4); }
.toggle input:checked + .toggle-track::after { transform: translateX(15px); background: #4a9eff; }

/* ─── 组件卡片 ─────────────────────────────────────────── */
.track-count { margin-left: auto; font-size: 10px; color: rgba(255,255,255,0.25); text-transform: none; letter-spacing: 0; }
.btn-add-comp {
  margin-left: auto;
  padding: 1px 7px;
  background: rgba(46,204,113,0.12);
  border: 1px solid rgba(46,204,113,0.25);
  border-radius: 3px;
  color: #2ecc71;
  font-size: 11px;
  cursor: pointer;
}
.btn-add-comp:hover { background: rgba(46,204,113,0.22); }

.empty-hint { font-size: 11px; color: rgba(255,255,255,0.2); padding: 2px 0 6px; }

.component-cards { display: flex; flex-direction: column; gap: 4px; padding-bottom: 6px; }
.component-card {
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 4px;
  overflow: hidden;
  background: rgba(255,255,255,0.02);
}
.component-hd {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  cursor: pointer;
  user-select: none;
}
.component-hd:hover { background: rgba(255,255,255,0.05); }
.comp-icon { font-size: 11px; width: 14px; text-align: center; flex-shrink: 0; }
.comp-name { flex: 1; font-size: 12px; color: #ccc; }
.btn-edit-geom {
  width: 20px; height: 16px;
  background: none; border: none;
  color: rgba(74,158,255,0.5); font-size: 10px;
  cursor: pointer; border-radius: 2px;
  display: flex; align-items: center; justify-content: center;
}
.btn-edit-geom:hover { background: rgba(74,158,255,0.15); color: #4a9eff; }
.btn-del-comp {
  width: 16px; height: 16px;
  background: none; border: none;
  color: rgba(255,255,255,0.25); font-size: 10px;
  cursor: pointer; border-radius: 2px;
  display: flex; align-items: center; justify-content: center;
}
.btn-del-comp:hover { background: rgba(231,76,60,0.2); color: #e74c3c; }
.component-bd {
  padding: 6px 10px 8px;
  border-top: 1px solid rgba(255,255,255,0.06);
  background: rgba(0,0,0,0.12);
}

/* ─── 时间轴摘要 ───────────────────────────────────────── */
.track-list { display: flex; flex-direction: column; gap: 3px; }
.track-item {
  display: flex; align-items: center; gap: 8px;
  padding: 3px 6px;
  background: rgba(255,255,255,0.03);
  border-radius: 3px;
  font-size: 11px;
}
.track-time { color: #4a9eff; font-variant-numeric: tabular-nums; }
.track-act { color: rgba(255,255,255,0.3); font-size: 10px; }

/* ─── 元数据 ───────────────────────────────────────────── */
.meta-row { font-size: 11px; color: rgba(255,255,255,0.3); padding: 1px 0; }

/* ─── 底部操作 ─────────────────────────────────────────── */
.panel-actions { margin-top: 12px; padding-top: 10px; border-top: 1px solid #2a2a2a; }
.btn-delete {
  width: 100%; padding: 5px;
  background: rgba(231,76,60,0.12);
  border: 1px solid rgba(231,76,60,0.25);
  border-radius: 4px; color: #e74c3c; font-size: 12px; cursor: pointer;
}
.btn-delete:hover { background: rgba(231,76,60,0.22); }
.btn-geo-reset {
  width: 100%;
  padding: 5px;
  background: transparent;
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px;
  color: rgba(255,255,255,0.45);
  font-size: 12px;
  cursor: pointer;
}
.btn-geo-reset:hover { border-color: #4a9eff; color: #4a9eff; }
.geo-template-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.geo-template-btn {
  padding: 6px 8px;
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px;
  color: rgba(255,255,255,0.7);
  font-size: 12px;
  cursor: pointer;
}
.geo-template-btn:hover { background: rgba(255,255,255,0.08); color: #fff; }
.geo-template-btn.active {
  background: rgba(74,158,255,0.16);
  border-color: rgba(74,158,255,0.45);
  color: #4a9eff;
}

/* ─── 组件选择器 ───────────────────────────────────────── */
.picker-mask { position: fixed; inset: 0; z-index: 999; }
.picker-panel {
  position: fixed; top: 50%; left: 50%;
  transform: translate(-50%, -50%);
  z-index: 1000;
  background: #1e2a3a;
  border: 1px solid rgba(255,255,255,0.15);
  border-radius: 8px; width: 260px;
  box-shadow: 0 12px 40px rgba(0,0,0,0.6);
}
.picker-hd {
  display: flex; align-items: center;
  padding: 10px 12px 8px;
  border-bottom: 1px solid rgba(255,255,255,0.08);
  font-size: 13px; font-weight: 500; color: #ccc;
}
.picker-close {
  margin-left: auto; background: none; border: none;
  color: rgba(255,255,255,0.35); font-size: 12px; cursor: pointer; padding: 2px 4px;
}
.picker-close:hover { color: #fff; }
.picker-body { padding: 6px 8px 8px; }
.picker-cat { margin-bottom: 2px; }
.picker-cat-title {
  font-size: 10px; color: rgba(255,255,255,0.3);
  padding: 5px 8px 3px; text-transform: uppercase; letter-spacing: 0.4px;
}
.picker-item {
  display: block; width: 100%; padding: 6px 10px;
  background: none; border: none; border-radius: 4px;
  color: #d0d0d0; font-size: 12px; text-align: left; cursor: pointer;
}
.picker-item:hover { background: rgba(255,255,255,0.08); color: #fff; }
</style>
