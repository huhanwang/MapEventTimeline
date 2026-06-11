<template>
  <div class="act-panel">
    <div class="panel-header">
      <div class="panel-title">幕 {{ act?.seq }}</div>
    </div>

    <div class="panel-section">
      <label class="field-label">标题</label>
      <input
        type="text"
        class="field-input"
        :value="act?.title"
        @input="emit('update', { title: ($event.target as HTMLInputElement).value })"
      />
    </div>

    <div class="panel-section">
      <label class="field-label">台词/口播</label>
      <textarea
        class="field-textarea"
        rows="4"
        :value="act?.narration"
        @input="emit('update', { narration: ($event.target as HTMLInputElement).value })"
      />
    </div>

    <div class="panel-section">
      <label class="field-label">视觉目标（AI 质检用）</label>
      <textarea
        class="field-textarea"
        rows="2"
        :value="act?.goal"
        @input="emit('update', { goal: ($event.target as HTMLInputElement).value })"
      />
    </div>

    <div class="panel-section">
      <label class="field-label">时长（秒）</label>
      <input
        type="number"
        class="field-input"
        min="1"
        step="1"
        :value="act?.duration"
        @input="emit('update', { duration: Number(($event.target as HTMLInputElement).value) })"
      />
      <div class="field-hint">修改后会自动重新计算后续幕的 startTime</div>
    </div>

    <div class="panel-section">
      <div class="field-label">时间信息</div>
      <div class="field-info">开始时间：{{ act?.startTime }}s</div>
      <div class="field-info">结束时间：{{ act ? act.startTime + act.duration : 0 }}s</div>
    </div>

    <div class="panel-actions">
      <button class="btn-danger" :disabled="!act" @click="emit('delete')">删除幕</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Act } from '../../types/project'

defineProps<{
  act: Act | null
}>()

const emit = defineEmits<{
  update: [updates: Partial<Omit<Act, 'seq' | 'startTime'>>]
  delete: []
}>()
</script>

<style scoped>
.act-panel {
  padding: 16px;
  color: #e0e0e0;
}
.panel-header {
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid #333;
}
.panel-title {
  font-size: 14px;
  font-weight: 500;
  color: #ccc;
}
.panel-section {
  margin-bottom: 16px;
}
.field-label {
  display: block;
  font-size: 12px;
  color: #999;
  margin-bottom: 6px;
}
.field-input {
  width: 100%;
  padding: 6px 8px;
  background: #2a2a2a;
  border: 1px solid #444;
  border-radius: 4px;
  color: #e0e0e0;
  font-size: 13px;
}
.field-input:focus {
  outline: none;
  border-color: #4a9eff;
}
.field-textarea {
  width: 100%;
  padding: 6px 8px;
  background: #2a2a2a;
  border: 1px solid #444;
  border-radius: 4px;
  color: #e0e0e0;
  font-size: 13px;
  resize: vertical;
  font-family: inherit;
}
.field-textarea:focus {
  outline: none;
  border-color: #4a9eff;
}
.field-hint {
  font-size: 11px;
  color: #666;
  margin-top: 4px;
}
.field-info {
  font-size: 12px;
  color: #888;
  margin-bottom: 4px;
}
.panel-actions {
  padding-top: 12px;
  border-top: 1px solid rgba(255,255,255,0.08);
}
.btn-danger {
  width: 100%;
  padding: 7px 10px;
  background: rgba(231, 76, 60, 0.12);
  border: 1px solid rgba(231, 76, 60, 0.35);
  border-radius: 4px;
  color: #ff8a80;
  font-size: 12px;
  cursor: pointer;
}
.btn-danger:hover:not(:disabled) {
  background: rgba(231, 76, 60, 0.22);
}
.btn-danger:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
