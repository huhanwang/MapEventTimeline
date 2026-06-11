// 地图选点工具 — 全局单例
// 单点模式：picker.start(cb)  → MapArea 点击一次后自动结束
// 多点模式：picker.startMulti(cb) → MapArea 逐点收集，双击完成，右键撤销，Esc 取消

import { ref, readonly } from 'vue'

type PickCallback      = (lon: number, lat: number) => void
type PickMultiCallback = (points: { lon: number; lat: number }[]) => void

type Mode = 'single' | 'multi' | null

const isActive   = ref(false)
const isMulti    = ref(false)
const hint       = ref('')
const multiPoints = ref<{ lon: number; lat: number }[]>([])

let _callback:      PickCallback      | null = null
let _multiCallback: PickMultiCallback | null = null

export function useMapPicker() {
  function start(callback: PickCallback, hintText = '点击地图选取坐标') {
    _callback = callback
    _multiCallback = null
    hint.value = hintText
    isActive.value = true
    isMulti.value = false
    multiPoints.value = []
  }

  function startMulti(
    callback: PickMultiCallback,
    hintText = '左键加点，右键撤销，双击完成，Esc 取消',
    initialPoints: { lon: number; lat: number }[] = []
  ) {
    _multiCallback = callback
    _callback = null
    hint.value = hintText
    isActive.value = true
    isMulti.value = true
    multiPoints.value = [...initialPoints]
  }

  // 单点模式：点击一次即完成
  function resolve(lon: number, lat: number) {
    if (!isActive.value || !_callback) return
    _callback(lon, lat)
    cancel()
  }

  // 多点模式：追加一个点
  function addPoint(lon: number, lat: number) {
    if (!isActive.value || !isMulti.value) return
    multiPoints.value = [...multiPoints.value, { lon, lat }]
  }

  // 多点模式：撤销最后一个点
  function undoPoint() {
    if (!isActive.value || !isMulti.value) return
    multiPoints.value = multiPoints.value.slice(0, -1)
  }

  // 多点模式：完成（双击触发）
  function finishMulti() {
    if (!isActive.value || !isMulti.value || !_multiCallback) return
    // 双击会触发两次单击，最后一个点是重复的，去掉
    const pts = multiPoints.value.length >= 2
      ? multiPoints.value.slice(0, -1)
      : [...multiPoints.value]
    const cb = _multiCallback  // 先保存，cancel 会清空
    cancel()
    if (pts.length >= 2) cb(pts)
  }

  function cancel() {
    isActive.value = false
    isMulti.value = false
    hint.value = ''
    multiPoints.value = []
    _callback = null
    _multiCallback = null
  }

  return {
    isActive:    readonly(isActive),
    isMulti:     readonly(isMulti),
    hint:        readonly(hint),
    multiPoints: readonly(multiPoints),
    start,
    startMulti,
    resolve,
    addPoint,
    undoPoint,
    finishMulti,
    cancel,
  }
}
