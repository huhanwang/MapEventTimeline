<template>
  <div class="geo-picker-panel">
    <div class="panel-header">
      <span class="panel-title">已选地理数据</span>
      <span v-if="importedItems.length > 0" class="item-count">{{ importedItems.length }}</span>
    </div>

    <div v-if="importedItems.length === 0" class="empty-state">
      从地图顶部工具栏打开地理数据选择器
    </div>

    <div v-else class="item-list">
      <div
        v-for="item in importedItems"
        :key="item.nodeId"
        class="geo-item"
        :class="{ 'is-added': addedNodeIds.has(item.nodeId) }"
      >
        <div class="geo-item__name">{{ item.name }}</div>
        <div class="geo-item__tags">
          <span class="tag tag--kind">{{ kindLabel(item.kind) }}</span>
          <span class="tag tag--sub">{{ item.subtype }}</span>
        </div>
        <div class="geo-item__actions">
          <button
            class="btn-action"
            :disabled="addedNodeIds.has(item.nodeId)"
            @click="emit('add-to-map', item)"
          >{{ addedNodeIds.has(item.nodeId) ? '已添加' : '加入场景' }}</button>
          <button class="btn-action btn-locate" @click="emit('locate', item)" title="定位">◎</button>
          <button class="btn-action btn-remove" @click="removeItem(item.nodeId)" title="移除">✕</button>
        </div>
      </div>
    </div>

    <div v-if="importedItems.length > 0" class="panel-footer">
      <button class="btn-clear" @click="clearAll">清空列表</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useGeoPicker, type ImportedGeoItem } from '../composables/useGeoPicker'

defineProps<{ addedNodeIds: Set<string> }>()
const emit = defineEmits<{
  'add-to-map': [item: ImportedGeoItem]
  'locate': [item: ImportedGeoItem]
}>()

const { importedItems, removeItem, clearAll } = useGeoPicker()

function kindLabel(kind: string): string {
  const map: Record<string, string> = {
    road: '道路', rail: '铁路', river: '河流', lake: '湖泊',
    country: '国家', province: '省', city: '市', county: '县',
    ocean: '海洋', boundary: '边界',
  }
  return map[kind] ?? kind
}
</script>

<style scoped>
.geo-picker-panel { display: flex; flex-direction: column; font-size: 13px; color: #d1d5db; }

.panel-header {
  display: flex; align-items: center; gap: 6px;
  padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.08);
}
.panel-title { flex: 1; font-size: 11px; color: rgba(255,255,255,0.45); text-transform: uppercase; letter-spacing: 0.06em; }
.item-count { background: rgba(74,158,255,0.2); color: #4a9eff; border-radius: 10px; padding: 1px 6px; font-size: 11px; }
.empty-state { padding: 20px 12px; color: rgba(255,255,255,0.3); font-size: 12px; text-align: center; }

.item-list { display: flex; flex-direction: column; }
.geo-item {
  padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.05);
  display: flex; flex-direction: column; gap: 4px;
}
.geo-item:hover { background: rgba(255,255,255,0.03); }
.geo-item.is-added { opacity: 0.55; }

.geo-item__name { font-size: 13px; color: #e5e7eb; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.geo-item__tags { display: flex; gap: 4px; }
.tag { padding: 1px 6px; border-radius: 8px; font-size: 11px; }
.tag--kind { background: rgba(74,158,255,0.15); color: #7fc4ff; }
.tag--sub  { background: rgba(255,255,255,0.07); color: rgba(255,255,255,0.4); }

.geo-item__actions { display: flex; gap: 4px; }
.btn-action {
  padding: 3px 8px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px; color: #d1d5db; cursor: pointer; font-size: 11px;
}
.btn-action:hover:not(:disabled) { background: rgba(255,255,255,0.12); }
.btn-action:disabled { opacity: 0.4; cursor: not-allowed; }
.btn-locate { padding: 3px 6px; color: #9ca3af; }
.btn-remove { padding: 3px 6px; color: #6b7280; margin-left: auto; }
.btn-remove:hover { color: #ef4444; background: rgba(239,68,68,0.1); border-color: rgba(239,68,68,0.3); }

.panel-footer { padding: 8px 12px; border-top: 1px solid rgba(255,255,255,0.08); }
.btn-clear {
  width: 100%; padding: 5px; background: transparent; border: 1px solid rgba(255,255,255,0.1);
  border-radius: 4px; color: rgba(255,255,255,0.3); cursor: pointer; font-size: 11px;
}
.btn-clear:hover { border-color: rgba(239,68,68,0.4); color: #ef4444; }
</style>
