// 轻量 Three.js 预览器，仅用于资产上传时的模型预览和截图
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'

export class ThreePreview {
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private renderer: THREE.WebGLRenderer
  private controls: OrbitControls
  private model: THREE.Object3D | null = null
  private modelRoot: THREE.Group
  private gridHelper: THREE.GridHelper
  private axesHelper: THREE.AxesHelper
  private referenceBox: THREE.Mesh
  private animId: number | null = null
  private destroyed = false

  constructor(container: HTMLElement) {
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x111827)
    this.modelRoot = new THREE.Group()
    this.scene.add(this.modelRoot)

    const w = container.clientWidth || 400
    const h = container.clientHeight || 300
    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.01, 10000)
    this.camera.position.set(5, 5, 5)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    this.renderer.setSize(w, h)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.2
    container.appendChild(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true

    this.gridHelper = new THREE.GridHelper(20, 20, 0x64748b, 0x334155)
    this.scene.add(this.gridHelper)
    this.axesHelper = new THREE.AxesHelper(5)
    this.scene.add(this.axesHelper)
    const boxGeo = new THREE.BoxGeometry(1, 1, 1)
    const boxMat = new THREE.MeshBasicMaterial({ color: 0x4a9eff, wireframe: true, transparent: true, opacity: 0.45 })
    this.referenceBox = new THREE.Mesh(boxGeo, boxMat)
    this.referenceBox.position.set(0, 0.5, 0)
    this.scene.add(this.referenceBox)

    // 灯光
    const ambient = new THREE.AmbientLight(0xffffff, 0.6)
    this.scene.add(ambient)
    const dir = new THREE.DirectionalLight(0xffffff, 1.2)
    dir.position.set(5, 10, 5)
    this.scene.add(dir)
    const dir2 = new THREE.DirectionalLight(0xffffff, 0.4)
    dir2.position.set(-5, -5, -5)
    this.scene.add(dir2)

    window.addEventListener('resize', this.onResize.bind(this))
    this.loop()
  }

  private onResize() {
    const el = this.renderer.domElement.parentElement
    if (!el) return
    const w = el.clientWidth
    const h = el.clientHeight
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
  }

  private loop() {
    if (this.destroyed) return
    this.animId = requestAnimationFrame(() => this.loop())
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  async loadModel(url: string): Promise<void> {
    const dracoLoader = new DRACOLoader()
    dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/')
    const loader = new GLTFLoader()
    loader.setDRACOLoader(dracoLoader)

    const gltf = await new Promise<any>((resolve, reject) => {
      loader.load(url, resolve, undefined, reject)
    })

    if (this.model) this.modelRoot.remove(this.model)
    this.model = gltf.scene

    // 居中
    const box = new THREE.Box3().setFromObject(this.model!)
    const center = box.getCenter(new THREE.Vector3())
    this.model!.position.sub(center)
    this.modelRoot.add(this.model!)

    // 适配相机
    const sphere = new THREE.Sphere()
    box.getBoundingSphere(sphere)
    const r = sphere.radius
    const fov = this.camera.fov * Math.PI / 180
    const dist = r / Math.tan(fov / 2) * 1.5
    this.camera.position.set(dist, dist * 0.6, dist)
    this.camera.lookAt(0, 0, 0)
    this.controls.target.set(0, 0, 0)
    this.controls.minDistance = r * 0.5
    this.controls.maxDistance = r * 10
    this.controls.update()
  }

  setScale(s: number) {
    this.modelRoot.scale.setScalar(s)
  }

  setRotationY(deg: number) {
    this.setTransform({ rotationY: deg })
  }

  setTransform(transform: {
    scale?: number
    offsetX?: number
    offsetY?: number
    offsetZ?: number
    rotationX?: number
    rotationY?: number
    rotationZ?: number
  }) {
    this.modelRoot.scale.setScalar(transform.scale ?? this.modelRoot.scale.x)
    this.modelRoot.position.set(transform.offsetX ?? 0, transform.offsetY ?? 0, transform.offsetZ ?? 0)
    this.modelRoot.rotation.set(
      THREE.MathUtils.degToRad(transform.rotationX ?? 0),
      THREE.MathUtils.degToRad(transform.rotationY ?? 0),
      THREE.MathUtils.degToRad(transform.rotationZ ?? 0)
    )
  }

  fitCamera() {
    if (!this.model) return
    const box = new THREE.Box3().setFromObject(this.modelRoot)
    const sphere = new THREE.Sphere()
    box.getBoundingSphere(sphere)
    const r = Math.max(sphere.radius, 1)
    const fov = this.camera.fov * Math.PI / 180
    const dist = r / Math.tan(fov / 2) * 1.6
    this.camera.position.set(dist, dist * 0.65, dist)
    this.camera.lookAt(sphere.center)
    this.controls.target.copy(sphere.center)
    this.controls.minDistance = r * 0.25
    this.controls.maxDistance = r * 12
    this.controls.update()
  }

  resetView() {
    this.fitCamera()
  }

  getCameraState(): { pos: [number,number,number]; target: [number,number,number] } {
    const p = this.camera.position
    const t = this.controls.target
    return {
      pos:    [p.x, p.y, p.z],
      target: [t.x, t.y, t.z],
    }
  }

  setCameraState(state: { pos: [number,number,number]; target: [number,number,number] }) {
    this.camera.position.set(...state.pos)
    this.controls.target.set(...state.target)
    this.controls.update()
  }

  getSnapshot(): string {
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/png')
  }

  dispose() {
    this.destroyed = true
    if (this.animId !== null) cancelAnimationFrame(this.animId)
    window.removeEventListener('resize', this.onResize.bind(this))
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    const el = this.renderer.domElement
    el.parentNode?.removeChild(el)
  }
}
