<template>
  <div v-if="visible" class="ab-backdrop" @click.self="mode === 'pick' && $emit('close')">
    <div class="ab-modal" :class="{ 'ab-modal-manage': mode === 'manage' }">

      <!-- 头部 -->
      <div class="ab-header">
        <span class="ab-title">{{ headerTitle }}</span>
        <div class="ab-header-right">
          <!-- pick 模式：类型标签（固定不可切换） -->
          <div v-if="mode === 'pick'" class="ab-pick-type-badge">
            {{ typeLabel(currentType) }}
          </div>
          <button v-if="mode === 'manage' && currentType !== 'prefab'"
            class="ab-btn-upload" @click="openUpload(currentType as AssetType)">
            ＋ 上传
          </button>
          <button class="ab-close" @click="$emit('close')">×</button>
        </div>
      </div>

      <div class="ab-body">
        <!-- manage 模式：左侧类型导航 -->
        <div v-if="mode === 'manage'" class="ab-type-nav">
          <button v-for="t in typeNavItems" :key="t.key"
            class="ab-type-btn" :class="{ active: activeType === t.key }"
            @click="activeType = t.key">
            <span class="ab-type-icon">{{ t.icon }}</span>
            <span class="ab-type-label">{{ t.label }}</span>
          </button>
        </div>

        <!-- 左侧：分组列表 -->
        <div class="ab-sidebar">
          <div class="ab-group-item" :class="{ active: selectedGroup === null }"
            @click="selectedGroup = null"
            @dragover.prevent
            @drop="onGroupDrop($event, null)">
            全部
            <span class="ab-group-count">{{ totalCount }}</span>
          </div>
          <div v-for="g in currentGroups" :key="g"
            class="ab-group-item" :class="{ active: selectedGroup === g }"
            @click="selectedGroup = g"
            @dragover.prevent
            @drop="onGroupDrop($event, g)">
            <span class="ab-group-name">{{ g }}</span>
            <span class="ab-group-count">{{ groupCount(g) }}</span>
            <button v-if="mode === 'manage'" class="ab-group-del" @click.stop="deleteGroup(g)">×</button>
          </div>
          <div v-if="mode === 'manage'" class="ab-group-add" @click="promptAddGroup">
            ＋ 新建分组
          </div>
        </div>

        <!-- 右侧：资产网格 -->
        <div class="ab-main">
          <!-- 搜索栏 -->
          <div class="ab-search-bar">
            <input class="ab-search" v-model="query" placeholder="搜索名称…" />
            <span class="ab-count">{{ filtered.length }} 个</span>
          </div>

          <!-- 空状态 -->
          <div v-if="loading" class="ab-empty">加载中…</div>
          <div v-else-if="filtered.length === 0" class="ab-empty">
            {{ query ? '没有匹配的资产' : '暂无资产，点击「上传」添加' }}
          </div>

          <!-- 资产网格 -->
          <div v-else class="ab-grid">
            <div v-for="item in pagedFiltered" :key="item.id"
              class="ab-card"
              :class="{ 'ab-card-pick': mode === 'pick' }"
              :draggable="mode === 'manage' && currentType !== 'prefab'"
              @dragstart="currentType !== 'prefab' && onDragStart($event, item as Asset)"
              @click="onCardClick(item)">

              <!-- 缩略图 -->
              <div class="ab-thumb">
                <img v-if="item.thumbnail" :src="item.thumbnail" />
                <span v-else class="ab-thumb-icon">{{ thumbIcon(item) }}</span>
              </div>

              <!-- 名称 -->
              <div class="ab-card-name" :title="item.name">{{ item.name }}</div>

              <!-- prefab 类型徽章 -->
              <div v-if="currentType === 'prefab'" class="ab-prefab-badge"
                :class="(item as Prefab).prefabType === 'dynamic' ? 'badge-dynamic' : 'badge-static'">
                {{ (item as Prefab).prefabType === 'dynamic' ? '动态' : '静态' }}
              </div>

              <!-- manage 模式：操作按钮 -->
              <div v-if="mode === 'manage'" class="ab-card-actions">
                <button @click.stop="startEdit(item as Asset)" title="编辑">✎</button>
                <button @click.stop="confirmDelete(item)" title="删除">🗑</button>
              </div>
            </div>
          </div>
          <!-- 分页条 -->
          <div v-if="totalPages > 1" class="ab-pagination">
            <button class="ab-page-btn" :disabled="currentPage === 1" @click="currentPage = 1">«</button>
            <button class="ab-page-btn" :disabled="currentPage === 1" @click="currentPage--">‹</button>
            <button v-for="p in pageRange" :key="p"
              class="ab-page-btn" :class="{ 'ab-page-btn-active': p === currentPage, 'ab-page-ellipsis': p === '…' }"
              :disabled="p === '…'"
              @click="typeof p === 'number' && (currentPage = p)">
              {{ p }}
            </button>
            <button class="ab-page-btn" :disabled="currentPage === totalPages" @click="currentPage++">›</button>
            <button class="ab-page-btn" :disabled="currentPage === totalPages" @click="currentPage = totalPages">»</button>
            <span class="ab-page-info">{{ pageStart }}–{{ pageEnd }} / {{ filtered.length }}</span>
          </div>
        </div>
      </div>

      <!-- manage 模式：底部提示 -->
      <div v-if="mode === 'manage'" class="ab-footer">
        拖拽资产卡片到左侧分组可移动分组
      </div>
    </div>
  </div>

  <!-- 上传对话框 -->
  <AssetUploadDialog
    :visible="uploadVisible"
    :type="uploadType"
    @close="uploadVisible = false"
    @uploaded="onUploaded"
  />

  <!-- 编辑对话框 -->
  <AssetEditDialog
    :visible="editVisible"
    :asset="editTarget"
    @close="editVisible = false"
    @updated="onAssetUpdated"
  />
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { fetchAssets, deleteAsset, type Asset, type AssetType } from '../api/assets'
import { fetchPrefabs, updatePrefab, deletePrefab, type Prefab } from '../api/prefabs'
import AssetUploadDialog from './AssetUploadDialog.vue'
import AssetEditDialog from './AssetEditDialog.vue'

const props = defineProps<{
  visible: boolean
  mode: 'pick' | 'manage'
  pickType?: AssetType | 'prefab'
}>()

const emit = defineEmits<{
  close: []
  select: [item: Asset | Prefab]
  'asset-calibration-changed': []  // 模型校准参数更新，通知渲染层刷新
}>()

// ── 类型导航配置 ───────────────────────────────────────────
const typeNavItems = [
  { key: 'icon'    as const, icon: '🖼',  label: '图标' },
  { key: 'model'   as const, icon: '📦',  label: '模型' },
  { key: 'image'   as const, icon: '🌄',  label: '图片' },
  { key: 'video'   as const, icon: '▶',   label: '视频' },
  { key: 'audio'   as const, icon: '♪',   label: '音频' },
  { key: 'prefab'  as const, icon: '🧩',  label: '预制体' },
]

function typeLabel(t: string) {
  return typeNavItems.find(x => x.key === t)?.label ?? t
}

// ── 状态 ──────────────────────────────────────────────────
const loading       = ref(false)
const assets        = ref<Asset[]>([])
const prefabs       = ref<Prefab[]>([])
const query         = ref('')
const selectedGroup = ref<string | null>(null)
const activeType    = ref<AssetType | 'prefab'>('model')

const currentType = computed<AssetType | 'prefab'>(() =>
  props.mode === 'pick' ? (props.pickType ?? 'icon') : activeType.value
)

const headerTitle = computed(() => {
  if (props.mode === 'manage') return '资产库'
  return `选择${typeLabel(currentType.value)}`
})

// 当前类型的分组列表
const currentGroups = computed(() => {
  const set = new Set<string>()
  if (currentType.value === 'prefab') {
    for (const p of prefabs.value) if (p.group) set.add(p.group)
  } else {
    for (const a of assets.value) {
      if (a.type === currentType.value && a.group) set.add(a.group)
    }
  }
  return Array.from(set).sort()
})

// 当前类型全量列表（不含分组过滤）
const currentAll = computed<(Asset | Prefab)[]>(() => {
  if (currentType.value === 'prefab') return prefabs.value
  return assets.value.filter(a => a.type === currentType.value)
})

const totalCount = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return currentAll.value.length
  return currentAll.value.filter(x => x.name.toLowerCase().includes(q)).length
})

function groupCount(g: string) {
  const q = query.value.trim().toLowerCase()
  let list = currentAll.value.filter(x => (x as any).group === g)
  if (q) list = list.filter(x => x.name.toLowerCase().includes(q))
  return list.length
}

// 过滤后的列表
const filtered = computed<(Asset | Prefab)[]>(() => {
  const q = query.value.trim().toLowerCase()
  let list = [...currentAll.value]
  if (selectedGroup.value) list = list.filter(x => (x as any).group === selectedGroup.value)
  if (q) list = list.filter(x => x.name.toLowerCase().includes(q))
  return list
})

// ── 分页 ──────────────────────────────────────────────────
const PAGE_SIZE    = 40
const currentPage  = ref(1)
const totalPages   = computed(() => Math.ceil(filtered.value.length / PAGE_SIZE) || 1)
const pageStart    = computed(() => Math.min((currentPage.value - 1) * PAGE_SIZE + 1, filtered.value.length))
const pageEnd      = computed(() => Math.min(currentPage.value * PAGE_SIZE, filtered.value.length))
const pagedFiltered = computed(() =>
  filtered.value.slice((currentPage.value - 1) * PAGE_SIZE, currentPage.value * PAGE_SIZE)
)

// 搜索/分组/类型变化时重置到第一页
watch([query, selectedGroup, currentType], () => { currentPage.value = 1 })

const pageRange = computed<(number | '…')[]>(() => {
  const total = totalPages.value
  const cur   = currentPage.value
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const pages: (number | '…')[] = [1]
  if (cur > 3) pages.push('…')
  for (let p = Math.max(2, cur - 1); p <= Math.min(total - 1, cur + 1); p++) pages.push(p)
  if (cur < total - 2) pages.push('…')
  pages.push(total)
  return pages
})

// ── 加载 ──────────────────────────────────────────────────
watch(() => props.visible, async (v) => {
  if (v) await load()
  else reset()
}, { immediate: true })

watch(activeType, () => { selectedGroup.value = null })

async function load() {
  loading.value = true
  try {
    const [a, p] = await Promise.all([fetchAssets(), fetchPrefabs()])
    assets.value  = a
    prefabs.value = p
  } finally {
    loading.value = false
  }
}

function reset() {
  query.value         = ''
  selectedGroup.value = null
}

// ── 上传 ──────────────────────────────────────────────────
const uploadVisible = ref(false)
const uploadType    = ref<AssetType>('icon')

function openUpload(type: AssetType) {
  uploadType.value    = type
  uploadVisible.value = true
}

function onUploaded(asset: Asset) {
  assets.value.unshift(asset)
}

// ── 编辑 ──────────────────────────────────────────────────
const editVisible = ref(false)
const editTarget  = ref<Asset | null>(null)

function startEdit(asset: Asset) {
  editTarget.value  = asset
  editVisible.value = true
}

function onAssetUpdated(updated: Asset) {
  const idx = assets.value.findIndex(a => a.id === updated.id)
  if (idx >= 0) assets.value[idx] = updated
  // 模型校准改变时通知渲染层
  if (updated.type === 'model') emit('asset-calibration-changed')
}

// ── 选择（pick 模式） ─────────────────────────────────────
function onCardClick(item: Asset | Prefab) {
  if (props.mode === 'pick') {
    emit('select', item)
    emit('close')
  }
}

function thumbIcon(item: Asset | Prefab): string {
  if (currentType.value === 'prefab') return '🧩'
  const t = (item as Asset).type
  if (t === 'model') return '📦'
  if (t === 'video') return '▶'
  if (t === 'audio') return '♪'
  return '🖼'
}

// ── 分组管理 ──────────────────────────────────────────────
function promptAddGroup() {
  const name = window.prompt('输入新分组名称：')?.trim()
  if (!name) return
  alert(`分组「${name}」已创建，上传资产时选择该分组即可。`)
}

function deleteGroup(group: string) {
  if (!confirm(`删除分组「${group}」？该分组内的资产将变为未分组。`)) return
  if (currentType.value === 'prefab') {
    prefabs.value
      .filter(p => p.group === group)
      .forEach(p => { p.group = undefined; updatePrefab(p.id, { group: '' }).catch(console.error) })
  } else {
    assets.value
      .filter(a => a.group === group)
      .forEach(a => {
        a.group = undefined
        import('../api/assets').then(m => m.updateAsset(a.id, { group: '' }).catch(console.error))
      })
  }
}

// ── 拖拽改分组 ────────────────────────────────────────────
let dragAsset: Asset | null = null

function onDragStart(e: DragEvent, asset: Asset) {
  dragAsset = asset
  e.dataTransfer?.setData('text/plain', asset.id)
}

function onGroupDrop(e: DragEvent, group: string | null) {
  e.preventDefault()
  if (!dragAsset) return
  dragAsset.group = group ?? undefined
  import('../api/assets').then(m => m.updateAsset(dragAsset!.id, { group: group ?? '' }).catch(console.error))
  dragAsset = null
}

// ── 删除 ──────────────────────────────────────────────────
async function confirmDelete(item: Asset | Prefab) {
  if (!confirm(`删除「${item.name}」？此操作不可撤销。`)) return
  try {
    if (currentType.value === 'prefab') {
      await deletePrefab(item.id)
      prefabs.value = prefabs.value.filter(p => p.id !== item.id)
    } else {
      await deleteAsset(item.id)
      assets.value = assets.value.filter(a => a.id !== item.id)
    }
  } catch {
    alert('删除失败')
  }
}
</script>

<style scoped>
.ab-backdrop {
  position: fixed; inset: 0;
  background: rgba(0,0,0,0.7);
  z-index: 8000;
  display: flex; align-items: center; justify-content: center;
}

/* 弹窗尺寸 */
.ab-modal {
  width: min(94vw, 860px); height: min(88vh, 640px);
  background: #1a2235; border-radius: 8px;
  box-shadow: 0 12px 40px rgba(0,0,0,0.6);
  display: flex; flex-direction: column; overflow: hidden;
}
.ab-modal-manage {
  width: min(96vw, 1140px); height: min(90vh, 740px);
}

/* 头部 */
.ab-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid rgba(255,255,255,0.08);
  flex-shrink: 0;
}
.ab-title { font-size: 14px; font-weight: 600; color: #e0e0e0; }
.ab-header-right { display: flex; align-items: center; gap: 8px; }
.ab-pick-type-badge {
  padding: 3px 10px; border-radius: 4px;
  background: rgba(74,158,255,0.15); color: #7bbfff;
  font-size: 12px;
}
.ab-btn-upload {
  padding: 5px 14px; border: none; border-radius: 4px;
  background: #4a9eff; color: #fff; font-size: 12px; cursor: pointer;
}
.ab-btn-upload:hover { background: #3a8eef; }
.ab-close {
  background: none; border: none; color: #888;
  font-size: 20px; cursor: pointer; line-height: 1; padding: 0 4px;
}
.ab-close:hover { color: #fff; }

/* 主体 */
.ab-body { display: flex; flex: 1; overflow: hidden; }

/* 类型导航（manage 模式） */
.ab-type-nav {
  width: 80px; flex-shrink: 0;
  border-right: 1px solid rgba(255,255,255,0.06);
  padding: 6px 0;
  display: flex; flex-direction: column; gap: 2px; overflow-y: auto;
}
.ab-type-btn {
  display: flex; flex-direction: column; align-items: center;
  padding: 10px 4px; border: none;
  background: none; color: #666; cursor: pointer;
  border-radius: 6px; margin: 0 4px;
  transition: background 0.15s, color 0.15s;
  gap: 4px;
}
.ab-type-btn:hover { background: rgba(255,255,255,0.05); color: #ccc; }
.ab-type-btn.active { background: rgba(74,158,255,0.14); color: #4a9eff; }
.ab-type-icon { font-size: 18px; line-height: 1; }
.ab-type-label { font-size: 11px; }

/* 分组侧边栏 */
.ab-sidebar {
  width: 140px; flex-shrink: 0;
  border-right: 1px solid rgba(255,255,255,0.07);
  padding: 8px 0; overflow-y: auto;
}
.ab-group-item {
  padding: 7px 12px; font-size: 12px; color: #999; cursor: pointer;
  display: flex; align-items: center; gap: 4px;
  transition: background 0.15s;
  position: relative;
}
.ab-group-item:hover { background: rgba(255,255,255,0.05); color: #ddd; }
.ab-group-item.active { background: rgba(74,158,255,0.15); color: #4a9eff; }
.ab-group-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ab-group-count {
  font-size: 10px; color: #444; flex-shrink: 0;
  background: rgba(255,255,255,0.06); border-radius: 8px;
  padding: 1px 5px;
}
.ab-group-item.active .ab-group-count { color: #4a7ac0; background: rgba(74,158,255,0.12); }
.ab-group-del {
  background: none; border: none; color: #555; font-size: 13px;
  cursor: pointer; padding: 0 2px; line-height: 1;
  position: absolute; right: 6px; opacity: 0;
}
.ab-group-item:hover .ab-group-del { opacity: 1; }
.ab-group-del:hover { color: #e74c3c; }
.ab-group-add {
  padding: 7px 12px; font-size: 12px; color: #555; cursor: pointer;
  border-top: 1px solid rgba(255,255,255,0.05); margin-top: 4px;
}
.ab-group-add:hover { color: #4a9eff; }

/* 右侧主区 */
.ab-main { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
.ab-search-bar {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.06); flex-shrink: 0;
}
.ab-search {
  flex: 1; padding: 6px 10px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px; color: #ddd; font-size: 12px; outline: none;
}
.ab-search:focus { border-color: rgba(74,158,255,0.4); }
.ab-count { font-size: 11px; color: #555; white-space: nowrap; }
.ab-empty {
  flex: 1; display: flex; align-items: center; justify-content: center;
  color: #555; font-size: 13px;
}

/* 资产网格 */
.ab-grid {
  flex: 1; overflow-y: auto; min-height: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 8px; padding: 12px;
  align-content: start;
}
.ab-card {
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 6px; overflow: hidden;
  display: flex; flex-direction: column;
  cursor: default; transition: border-color 0.15s;
  position: relative;
}
.ab-card-pick { cursor: pointer; }
.ab-card-pick:hover { border-color: #4a9eff; background: rgba(74,158,255,0.08); }
.ab-card:not(.ab-card-pick):hover { border-color: rgba(255,255,255,0.2); }

.ab-thumb {
  width: 100%; aspect-ratio: 1;
  background: #0d1525;
  display: flex; align-items: center; justify-content: center; overflow: hidden;
}
.ab-thumb img { width: 100%; height: 100%; object-fit: cover; }
.ab-thumb-icon { font-size: 30px; opacity: 0.25; }

.ab-prefab-badge {
  position: absolute; bottom: 22px; right: 4px;
  font-size: 9px; padding: 1px 4px; border-radius: 3px; font-weight: 600;
}
.badge-static  { background: rgba(120,120,120,0.4); color: #aaa; }
.badge-dynamic { background: rgba(74,158,255,0.3);  color: #7bbfff; }

.ab-card-name {
  padding: 4px 6px; font-size: 11px; color: #aaa;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

.ab-card-actions {
  position: absolute; top: 4px; right: 4px;
  display: none; gap: 2px;
}
.ab-card:hover .ab-card-actions { display: flex; }
.ab-card-actions button {
  background: rgba(0,0,0,0.65); border: none;
  border-radius: 3px; padding: 3px 5px;
  font-size: 12px; cursor: pointer; line-height: 1; color: #ccc;
}
.ab-card-actions button:hover { background: rgba(0,0,0,0.9); color: #fff; }

/* 分页条 */
.ab-pagination {
  display: flex; align-items: center; gap: 3px;
  padding: 6px 12px; flex-shrink: 0;
  border-top: 1px solid rgba(255,255,255,0.06);
}
.ab-page-btn {
  min-width: 28px; height: 26px; padding: 0 6px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.09);
  border-radius: 4px; color: #888; font-size: 12px;
  cursor: pointer; transition: background 0.12s, color 0.12s;
}
.ab-page-btn:hover:not(:disabled) { background: rgba(255,255,255,0.1); color: #ddd; }
.ab-page-btn:disabled { opacity: 0.3; cursor: default; }
.ab-page-btn-active {
  background: rgba(74,158,255,0.2) !important;
  border-color: rgba(74,158,255,0.45) !important;
  color: #4a9eff !important;
}
.ab-page-ellipsis { border-color: transparent !important; background: none !important; }
.ab-page-info {
  margin-left: auto; font-size: 11px; color: #555;
  white-space: nowrap;
}

/* 底部提示 */
.ab-footer {
  padding: 6px 16px; font-size: 11px; color: #444;
  border-top: 1px solid rgba(255,255,255,0.05); flex-shrink: 0;
}
</style>
