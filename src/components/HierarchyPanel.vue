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
          @input="onSearch"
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
        <HierarchyNode
          v-for="obj in filteredObjects"
          :key="obj.id"
          :object="obj"
          :selected-id="selectedId"
          :search-query="searchQuery"
          :depth="0"
          :hidden-ids="hiddenIds"
          @select="emit('select', $event)"
          @focus="emit('focus', $event)"
          @create-object="emit('create-object', $event)"
          @delete="emit('delete', $event)"
          @rename="emit('rename', $event[0], $event[1])"
          @reparent="emit('reparent', $event)"
          @toggle-hidden="emit('toggle-hidden', $event)"
          @create-prefab="emit('create-prefab', $event)"
          @update-prefab="emit('update-prefab', $event)"
          @detach-prefab="emit('detach-prefab', $event)"
        />
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import type { SceneObject } from '../types/project'
import HierarchyNode from './HierarchyNode.vue'

const props = defineProps<{
  objects?: SceneObject[]
  selectedId: string | null
  hiddenIds: Set<string>
}>()

const emit = defineEmits<{
  'select':        [id: string]
  'focus':         [id: string]
  'create-object': [parentId?: string]
  'delete':        [id: string]
  'rename':        [id: string, name: string]
  'reparent':      [payload: { id: string; targetId: string; position: 'before' | 'after' | 'inside' }]
  'toggle-hidden': [id: string]
  'create-prefab': [id: string]
  'update-prefab': [id: string]
  'detach-prefab': [id: string]
}>()

const searchQuery = ref('')
const treeEl = ref<HTMLElement>()

function onSearch() {
  // 搜索时自动展开所有匹配节点（由 HierarchyNode 内部处理）
}

// 搜索过滤：递归检查对象或其子孙是否匹配
function objectMatchesSearch(obj: SceneObject, query: string): boolean {
  if (!query) return true
  const q = query.toLowerCase()
  if (obj.name.toLowerCase().includes(q)) return true
  if (obj.meta.semanticType?.toLowerCase().includes(q)) return true
  if (obj.children?.some(c => objectMatchesSearch(c, q))) return true
  return false
}

const filteredObjects = computed(() => {
  if (!props.objects) return []
  const base = !searchQuery.value
    ? props.objects
    : props.objects.filter(o => objectMatchesSearch(o, searchQuery.value))
  return [...base].sort((a, b) => Number(isCameraObject(b)) - Number(isCameraObject(a)))
})

function isCameraObject(obj: SceneObject): boolean {
  return obj.space === 'camera' || !!obj.components?.some(c => c.type === 'camera')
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
</style>
