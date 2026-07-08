import * as Cesium from 'cesium'

// 跟踪所有创建的 Viewer 实例
const viewerInstances = new Set<Cesium.Viewer>()

export async function getOrCreateViewer(container: HTMLElement, options: { localImagery?: boolean } = {}): Promise<Cesium.Viewer> {
  console.log('创建新的 Cesium Viewer, 容器尺寸:', container.offsetWidth, 'x', container.offsetHeight)

  // 检查容器尺寸
  if (container.offsetWidth === 0 || container.offsetHeight === 0) {
    console.warn('容器尺寸为 0，可能导致 Cesium 初始化失败')
  }

  Cesium.Ion.defaultAccessToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiIwNTc2YWQxNS1hY2YwLTQzZmQtYTE5Yi01YTk4YjQzNTBmMDEiLCJpZCI6MTYwNzgzLCJpYXQiOjE2OTIxODcyMzh9.yYkbJfyIL4i9hiJUNOuA3i0RWonsGpmlN9k12aBoUiM'

  try {
    const viewer = new Cesium.Viewer(container, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      useBrowserRecommendedResolution: false,
      creditContainer: document.createElement('div'),
      contextOptions: {
        webgl: {
          alpha: false,
          depth: true,
          stencil: false,
          antialias: true,
          premultipliedAlpha: true,
          preserveDrawingBuffer: true,
          failIfMajorPerformanceCaveat: false
        }
      }
    })

    // 记录实例
    viewerInstances.add(viewer)
    const dpr = window.devicePixelRatio || 1
    viewer.resolutionScale = Math.min(dpr, 2) / dpr
    // Cesium.ParticleSystem uses viewer.clock/frameState time to compute dt.
    // Keep the Cesium clock advancing even though the editor timeline is app-managed.
    viewer.clock.shouldAnimate = true
    viewer.clock.multiplier = 1
    console.log('Cesium Viewer 创建成功，当前实例数:', viewerInstances.size)

    // 提高 Globe 四叉树瓦片内存缓存。默认缓存较小，快速相机运动后切回已看过区域时
    // 容易重新请求/重新解码瓦片；这里用更多内存换更稳定的回看和横向移动体验。
    viewer.scene.globe.tileCacheSize = 1000
    viewer.scene.globe.preloadAncestors = true
    viewer.scene.globe.preloadSiblings = true
    viewer.scene.globe.loadingDescendantLimit = 50

    // 加载影像。localImagery 仅作为调试/备用底图，默认仍使用 Ion 卫星影像。
    viewer.imageryLayers.removeAll()
    if (options.localImagery) {
      viewer.imageryLayers.addImageryProvider(
        new Cesium.GridImageryProvider({
          cells: 4,
          color: Cesium.Color.fromCssColorString('#30435f').withAlpha(0.35),
          glowColor: Cesium.Color.TRANSPARENT,
          glowWidth: 0,
          backgroundColor: Cesium.Color.fromCssColorString('#8b9aa7').withAlpha(1),
        })
      )
    } else {
      viewer.imageryLayers.addImageryProvider(
        await Cesium.createWorldImageryAsync({
          style: Cesium.IonWorldImageryStyle.AERIAL
        })
      )
    }

    // 鼠标操作：左键旋转/pick（默认），中键平移，滚轮缩放
    const ctrl = viewer.scene.screenSpaceCameraController
    ctrl.translateEventTypes = [Cesium.CameraEventType.MIDDLE_DRAG]
    ctrl.zoomEventTypes = [Cesium.CameraEventType.WHEEL, Cesium.CameraEventType.PINCH]

    // 禁用默认光照
    viewer.scene.globe.enableLighting = false
    viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString(options.localImagery ? '#8b9aa7' : '#030912')

    console.log('Cesium 初始化完成')

    return viewer
  } catch (error) {
    console.error('Cesium 初始化失败:', error)
    throw error
  }
}

export function destroyViewer(viewer: Cesium.Viewer | null) {
  if (viewer) {
    try {
      console.log('销毁 Cesium Viewer')
      viewer.entities.removeAll()
      viewer.dataSources.removeAll()
      viewer.destroy()
      viewerInstances.delete(viewer)
      console.log('Cesium Viewer 已销毁，剩余实例数:', viewerInstances.size)
    } catch (e) {
      console.error('销毁 Cesium Viewer 失败:', e)
    }
  }
}

export function destroyAllViewers() {
  console.log('销毁所有 Cesium Viewer 实例，共', viewerInstances.size, '个')
  for (const viewer of viewerInstances) {
    try {
      viewer.entities.removeAll()
      viewer.dataSources.removeAll()
      viewer.destroy()
    } catch (e) {
      console.error('销毁 Viewer 失败:', e)
    }
  }
  viewerInstances.clear()
}

export function getViewer(): Cesium.Viewer | null {
  return Array.from(viewerInstances)[0] ?? null
}
