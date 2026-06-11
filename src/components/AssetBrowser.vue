<template>
  <div v-if="visible" class="ab-backdrop" @click.self="mode === 'pick' && $emit('close')">
    <div class="ab-modal" :class="{ 'ab-modal-manage': mode === 'manage' }">

      <!-- 头部 -->
      <div class="ab-header">
        <div class="ab-header-left">
          <span>{{ headerTitle }}</span>
          <div class="ab-type-tabs" v-if="mode === 'manage'">
            <button :class="{ active: activeType === 'icon' }" @click="activeType = 'icon'">图标</button>
            <button :class="{ active: activeType === 'model' }" @click="activeType = 'model'">模型</button>
            <button :class="{ active: activeType === 'image' }" @click="activeType = 'image'">图片</button>
            <button :class="{ active: activeType === 'video' }" @click="activeType = 'video'">视频</button>
            <button :class="{ active: activeType === 'audio' }" @click="activeType = 'audio'">音频</button>
            <button :class="{ active: activeType === 'prefab' }" @click="activeType = 'prefab'">预制体</button>
          </div>
        </div>
        <div class="ab-header-right">
          <button v-if="currentType !== 'prefab'" class="ab-btn-upload" @click="openUpload(currentType as AssetType)">
            ＋ 上传
          </button>
          <button class="ab-close" @click="$emit('close')">×</button>
        </div>
      </div>

      <div class="ab-body">
        <!-- 左侧：分组列表 -->
        <div class="ab-sidebar">
          <div class="ab-group-item" :class="{ active: selectedGroup === null }"
            @click="selectedGroup = null"
            @dragover.prevent
            @drop="onGroupDrop($event, null)">
            全部
          </div>
          <div v-for="g in currentGroups" :key="g"
            class="ab-group-item" :class="{ active: selectedGroup === g }"
            @click="selectedGroup = g"
            @dragover.prevent
            @drop="onGroupDrop($event, g)">
            {{ g }}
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
            <input class="ab-search" v-model="query" placeholder="搜索…" />
            <span class="ab-count">{{ filtered.length }} 个</span>
          </div>

          <!-- 空状态 -->
          <div v-if="loading" class="ab-empty">加载中…</div>
          <div v-else-if="filtered.length === 0" class="ab-empty">
            {{ query ? '没有匹配的资产' : '暂无资产，点击「上传」添加' }}
          </div>

          <!-- 资产网格 -->
          <div v-else class="ab-grid">
            <div v-for="item in filtered" :key="item.id"
              class="ab-card"
              :class="{ 'ab-card-pick': mode === 'pick' }"
              :draggable="mode === 'manage' && currentType !== 'prefab'"
              @dragstart="currentType !== 'prefab' && onDragStart($event, item as Asset)"
              @click="onCardClick(item)">

              <!-- 缩略图 -->
              <div class="ab-thumb">
                <img v-if="item.thumbnail" :src="item.thumbnail" />
                <span v-else class="ab-thumb-icon">
                  {{ thumbIcon(item) }}
                </span>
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
                <button @click.stop="startRename(item)" title="重命名">✏️</button>
                <button @click.stop="confirmDelete(item)" title="删除">🗑</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- manage 模式：拖拽提示 -->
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

  <!-- 重命名对话框 -->
  <div v-if="renameTarget" class="ab-rename-backdrop" @click.self="renameTarget = null">
    <div class="ab-rename-modal">
      <div class="ab-rename-title">重命名</div>
      <input class="ab-input" v-model="renameName" @keydown.enter="saveRename" @keydown.esc="renameTarget = null" />
      <div class="ab-rename-actions">
        <button class="ab-btn-gray" @click="renameTarget = null">取消</button>
        <button class="ab-btn-primary" @click="saveRename">确定</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { fetchAssets, updateAsset, deleteAsset, type Asset, type AssetType } from '../api/assets'
import { fetchPrefabs, updatePrefab, deletePrefab, type Prefab } from '../api/prefabs'
import AssetUploadDialog from './AssetUploadDialog.vue'

const props = defineProps<{
  visible: boolean
  mode: 'pick' | 'manage'
  pickType?: AssetType | 'prefab'
}>()

const emit = defineEmits<{
  close: []
  select: [item: Asset | Prefab]
}>()

// ── 状态 ──────────────────────────────────────────────────
const loading       = ref(false)
const assets        = ref<Asset[]>([])
const prefabs       = ref<Prefab[]>([])
const query         = ref('')
const selectedGroup = ref<string | null>(null)
const activeType    = ref<AssetType | 'prefab'>('icon')

const currentType = computed<AssetType | 'prefab'>(() =>
  props.mode === 'pick' ? (props.pickType ?? 'icon') : activeType.value
)

const headerTitle = computed(() => {
  if (props.mode === 'manage') return '资产库'
  if (props.pickType === 'prefab') return '选择预制体'
  if (props.pickType === 'icon') return '选择图标'
  if (props.pickType === 'image') return '选择图片'
  if (props.pickType === 'video') return '选择视频'
  if (props.pickType === 'audio') return '选择音频'
  return '选择模型'
})

// 当前类型的所有分组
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

// 过滤后的列表（Asset | Prefab 联合）
const filtered = computed<(Asset | Prefab)[]>(() => {
  const q = query.value.trim().toLowerCase()
  if (currentType.value === 'prefab') {
    let list: Prefab[] = [...prefabs.value]
    if (selectedGroup.value) list = list.filter(p => p.group === selectedGroup.value)
    if (q) list = list.filter(p => p.name.toLowerCase().includes(q))
    return list
  }
  let list = assets.value.filter(a => a.type === currentType.value)
  if (selectedGroup.value) list = list.filter(a => a.group === selectedGroup.value)
  if (q) list = list.filter(a => a.name.toLowerCase().includes(q))
  return list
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
    assets.value = a
    prefabs.value = p
  } finally {
    loading.value = false
  }
}

function reset() {
  query.value = ''
  selectedGroup.value = null
}

// ── 上传 ──────────────────────────────────────────────────
const uploadVisible = ref(false)
const uploadType    = ref<AssetType>('icon')

function openUpload(type: AssetType) {
  uploadType.value = type
  uploadVisible.value = true
}

function onUploaded(asset: Asset) {
  assets.value.unshift(asset)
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
  const type = (item as Asset).type
  if (type === 'model') return '📦'
  if (type === 'video') return '▶'
  if (type === 'audio') return '♪'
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
      .forEach(p => {
        p.group = undefined
        updatePrefab(p.id, { group: '' }).catch(console.error)
      })
  } else {
    assets.value
      .filter(a => a.group === group)
      .forEach(a => {
        a.group = undefined
        updateAsset(a.id, { group: '' }).catch(console.error)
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
  const newGroup = group ?? ''
  dragAsset.group = group ?? undefined
  updateAsset(dragAsset.id, { group: newGroup }).catch(console.error)
  dragAsset = null
}

// ── 重命名 ────────────────────────────────────────────────
const renameTarget = ref<Asset | Prefab | null>(null)
const renameName   = ref('')

function startRename(item: Asset | Prefab) {
  renameTarget.value = item
  renameName.value = item.name
}

async function saveRename() {
  if (!renameTarget.value) return
  const name = renameName.value.trim()
  if (!name) return
  try {
    if (currentType.value === 'prefab') {
      const updated = await updatePrefab(renameTarget.value.id, { name })
      const idx = prefabs.value.findIndex(p => p.id === updated.id)
      if (idx >= 0) prefabs.value[idx] = { ...prefabs.value[idx], name: updated.name }
    } else {
      const updated = await updateAsset(renameTarget.value.id, { name })
      const idx = assets.value.findIndex(a => a.id === updated.id)
      if (idx >= 0) assets.value[idx] = updated
    }
  } catch {
    alert('重命名失败')
  }
  renameTarget.value = null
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
.ab-modal {
  width: 680px; height: 520px; max-width: 94vw; max-height: 90vh;
  background: #1a2235; border-radius: 8px;
  box-shadow: 0 12px 40px rgba(0,0,0,0.6);
  display: flex; flex-direction: column; overflow: hidden;
}
.ab-modal-manage { width: 820px; height: 580px; }

/* 头部 */
.ab-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid rgba(255,255,255,0.08);
  flex-shrink: 0;
}
.ab-header-left { display: flex; align-items: center; gap: 14px; }
.ab-header-left > span { font-size: 14px; font-weight: 600; color: #e0e0e0; }
.ab-header-right { display: flex; align-items: center; gap: 8px; }
.ab-type-tabs { display: flex; gap: 4px; }
.ab-type-tabs button {
  padding: 4px 12px; border: none; border-radius: 4px;
  background: rgba(255,255,255,0.06); color: #888; font-size: 12px; cursor: pointer;
}
.ab-type-tabs button.active { background: #4a9eff; color: #fff; }
.ab-btn-upload {
  padding: 5px 12px; border: none; border-radius: 4px;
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

/* 左侧分组 */
.ab-sidebar {
  width: 140px; flex-shrink: 0;
  border-right: 1px solid rgba(255,255,255,0.07);
  padding: 8px 0; overflow-y: auto;
}
.ab-group-item {
  padding: 7px 14px; font-size: 12px; color: #999; cursor: pointer;
  display: flex; align-items: center; justify-content: space-between;
  transition: background 0.15s;
}
.ab-group-item:hover { background: rgba(255,255,255,0.05); color: #ddd; }
.ab-group-item.active { background: rgba(74,158,255,0.15); color: #4a9eff; }
.ab-group-del {
  background: none; border: none; color: #555; font-size: 13px;
  cursor: pointer; padding: 0 2px; line-height: 1; opacity: 0;
}
.ab-group-item:hover .ab-group-del { opacity: 1; }
.ab-group-del:hover { color: #e74c3c; }
.ab-group-add {
  padding: 7px 14px; font-size: 12px; color: #555; cursor: pointer;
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
  flex: 1; padding: 5px 9px;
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
  flex: 1; overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 8px; padding: 10px;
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
.ab-card:not(.ab-card-pick):hover { border-color: rgba(255,255,255,0.18); }

.ab-thumb {
  width: 100%; aspect-ratio: 1;
  background: #0d1525;
  display: flex; align-items: center; justify-content: center; overflow: hidden;
}
.ab-thumb img { width: 100%; height: 100%; object-fit: cover; }
.ab-thumb-icon { font-size: 28px; opacity: 0.3; }

.ab-prefab-badge {
  position: absolute; bottom: 22px; right: 4px;
  font-size: 9px; padding: 1px 4px; border-radius: 3px; font-weight: 600;
}
.badge-static { background: rgba(120,120,120,0.4); color: #aaa; }
.badge-dynamic { background: rgba(74,158,255,0.3); color: #7bbfff; }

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
  background: rgba(0,0,0,0.6); border: none;
  border-radius: 3px; padding: 2px 4px;
  font-size: 11px; cursor: pointer; line-height: 1;
}
.ab-card-actions button:hover { background: rgba(0,0,0,0.85); }

/* 底部提示 */
.ab-footer {
  padding: 6px 16px; font-size: 11px; color: #444;
  border-top: 1px solid rgba(255,255,255,0.05); flex-shrink: 0;
}

/* 重命名弹窗 */
.ab-rename-backdrop {
  position: fixed; inset: 0; z-index: 9500;
  background: rgba(0,0,0,0.5);
  display: flex; align-items: center; justify-content: center;
}
.ab-rename-modal {
  background: #1a2235; border-radius: 8px; padding: 20px;
  width: 300px; display: flex; flex-direction: column; gap: 12px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.5);
}
.ab-rename-title { font-size: 14px; font-weight: 600; color: #e0e0e0; }
.ab-input {
  padding: 7px 10px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px; color: #ddd; font-size: 13px; outline: none;
}
.ab-input:focus { border-color: rgba(74,158,255,0.5); }
.ab-rename-actions { display: flex; gap: 8px; }
.ab-btn-primary, .ab-btn-gray {
  flex: 1; padding: 8px; border: none;
  border-radius: 5px; font-size: 12px; cursor: pointer;
}
.ab-btn-primary { background: #4a9eff; color: #fff; }
.ab-btn-primary:hover { background: #3a8eef; }
.ab-btn-gray { background: rgba(255,255,255,0.08); color: #bbb; }
.ab-btn-gray:hover { background: rgba(255,255,255,0.13); }
</style>
