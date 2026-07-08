import express from 'express'
import multer from 'multer'
import path from 'path'
import fs from 'fs/promises'
import { fileURLToPath } from 'url'
import { nanoid } from 'nanoid'
import { atomicWriteJson } from '../utils/jsonStore.js'

const router = express.Router()
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, '../data')
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads')
const ASSETS_JSON = path.join(DATA_DIR, 'assets.json')

export interface Asset {
  id: string
  name: string
  type: 'model' | 'icon' | 'image' | 'audio' | 'video'
  filename: string
  filenameHigh?: string
  thumbnail?: string
  url: string
  urlHigh?: string
  size: number
  tags: { primary: string; secondary?: string }
  scale?: number
  rotation?: number
  offsetX?: number
  offsetY?: number
  offsetZ?: number
  rotationX?: number
  rotationY?: number
  rotationZ?: number
  uploadedAt: string
  // Phase 3 新增
  scope: 'global' | 'project'   // global=公共素材库，project=项目私有
  projectId?: string             // scope=project 时关联的项目 ID
  description?: string           // 用户备注
  duration?: number              // 音视频时长（秒）
  mediaWidth?: number            // 图片/视频宽度
  mediaHeight?: number           // 图片/视频高度
}

async function ensureDataFiles() {
  await fs.mkdir(UPLOADS_DIR, { recursive: true })
  await fs.mkdir(path.join(UPLOADS_DIR, 'models'), { recursive: true })
  await fs.mkdir(path.join(UPLOADS_DIR, 'icons'), { recursive: true })
  await fs.mkdir(path.join(UPLOADS_DIR, 'images'), { recursive: true })
  await fs.mkdir(path.join(UPLOADS_DIR, 'audio'), { recursive: true })
  await fs.mkdir(path.join(UPLOADS_DIR, 'videos'), { recursive: true })
  await fs.mkdir(path.join(UPLOADS_DIR, 'thumbnails'), { recursive: true })
  try {
    await fs.access(ASSETS_JSON)
  } catch {
    await fs.writeFile(ASSETS_JSON, JSON.stringify([]))
  }
}

async function readAssets(): Promise<Asset[]> {
  await ensureDataFiles()
  const data = await fs.readFile(ASSETS_JSON, 'utf-8')
  return JSON.parse(data)
}

async function writeAssets(assets: Asset[]) {
  await atomicWriteJson(ASSETS_JSON, assets)
}

function getAssetType(filename: string, explicitType?: string): 'model' | 'icon' | 'image' | 'audio' | 'video' {
  if (explicitType === 'icon') return 'icon'
  const ext = path.extname(filename).toLowerCase()
  if (['.glb', '.gltf'].includes(ext)) return 'model'
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext)) return 'image'
  if (['.mp3', '.wav', '.ogg'].includes(ext)) return 'audio'
  if (['.mp4', '.webm', '.mov'].includes(ext)) return 'video'
  return 'image'
}

function getSubDir(type: 'model' | 'icon' | 'image' | 'audio' | 'video'): string {
  if (type === 'model') return 'models'
  if (type === 'icon') return 'icons'
  if (type === 'audio') return 'audio'
  if (type === 'video') return 'videos'
  return 'images'
}

// Multer: 内存存储，手动写文件（需要区分高模/低模/缩略图）
const upload = multer({ storage: multer.memoryStorage() })

// GET /api/assets
router.get('/', async (req, res) => {
  try {
    const assets = await readAssets()
    const { type, scope, projectId } = req.query
    let result = assets
    if (type) result = result.filter(a => a.type === type)
    if (scope) result = result.filter(a => (a.scope ?? 'global') === scope)
    if (projectId) result = result.filter(a => a.projectId === projectId)
    res.json(result)
  } catch {
    res.status(500).json({ error: 'Failed to read assets' })
  }
})

// POST /api/assets/upload - 支持 file（主文件）+ thumbnail（PNG）+ meta（JSON字符串）
router.post('/upload', upload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'thumbnail', maxCount: 1 }
]), async (req, res) => {
  try {
    const files = req.files as Record<string, Express.Multer.File[]>
    const mainFile = files['file']?.[0]
    if (!mainFile) return res.status(400).json({ error: 'No file uploaded' })

    // 解析 meta
    let meta: {
      name?: string
      type?: string
      tags?: Asset['tags']
      scale?: number
      rotation?: number
      offsetX?: number
      offsetY?: number
      offsetZ?: number
      rotationX?: number
      rotationY?: number
      rotationZ?: number
    } = {}
    if (req.body.meta) {
      try { meta = JSON.parse(req.body.meta) } catch {}
    }

    const type = getAssetType(mainFile.originalname, meta.type)
    const subDir = getSubDir(type)
    const id = nanoid(10)
    const ext = path.extname(mainFile.originalname)
    const filename = `${id}${ext}`

    // 写主文件
    await fs.writeFile(path.join(UPLOADS_DIR, subDir, filename), mainFile.buffer)

    // 写缩略图（如果有）
    let thumbnailUrl: string | undefined
    const thumbFile = files['thumbnail']?.[0]
    if (thumbFile) {
      const thumbFilename = `${id}_thumb.png`
      await fs.writeFile(path.join(UPLOADS_DIR, 'thumbnails', thumbFilename), thumbFile.buffer)
      thumbnailUrl = `/uploads/thumbnails/${thumbFilename}`
    }

    const name = meta.name || path.basename(mainFile.originalname, ext)

    const asset: Asset = {
      id,
      name,
      type,
      filename,
      thumbnail: thumbnailUrl,
      url: `/uploads/${subDir}/${filename}`,
      size: mainFile.size,
      tags: meta.tags ?? { primary: '' },
      scale: meta.scale,
      rotation: meta.rotation,
      offsetX: meta.offsetX,
      offsetY: meta.offsetY,
      offsetZ: meta.offsetZ,
      rotationX: meta.rotationX,
      rotationY: meta.rotationY,
      rotationZ: meta.rotationZ,
      uploadedAt: new Date().toISOString(),
      scope: (meta as any).scope ?? 'global',
      projectId: (meta as any).projectId,
      description: (meta as any).description
    }

    const assets = await readAssets()
    assets.push(asset)
    await writeAssets(assets)

    res.json(asset)
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Failed to upload asset' })
  }
})

// PATCH /api/assets/:id - 更新 name/tags/模型校准/scope/description
router.patch('/:id', async (req, res) => {
  try {
    const { id } = req.params
    const assets = await readAssets()
    const idx = assets.findIndex(a => a.id === id)
    if (idx < 0) return res.status(404).json({ error: 'Asset not found' })

    const {
      name, tags, scale, rotation, scope, projectId, description,
      offsetX, offsetY, offsetZ, rotationX, rotationY, rotationZ
    } = req.body
    if (name !== undefined) assets[idx].name = name
    if (tags !== undefined) assets[idx].tags = tags
    if (scale !== undefined) assets[idx].scale = scale
    if (rotation !== undefined) assets[idx].rotation = rotation
    if (offsetX !== undefined) assets[idx].offsetX = offsetX
    if (offsetY !== undefined) assets[idx].offsetY = offsetY
    if (offsetZ !== undefined) assets[idx].offsetZ = offsetZ
    if (rotationX !== undefined) assets[idx].rotationX = rotationX
    if (rotationY !== undefined) assets[idx].rotationY = rotationY
    if (rotationZ !== undefined) assets[idx].rotationZ = rotationZ
    if (scope !== undefined) assets[idx].scope = scope
    if (projectId !== undefined) assets[idx].projectId = projectId
    if (description !== undefined) assets[idx].description = description

    await writeAssets(assets)
    res.json(assets[idx])
  } catch {
    res.status(500).json({ error: 'Failed to update asset' })
  }
})

// PUT /api/assets/:id/file - 替换文件（保留 id 和引用关系）
router.put('/:id/file', upload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'thumbnail', maxCount: 1 }
]), async (req, res) => {
  try {
    const { id } = req.params
    const assets = await readAssets()
    const idx = assets.findIndex(a => a.id === id)
    if (idx < 0) return res.status(404).json({ error: 'Asset not found' })

    const files = req.files as Record<string, Express.Multer.File[]>
    const mainFile = files['file']?.[0]
    if (!mainFile) return res.status(400).json({ error: 'No file uploaded' })

    const asset = assets[idx]
    const subDir = getSubDir(asset.type)

    // 删除旧文件
    try { await fs.unlink(path.join(UPLOADS_DIR, subDir, asset.filename)) } catch {}

    // 写新文件（保留原 id 作为文件名前缀）
    const ext = path.extname(mainFile.originalname)
    const filename = `${id}${ext}`
    await fs.writeFile(path.join(UPLOADS_DIR, subDir, filename), mainFile.buffer)

    // 更新缩略图（如果有）
    const thumbFile = files['thumbnail']?.[0]
    if (thumbFile) {
      const thumbFilename = `${id}_thumb.png`
      await fs.writeFile(path.join(UPLOADS_DIR, 'thumbnails', thumbFilename), thumbFile.buffer)
      assets[idx].thumbnail = `/uploads/thumbnails/${thumbFilename}`
    }

    assets[idx].filename = filename
    assets[idx].url = `/uploads/${subDir}/${filename}`
    assets[idx].size = mainFile.size

    await writeAssets(assets)
    res.json(assets[idx])
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Failed to replace file' })
  }
})

// PUT /api/assets/:id/thumbnail - 单独替换缩略图
router.put('/:id/thumbnail', upload.single('thumbnail'), async (req, res) => {
  try {
    const { id } = req.params
    const assets = await readAssets()
    const idx = assets.findIndex(a => a.id === id)
    if (idx < 0) return res.status(404).json({ error: 'Asset not found' })
    if (!req.file) return res.status(400).json({ error: 'No thumbnail uploaded' })

    const thumbFilename = `${id}_thumb.png`
    await fs.writeFile(path.join(UPLOADS_DIR, 'thumbnails', thumbFilename), req.file.buffer)
    assets[idx].thumbnail = `/uploads/thumbnails/${thumbFilename}`

    await writeAssets(assets)
    res.json(assets[idx])
  } catch {
    res.status(500).json({ error: 'Failed to update thumbnail' })
  }
})

// GET /api/assets/:id/file - 返回资产文件（Cesium 渲染层使用）
router.get('/:id/file', async (req, res) => {
  try {
    const { id } = req.params
    const assets = await readAssets()
    const asset = assets.find(a => a.id === id)
    if (!asset) return res.status(404).json({ error: 'Asset not found' })

    const subDir = getSubDir(asset.type)
    const filePath = path.join(UPLOADS_DIR, subDir, asset.filename)
    res.sendFile(filePath)
  } catch {
    res.status(500).json({ error: 'Failed to serve asset file' })
  }
})

// DELETE /api/assets/:id
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params
    const assets = await readAssets()
    const asset = assets.find(a => a.id === id)
    if (!asset) return res.status(404).json({ error: 'Asset not found' })

    const subDir = getSubDir(asset.type)
    const filePath = path.join(UPLOADS_DIR, subDir, asset.filename)
    try { await fs.unlink(filePath) } catch {}

    if (asset.thumbnail) {
      const thumbPath = path.join(DATA_DIR, asset.thumbnail.replace(/^\//, ''))
      try { await fs.unlink(thumbPath) } catch {}
    }

    await writeAssets(assets.filter(a => a.id !== id))
    res.json({ success: true })
  } catch {
    res.status(500).json({ error: 'Failed to delete asset' })
  }
})

export default router
