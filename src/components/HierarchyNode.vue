<template>
  <div class="hierarchy-node">
    <!-- 上方插入指示线 -->
    <div
      v-if="dropIndicator === 'before'"
      class="drop-indicator"
      :style="{ marginLeft: `${depth * 16 + 6}px` }"
    ></div>

    <!-- 节点行 -->
    <div
      class="node-row"
      :class="{
        selected: object.id === selectedId,
        'has-match': hasMatch && searchQuery,
        'no-match': !hasMatch && searchQuery,
        'drag-over-inside': dropIndicator === 'inside',
        'is-hidden': isHidden,
        'is-fixed': isCamera
      }"
      :style="{ paddingLeft: `${depth * 16 + 6}px` }"
      :draggable="!isCamera"
      @click="emit('select', object.id)"
      @dblclick.stop="emit('focus', object.id)"
      @contextmenu.prevent="showContextMenu"
      @dragstart="onDragStart"
      @dragend="onDragEnd"
      @dragover.prevent="onDragOver"
      @dragleave="onDragLeave"
      @drop.prevent="onDrop"
    >
      <!-- 展开/折叠箭头 -->
      <span
        class="expand-btn"
        :class="{ invisible: !hasChildren }"
        @click.stop="expanded = !expanded"
      >{{ expanded ? '▾' : '▸' }}</span>

      <!-- 图标 -->
      <span class="node-icon">{{ nodeIcon }}</span>

      <!-- 名称 -->
      <span v-if="!renaming" class="node-name">
        <template v-if="searchQuery && hasDirectMatch">
          <span v-html="highlightedName"></span>
        </template>
        <template v-else>{{ object.name }}</template>
      </span>
      <input
        v-else
        ref="renameInput"
        class="rename-input"
        :value="object.name"
        @blur="commitRename"
        @keydown.enter="commitRename"
        @keydown.esc="renaming = false"
        @click.stop
      />

      <!-- 锁图标（锚定到时间轴） -->
      <span
        v-if="!isCamera"
        class="pin-btn"
        :class="{ 'is-pinned': isPinned }"
        :title="isPinned ? '取消时间轴锚定' : '锚定到时间轴'"
        @click.stop="emit('toggle-pinned', object.id)"
      >{{ isPinned ? '🔒' : '🔓' }}</span>

      <!-- 眼睛图标（hover 时显示，隐藏时常驻） -->
      <span
        class="eye-btn"
        :class="{ 'eye-hidden': isHidden }"
        :title="isHidden ? '显示对象' : '隐藏对象'"
        @click.stop="emit('toggle-hidden', object.id)"
      >{{ isHidden ? '🙈' : '👁' }}</span>
    </div>

    <!-- 子对象（递归） -->
    <template v-if="expanded && hasChildren">
      <HierarchyNode
        v-for="child in object.children"
        :key="child.id"
        :object="child"
        :selected-id="selectedId"
        :search-query="searchQuery"
        :depth="depth + 1"
        :hidden-ids="hiddenIds"
        :pinned-ids="pinnedIds"
        :is-top-level="false"
        @select="emit('select', $event)"
        @focus="emit('focus', $event)"
        @create-object="emit('create-object', $event)"
        @delete="emit('delete', $event)"
        @rename="emit('rename', $event)"
        @reparent="emit('reparent', $event)"
        @toggle-hidden="emit('toggle-hidden', $event)"
        @toggle-pinned="emit('toggle-pinned', $event)"
        @create-prefab="emit('create-prefab', $event)"
        @update-prefab="emit('update-prefab', $event)"
        @detach-prefab="emit('detach-prefab', $event)"
      />
    </template>

    <!-- 下方插入指示线 -->
    <div
      v-if="dropIndicator === 'after'"
      class="drop-indicator"
      :style="{ marginLeft: `${depth * 16 + 6}px` }"
    ></div>

    <!-- 右键菜单 -->
    <Teleport to="body">
      <div
        v-if="contextMenuVisible"
        class="context-menu"
        :style="{ top: contextMenuY + 'px', left: contextMenuX + 'px' }"
        @click.stop
      >
        <button v-if="!isCamera" class="ctx-item" @click="onCtxCreateObject">＋ 添加附属对象</button>
        <div v-if="!isCamera" class="ctx-sep"></div>
        <button class="ctx-item" @click="startRename(); contextMenuVisible = false">✏ 重命名</button>
        <button class="ctx-item" @click="onCtxCreatePrefab">🧩 创建预制体</button>
        <button v-if="object.meta.prefabId" class="ctx-item" @click="onCtxUpdatePrefab">↥ 更新来源预制体</button>
        <button v-if="object.meta.prefabId" class="ctx-item" @click="onCtxDetachPrefab">⛓ 清除预制体来源</button>
        <div v-if="!isCamera" class="ctx-sep"></div>
        <button v-if="!isCamera" class="ctx-item ctx-item-danger" @click="onCtxDelete">🗑 删除</button>
      </div>
      <div v-if="contextMenuVisible" class="context-menu-mask" @click="contextMenuVisible = false" @contextmenu.prevent="contextMenuVisible = false"></div>
    </Teleport>
  </div>
</template>

<script lang="ts">
let currentHierarchyDragId: string | null = null
</script>

<script setup lang="ts">
import { ref, computed, nextTick, watch, onMounted, onUnmounted } from 'vue'
import type { SceneObject } from '../types/project'

const props = defineProps<{
  object:       SceneObject
  selectedId:   string | null
  searchQuery:  string
  depth:        number
  hiddenIds:    Set<string>
  pinnedIds?:   Set<string>
  isTopLevel?:  boolean   // 是否为顶层对象（可以显示锚定图标）
}>()

const emit = defineEmits<{
  'select':          [id: string]
  'focus':           [id: string]
  'create-object':   [parentId?: string]
  'delete':          [id: string]
  'rename':          [payload: [id: string, name: string]]
  'reparent':        [payload: { id: string; targetId: string; position: 'before' | 'after' | 'inside' }]
  'toggle-hidden':   [id: string]
  'toggle-pinned':   [id: string]
  'create-prefab':   [id: string]
  'update-prefab':   [id: string]
  'detach-prefab':   [id: string]
}>()

// ─── 展开/折叠 ────────────────────────────────────────────
const hasChildren = computed(() => !!props.object.children?.length)
const expanded = ref(true)

const isHidden  = computed(() => props.hiddenIds.has(props.object.id))
const isCamera  = computed(() => props.object.space === 'camera' || !!props.object.components?.some(c => c.type === 'camera'))
const isPinned  = computed(() => props.pinnedIds?.has(props.object.id) ?? false)

// 搜索时自动展开有匹配子孙的节点
watch(() => props.searchQuery, (q) => {
  if (q) expanded.value = true
})

// ─── 搜索匹配 ─────────────────────────────────────────────
const hasDirectMatch = computed(() => {
  if (!props.searchQuery) return false
  const q = props.searchQuery.toLowerCase()
  return props.object.name.toLowerCase().includes(q) ||
    (props.object.meta.semanticType?.toLowerCase().includes(q) ?? false)
})

const hasMatch = computed(() => {
  if (!props.searchQuery) return true
  if (hasDirectMatch.value) return true
  return props.object.children?.some(c => childHasMatch(c, props.searchQuery)) ?? false
})

function childHasMatch(obj: SceneObject, q: string): boolean {
  const ql = q.toLowerCase()
  if (obj.name.toLowerCase().includes(ql)) return true
  if (obj.meta.semanticType?.toLowerCase().includes(ql)) return true
  return obj.children?.some(c => childHasMatch(c, q)) ?? false
}

const highlightedName = computed(() => {
  if (!props.searchQuery) return props.object.name
  const q = props.searchQuery
  const idx = props.object.name.toLowerCase().indexOf(q.toLowerCase())
  if (idx < 0) return props.object.name
  return (
    props.object.name.slice(0, idx) +
    `<mark>${props.object.name.slice(idx, idx + q.length)}</mark>` +
    props.object.name.slice(idx + q.length)
  )
})

// ─── 图标 ─────────────────────────────────────────────────
const nodeIcon = computed(() => {
  if (props.object.meta.prefabId) return '🧩'
  if (props.object.space === 'camera') return '📷'
  const comps = props.object.components
  if (!comps?.length) return '📁'  // 纯容器/分组
  const types = comps.map(c => c.type)
  if (types.includes('circle') || types.includes('rings')) return '⬤'
  if (types.includes('polygon')) return '⬡'
  if (types.includes('line') || types.includes('railway') || types.includes('blockade')) return '─'
  if (types.includes('icon')) return '🖼'
  if (types.includes('model')) return '🧊'
  if (types.includes('media')) return '▣'
  if (types.includes('screen-label')) return '▤'
  if (types.includes('geo')) return '🌐'
  if (types.includes('label')) return '🏷'
  return '◆'
})

// ─── 重命名 ───────────────────────────────────────────────
const renaming = ref(false)
const renameInput = ref<HTMLInputElement>()

async function startRename() {
  renaming.value = true
  await nextTick()
  renameInput.value?.select()
}

function commitRename(e: Event) {
  const val = (e.target as HTMLInputElement).value.trim()
  if (val && val !== props.object.name) {
    emit('rename', [props.object.id, val])
  }
  renaming.value = false
}

// ─── 右键菜单 ─────────────────────────────────────────────
const contextMenuVisible = ref(false)
const contextMenuX = ref(0)
const contextMenuY = ref(0)

function showContextMenu(e: MouseEvent) {
  emit('select', props.object.id)
  contextMenuX.value = e.clientX
  contextMenuY.value = e.clientY
  contextMenuVisible.value = true
}

function onCtxCreateObject() {
  emit('create-object', props.object.id)
  contextMenuVisible.value = false
}


function onCtxDelete() {
  if (confirm(`确认删除「${props.object.name}」${hasChildren.value ? '及其所有子对象' : ''}？`)) {
    emit('delete', props.object.id)
  }
  contextMenuVisible.value = false
}

function onCtxCreatePrefab() {
  emit('create-prefab', props.object.id)
  contextMenuVisible.value = false
}

function onCtxUpdatePrefab() {
  emit('update-prefab', props.object.id)
  contextMenuVisible.value = false
}

function onCtxDetachPrefab() {
  emit('detach-prefab', props.object.id)
  contextMenuVisible.value = false
}

// ─── 拖拽改层级 ───────────────────────────────────────────
const DRAG_ID_KEY = 'hierarchy/objectid'
type DropIndicator = 'before' | 'inside' | 'after' | null
const dropIndicator = ref<DropIndicator>(null)

function onDragStart(e: DragEvent) {
  if (isCamera.value) {
    e.preventDefault()
    return
  }
  e.dataTransfer!.effectAllowed = 'move'
  e.dataTransfer!.setData(DRAG_ID_KEY, props.object.id)
  currentHierarchyDragId = props.object.id
  // 延迟一帧让浏览器截图后再加半透明
  setTimeout(() => {
    const el = (e.target as HTMLElement).closest('.node-row') as HTMLElement | null
    if (el) el.style.opacity = '0.4'
  }, 0)
}

function onDragEnd(e: DragEvent) {
  const el = (e.target as HTMLElement).closest('.node-row') as HTMLElement | null
  if (el) el.style.opacity = ''
  dropIndicator.value = null
  currentHierarchyDragId = null
}

function onDragOver(e: DragEvent) {
  // dragover 时 getData 返回空字符串，用模块级变量判断
  if (!e.dataTransfer?.types.includes(DRAG_ID_KEY)) return
  if (!currentHierarchyDragId || currentHierarchyDragId === props.object.id) return
  if (isCamera.value) return

  const el = e.currentTarget as HTMLElement
  const rect = el.getBoundingClientRect()
  const y = e.clientY - rect.top
  const h = rect.height

  if (y < h * 0.25) {
    dropIndicator.value = 'before'
  } else if (y > h * 0.75) {
    dropIndicator.value = 'after'
  } else {
    dropIndicator.value = 'inside'
  }
}

function onDragLeave() {
  dropIndicator.value = null
}

function onDrop(e: DragEvent) {
  const dragId = e.dataTransfer?.getData(DRAG_ID_KEY)
  if (!dragId || dragId === props.object.id || isCamera.value) {
    dropIndicator.value = null
    return
  }

  const indicator = dropIndicator.value
  dropIndicator.value = null

  if (indicator === 'inside') {
    // 成为 object 的子节点（追加到末尾）
    emit('reparent', { id: dragId, targetId: props.object.id, position: 'inside' })
  } else if (indicator === 'before') {
    // 成为 object 的前一个兄弟
    emit('reparent', { id: dragId, targetId: props.object.id, position: 'before' })
  } else if (indicator === 'after') {
    // 成为 object 的后一个兄弟
    emit('reparent', { id: dragId, targetId: props.object.id, position: 'after' })
  }
}

// 点击外部关闭菜单
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') contextMenuVisible.value = false
}
onMounted(() => document.addEventListener('keydown', onKeydown))
onUnmounted(() => document.removeEventListener('keydown', onKeydown))
</script>

<style scoped>
.hierarchy-node { user-select: none; }

.node-row {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  cursor: pointer;
  border-radius: 3px;
  margin: 0 4px;
  padding-right: 6px;
  transition: background 0.1s;
}
.node-row:hover { background: rgba(255,255,255,0.07); }
.node-row.selected { background: rgba(74,158,255,0.2); }
.node-row.selected:hover { background: rgba(74,158,255,0.28); }
.node-row.no-match { opacity: 0.3; }
.node-row.is-fixed .node-name { font-weight: 600; }
.node-row.drag-over-inside {
  background: rgba(74,158,255,0.15);
  border: 1px dashed rgba(74,158,255,0.6);
}

.drop-indicator {
  height: 2px;
  background: #4a9eff;
  margin: 0 4px;
  border-radius: 1px;
  box-shadow: 0 0 4px rgba(74,158,255,0.8);
}

.expand-btn {
  width: 14px;
  font-size: 10px;
  color: rgba(255,255,255,0.4);
  flex-shrink: 0;
  text-align: center;
  line-height: 1;
}
.expand-btn.invisible { visibility: hidden; }
.expand-btn:hover { color: rgba(255,255,255,0.8); }

.node-icon {
  font-size: 12px;
  flex-shrink: 0;
  width: 16px;
  text-align: center;
}

.node-name {
  flex: 1;
  font-size: 12px;
  color: #d0d0d0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.node-row.selected .node-name { color: #fff; }
.node-row.is-hidden .node-name { opacity: 0.4; }
.node-row.is-hidden .node-icon { opacity: 0.4; }

/* 锚定图标：锚定时常驻，否则 hover 显示 */
.pin-btn {
  font-size: 10px;
  width: 16px;
  text-align: center;
  flex-shrink: 0;
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.1s;
  line-height: 1;
  filter: grayscale(1);
}
.node-row:hover .pin-btn { opacity: 0.45; filter: grayscale(0.5); }
.node-row:hover .pin-btn:hover { opacity: 1; filter: grayscale(0); }
.pin-btn.is-pinned { opacity: 1; filter: grayscale(0); }

/* 眼睛按钮：默认隐藏，hover 行时显示；隐藏状态时常驻 */
.eye-btn {
  font-size: 11px;
  width: 18px;
  text-align: center;
  flex-shrink: 0;
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.1s;
  line-height: 1;
}
.node-row:hover .eye-btn { opacity: 0.5; }
.node-row:hover .eye-btn:hover { opacity: 1; }
.eye-btn.eye-hidden { opacity: 0.7; }
.node-row:hover .eye-btn.eye-hidden { opacity: 1; }

:deep(mark) {
  background: rgba(255,200,0,0.35);
  color: #ffe066;
  border-radius: 2px;
  padding: 0 1px;
}

.rename-input {
  flex: 1;
  background: #2a3a5a;
  border: 1px solid #4a9eff;
  border-radius: 3px;
  color: #fff;
  font-size: 12px;
  padding: 1px 4px;
  outline: none;
  min-width: 0;
}

/* ─── 右键菜单 ─────────────────────────────────────────── */
.context-menu-mask {
  position: fixed;
  inset: 0;
  z-index: 999;
}
.context-menu {
  position: fixed;
  z-index: 1000;
  background: #1e2a3a;
  border: 1px solid rgba(255,255,255,0.15);
  border-radius: 6px;
  padding: 4px;
  min-width: 150px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.5);
}
.ctx-item {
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
}
.ctx-item:hover { background: rgba(255,255,255,0.1); color: #fff; }
.ctx-item-danger { color: #e74c3c; }
.ctx-item-danger:hover { background: rgba(231,76,60,0.15); }
.ctx-sep {
  height: 1px;
  background: rgba(255,255,255,0.08);
  margin: 3px 4px;
}
</style>
