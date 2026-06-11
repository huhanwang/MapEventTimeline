<template>
  <div v-if="visible" class="cpd-backdrop" @click.self="$emit('close')">
    <div class="cpd-modal">
      <div class="cpd-title">创建预制体</div>

      <div class="cpd-field">
        <label>名称</label>
        <input class="cpd-input" v-model="form.name" placeholder="预制体名称" @keydown.enter="confirm" />
      </div>

      <div class="cpd-field">
        <label>类型</label>
        <div class="cpd-radio-group">
          <label class="cpd-radio" :class="{ active: form.prefabType === 'static' }">
            <input type="radio" v-model="form.prefabType" value="static" />
            <span class="cpd-radio-label">静态</span>
            <span class="cpd-radio-desc">保留绝对坐标，导入后出现在原始位置</span>
          </label>
          <label class="cpd-radio" :class="{ active: form.prefabType === 'dynamic' }">
            <input type="radio" v-model="form.prefabType" value="dynamic" />
            <span class="cpd-radio-label">动态</span>
            <span class="cpd-radio-desc">坐标归零，导入时点击地图选择放置位置</span>
          </label>
        </div>
      </div>

      <div class="cpd-field">
        <label>分组 <span class="cpd-optional">（可选）</span></label>
        <input class="cpd-input" v-model="form.group" placeholder="如：步兵、装甲、标注…" />
      </div>

      <div class="cpd-field">
        <label>描述 <span class="cpd-optional">（可选）</span></label>
        <input class="cpd-input" v-model="form.description" placeholder="简短描述" />
      </div>

      <div class="cpd-actions">
        <button class="cpd-btn-gray" @click="$emit('close')">取消</button>
        <button class="cpd-btn-primary" :disabled="!form.name.trim()" @click="confirm">确定</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, watch } from 'vue'

const props = defineProps<{
  visible: boolean
  objectName?: string
}>()

const emit = defineEmits<{
  close: []
  confirm: [payload: { name: string; prefabType: 'static' | 'dynamic'; group?: string; description?: string }]
}>()

const form = reactive({
  name: '',
  prefabType: 'dynamic' as 'static' | 'dynamic',
  group: '',
  description: '',
})

watch(() => props.visible, (v) => {
  if (v) {
    form.name = props.objectName ?? ''
    form.prefabType = 'dynamic'
    form.group = ''
    form.description = ''
  }
})

function confirm() {
  if (!form.name.trim()) return
  emit('confirm', {
    name: form.name.trim(),
    prefabType: form.prefabType,
    group: form.group.trim() || undefined,
    description: form.description.trim() || undefined,
  })
}
</script>

<style scoped>
.cpd-backdrop {
  position: fixed; inset: 0; z-index: 9000;
  background: rgba(0,0,0,0.6);
  display: flex; align-items: center; justify-content: center;
}
.cpd-modal {
  background: #1a2235; border-radius: 8px; padding: 20px;
  width: 360px; display: flex; flex-direction: column; gap: 14px;
  box-shadow: 0 12px 40px rgba(0,0,0,0.6);
}
.cpd-title { font-size: 14px; font-weight: 600; color: #e0e0e0; }

.cpd-field { display: flex; flex-direction: column; gap: 5px; }
.cpd-field > label { font-size: 12px; color: #888; }
.cpd-optional { color: #555; }

.cpd-input {
  padding: 7px 10px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 4px; color: #ddd; font-size: 13px; outline: none;
}
.cpd-input:focus { border-color: rgba(74,158,255,0.5); }

.cpd-radio-group { display: flex; flex-direction: column; gap: 6px; }
.cpd-radio {
  display: flex; align-items: flex-start; gap: 8px;
  padding: 8px 10px; border-radius: 5px; cursor: pointer;
  border: 1px solid rgba(255,255,255,0.08);
  background: rgba(255,255,255,0.03);
  transition: border-color 0.15s, background 0.15s;
}
.cpd-radio.active { border-color: rgba(74,158,255,0.5); background: rgba(74,158,255,0.08); }
.cpd-radio input[type="radio"] { margin-top: 2px; flex-shrink: 0; accent-color: #4a9eff; }
.cpd-radio-label { font-size: 12px; color: #ddd; font-weight: 500; white-space: nowrap; }
.cpd-radio-desc { font-size: 11px; color: #666; line-height: 1.4; }

.cpd-actions { display: flex; gap: 8px; margin-top: 2px; }
.cpd-btn-primary, .cpd-btn-gray {
  flex: 1; padding: 8px; border: none;
  border-radius: 5px; font-size: 12px; cursor: pointer;
}
.cpd-btn-primary { background: #4a9eff; color: #fff; }
.cpd-btn-primary:hover:not(:disabled) { background: #3a8eef; }
.cpd-btn-primary:disabled { opacity: 0.4; cursor: not-allowed; }
.cpd-btn-gray { background: rgba(255,255,255,0.08); color: #bbb; }
.cpd-btn-gray:hover { background: rgba(255,255,255,0.13); }
</style>
