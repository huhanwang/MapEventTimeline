<template>
  <div class="hierarchy-panel">
    <!-- 搜索框 + 操作按钮 -->
    <div class="hierarchy-header">
      <div class="search-box">
        <span class="search-icon">🔍</span>
        <input
          v-model="searchQuery"
          class="search-input"
          placeholder="搜索对象..."
        />
        <button v-if="searchQuery" class="search-clear" @click="searchQuery = ''">✕</button>
      </div>
      <div class="header-actions">
        <button class="action-btn" title="新建对象" @click="emit('create-object')">＋</button>
      </div>
    </div>

    <!-- 对象树 -->
    <div class="hierarchy-tree" ref="treeEl">
      <div v-if="!objects?.length" class="tree-empty">暂无对象</div>
      <template v-else>

        <!-- 搜索模式：扁平显示所有匹配项 -->
        <template v-if="searchQuery">
          <HierarchyNode
            v-for="obj in searchResults"
            :key="obj.id"
            :object="obj"
            :selected-id="selectedId"
            :search-query="searchQuery"
            :depth="0"
            :hidden-ids="hiddenIds"
            :pinned-ids="pinnedIds"
            :is-top-level="isTopLevelObj(obj)"
            v-on="nodeEvents"
          />
        </template>

        <!-- 正常模式：按分组显示 -->
        <template v-else>
          <!-- 相机/系统对象置顶，不参与分组 -->
          <HierarchyNode
            v-for="obj in cameraObjects"
            :key="obj.id"
            :object="obj"
            :selected-id="selectedId"
            :search-query="''"
            :depth="0"
            :hidden-ids="hiddenIds"
            :pinned-ids="pinnedIds"
            :is-top-level="false"
            v-on="nodeEvents"
          />

          <!-- 分组 -->
          <template v-for="group in groupEntries" :key="group.name">
            <div class="group-header" @click="toggleGroup(group.name)">
              <span class="group-arrow">{{ collapsedGroups.has(group.name) ? '▸' : '▾' }}</span>
              <span class="group-name">{{ group.name }}</span>
              <span class="group-count">{{ group.objects.length }}</span>
            </div>
            <template v-if="!collapsedGroups.has(group.name)">
              <HierarchyNode
                v-for="obj in group.objects"
                :key="obj.id"
                :object="obj"
                :selected-id="selectedId"
                :search-query="''"
                :depth="0"
                :hidden-ids="hiddenIds"
                :pinned-ids="pinnedIds"
                :is-top-level="true"
                v-on="nodeEvents"
              />
            </template>
          </template>
        </template>

      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import type { SceneObject } from '../types/project'
import HierarchyNode from './HierarchyNode.vue'
import { getObjectGroup, mergeGroups, DEFAULT_GROUP } from '../config/groups'

const props = defineProps<{
  objects?:   SceneObject[]
  selectedId: string | null
  hiddenIds:  Set<string>
  pinnedIds?: Set<string>
}>()

const emit = defineEmits<{
  'select':          [id: string]
  'focus':           [id: string]
  'create-object':   [parentId?: string]
  'delete':          [id: string]
  'rename':          [id: string, name: string]
  'reparent':        [payload: { id: string; targetId: string; position: 'before' | 'after' | 'inside' }]
  'toggle-hidden':   [id: string]
  'toggle-pinned':   [id: string]
  'create-prefab':   [id: string]
  'update-prefab':   [id: string]
  'detach-prefab':   [id: string]
}>()

// 统一的节点事件转发对象（避免模板里重复写）
const nodeEvents = {
  select:       (id: string)  => emit('select', id),
  focus:        (id: string)  => emit('focus', id),
  'create-object': (parentId?: string) => emit('create-object', parentId),
  delete:       (id: string)  => emit('delete', id),
  rename:       (payload: [string, string]) => emit('rename', payload[0], payload[1]),
  reparent:     (payload: any) => emit('reparent', payload),
  'toggle-hidden': (id: string) => emit('toggle-hidden', id),
  'toggle-pinned': (id: string) => emit('toggle-pinned', id),
  'create-prefab': (id: string) => emit('create-prefab', id),
  'update-prefab': (id: string) => emit('update-prefab', id),
  'detach-prefab': (id: string) => emit('detach-prefab', id),
}

const searchQuery    = ref('')
const treeEl         = ref<HTMLElement>()
const collapsedGroups = ref<Set<string>>(new Set())

function isCameraObject(obj: SceneObject): boolean {
  return obj.space === 'camera' || !!obj.components?.some(c => c.type === 'camera')
}

function isTopLevelObj(obj: SceneObject): boolean {
  // 搜索模式下，顶层对象 = 不在任何其他对象的 children 里
  const allObjs = props.objects ?? []
  for (const o of allObjs) {
    if (o.children?.some(c => c.id === obj.id)) return false
  }
  return true
}

const cameraObjects = computed(() =>
  (props.objects ?? []).filter(o => isCameraObject(o))
)

const nonCameraObjects = computed(() =>
  (props.objects ?? []).filter(o => !isCameraObject(o))
)

// 收集自定义分组名
const customGroupNames = computed(() => {
  const names: string[] = []
  for (const obj of nonCameraObjects.value) {
    const g = obj.meta.group
    if (g) names.push(g)
  }
  return names
})

// 按分组归类对象
const groupEntries = computed(() => {
  const order = mergeGroups(customGroupNames.value)
  const map = new Map<string, SceneObject[]>()
  for (const g of order) map.set(g, [])
  for (const obj of nonCameraObjects.value) {
    const g = getObjectGroup(obj.meta)
    if (!map.has(g)) map.set(g, [])
    map.get(g)!.push(obj)
  }
  // 只返回有对象的分组
  return order
    .map(name => ({ name, objects: map.get(name) ?? [] }))
    .filter(g => g.objects.length > 0)
})

// 搜索结果
function objectMatchesSearch(obj: SceneObject, query: string): boolean {
  const q = query.toLowerCase()
  if (obj.name.toLowerCase().includes(q)) return true
  if (obj.meta.semanticType?.toLowerCase().includes(q)) return true
  if (obj.meta.group?.toLowerCase().includes(q)) return true
  if (obj.children?.some(c => objectMatchesSearch(c, q))) return true
  return false
}

const searchResults = computed(() => {
  if (!searchQuery.value || !props.objects) return []
  return props.objects.filter(o => objectMatchesSearch(o, searchQuery.value))
})

function toggleGroup(name: string) {
  if (collapsedGroups.value.has(name)) collapsedGroups.value.delete(name)
  else collapsedGroups.value.add(name)
}
</script>

<style scoped>
.hierarchy-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #161a2e;
  overflow: hidden;
}

.hierarchy-header {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 6px 5px;
  border-bottom: 1px solid rgba(255,255,255,0.07);
  flex-shrink: 0;
}

.search-box {
  flex: 1;
  display: flex;
  align-items: center;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px;
  padding: 0 6px;
  gap: 4px;
  min-width: 0;
}
.search-icon { font-size: 11px; opacity: 0.5; flex-shrink: 0; }
.search-input {
  flex: 1;
  background: transparent;
  border: none;
  outline: none;
  color: #e0e0e0;
  font-size: 12px;
  padding: 4px 0;
  min-width: 0;
}
.search-input::placeholder { color: rgba(255,255,255,0.25); }
.search-clear {
  background: none;
  border: none;
  color: rgba(255,255,255,0.3);
  cursor: pointer;
  font-size: 10px;
  padding: 0;
  flex-shrink: 0;
}
.search-clear:hover { color: rgba(255,255,255,0.7); }

.header-actions {
  display: flex;
  gap: 2px;
  flex-shrink: 0;
}
.action-btn {
  width: 24px;
  height: 24px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px;
  color: rgba(255,255,255,0.6);
  font-size: 13px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.action-btn:hover { background: rgba(255,255,255,0.12); color: #fff; }

.hierarchy-tree {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 4px 0;
  scrollbar-width: thin;
  scrollbar-color: rgba(255,255,255,0.12) transparent;
}
.hierarchy-tree::-webkit-scrollbar { width: 4px; }
.hierarchy-tree::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 2px; }

.tree-empty {
  padding: 16px 12px;
  font-size: 12px;
  color: rgba(255,255,255,0.25);
  text-align: center;
}

/* ─── 分组头 ─────────────────────────────────── */
.group-header {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px 3px;
  cursor: pointer;
  user-select: none;
  border-top: 1px solid rgba(255,255,255,0.05);
}
.group-header:hover { background: rgba(255,255,255,0.04); }
.group-arrow { font-size: 9px; color: rgba(255,255,255,0.35); width: 10px; }
.group-name  { font-size: 11px; color: rgba(255,255,255,0.45); font-weight: 600; letter-spacing: 0.3px; flex: 1; }
.group-count { font-size: 10px; color: rgba(255,255,255,0.22); }
</style>
