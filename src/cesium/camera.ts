import * as Cesium from 'cesium'
import type { CameraNode } from '../types/project'

export function flyToCamera(viewer: Cesium.Viewer, cam: CameraNode, duration = 2): void {
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(cam.position.lon, cam.position.lat, cam.position.height),
    orientation: {
      heading: Cesium.Math.toRadians(cam.orientation.heading),
      pitch: Cesium.Math.toRadians(cam.orientation.pitch),
      roll: Cesium.Math.toRadians(cam.orientation.roll)
    },
    duration
  })
}

export function setCameraImmediate(viewer: Cesium.Viewer, cam: CameraNode): void {
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(cam.position.lon, cam.position.lat, cam.position.height),
    orientation: {
      heading: Cesium.Math.toRadians(cam.orientation.heading),
      pitch: Cesium.Math.toRadians(cam.orientation.pitch),
      roll: Cesium.Math.toRadians(cam.orientation.roll)
    }
  })
}

export function getLiveCameraState(viewer: Cesium.Viewer) {
  const pos = viewer.camera.positionCartographic
  return {
    position: {
      lon: Cesium.Math.toDegrees(pos.longitude),
      lat: Cesium.Math.toDegrees(pos.latitude),
      height: pos.height
    },
    orientation: {
      heading: Cesium.Math.toDegrees(viewer.camera.heading),
      pitch: Cesium.Math.toDegrees(viewer.camera.pitch),
      roll: Cesium.Math.toDegrees(viewer.camera.roll)
    }
  }
}
