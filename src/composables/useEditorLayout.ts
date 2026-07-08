import { ref, onUnmounted } from 'vue'

const LAYOUT_KEY = 'editor_layout'

function loadLayout() {
  try { return JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? '{}') } catch { return {} }
}

export function useEditorLayout() {
  const saved = loadLayout()
  const hierarchyWidth = ref<number>(saved.hierarchyWidth ?? 180)
  const propsWidth     = ref<number>(saved.propsWidth     ?? 300)
  const timelineHeight = ref<number>(saved.timelineHeight ?? 220)

  function saveLayout() {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify({
      hierarchyWidth: hierarchyWidth.value,
      propsWidth:     propsWidth.value,
      timelineHeight: timelineHeight.value,
    }))
  }

  function startResizeHierarchy(e: MouseEvent) {
    const startX = e.clientX; const startW = hierarchyWidth.value
    const onMove = (ev: MouseEvent) => { hierarchyWidth.value = Math.max(140, Math.min(320, startW + ev.clientX - startX)) }
    const onUp   = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); saveLayout() }
    document.addEventListener('mousemove', onMove); document.addEventListener('mouseup', onUp)
  }

  function startResizeProps(e: MouseEvent) {
    const startX = e.clientX; const startW = propsWidth.value
    const onMove = (ev: MouseEvent) => { propsWidth.value = Math.max(240, Math.min(420, startW - (ev.clientX - startX))) }
    const onUp   = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); saveLayout() }
    document.addEventListener('mousemove', onMove); document.addEventListener('mouseup', onUp)
  }

  function startResizeTimeline(e: MouseEvent) {
    const startY = e.clientY; const startH = timelineHeight.value
    const onMove = (ev: MouseEvent) => { timelineHeight.value = Math.max(120, Math.min(500, startH - (ev.clientY - startY))) }
    const onUp   = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); saveLayout() }
    document.addEventListener('mousemove', onMove); document.addEventListener('mouseup', onUp)
  }

  return { hierarchyWidth, propsWidth, timelineHeight, startResizeHierarchy, startResizeProps, startResizeTimeline }
}
