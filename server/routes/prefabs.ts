import express from 'express'
import fs from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'

const router = express.Router()
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, '../data')
const PREFABS_JSON = path.join(DATA_DIR, 'prefabs.json')
const PREFABS_DIR = path.join(DATA_DIR, 'prefabs')

function nanoid(len = 10): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let result = ''
  for (let i = 0; i < len; i++) result += chars[Math.floor(Math.random() * chars.length)]
  return result
}

interface PrefabMeta {
  id: string
  name: string
  prefabType: 'static' | 'dynamic'
  description?: string
  group?: string
  thumbnail?: string
  requiredAssets: string[]
  createdAt: string
  updatedAt: string
}

async function ensureDirs() {
  await fs.mkdir(DATA_DIR, { recursive: true })
  await fs.mkdir(PREFABS_DIR, { recursive: true })
  try { await fs.access(PREFABS_JSON) } catch {
    await fs.writeFile(PREFABS_JSON, JSON.stringify([]))
  }
}

async function readMetas(): Promise<PrefabMeta[]> {
  await ensureDirs()
  return JSON.parse(await fs.readFile(PREFABS_JSON, 'utf-8'))
}

async function writeMetas(metas: PrefabMeta[]) {
  await fs.writeFile(PREFABS_JSON, JSON.stringify(metas, null, 2))
}

function prefabFile(id: string) { return path.join(PREFABS_DIR, `${id}.json`) }

// GET /api/prefabs
router.get('/', async (req, res) => {
  try {
    let metas = await readMetas()
    const { group } = req.query
    if (group) metas = metas.filter(m => m.group === group)
    res.json(metas)
  } catch {
    res.status(500).json({ error: 'Failed to read prefabs' })
  }
})

// GET /api/prefabs/:id
router.get('/:id', async (req, res) => {
  try {
    const metas = await readMetas()
    const meta = metas.find(m => m.id === req.params.id)
    if (!meta) return res.status(404).json({ error: 'Prefab not found' })
    const data = JSON.parse(await fs.readFile(prefabFile(req.params.id), 'utf-8'))
    res.json(data)
  } catch {
    res.status(500).json({ error: 'Failed to load prefab' })
  }
})

// POST /api/prefabs
router.post('/', async (req, res) => {
  try {
    await ensureDirs()
    const body = req.body
    const id = nanoid(10)
    const now = new Date().toISOString()
    const prefab = { ...body, id, createdAt: now, updatedAt: now }

    await fs.writeFile(prefabFile(id), JSON.stringify(prefab, null, 2))

    const meta: PrefabMeta = {
      id, name: prefab.name, prefabType: prefab.prefabType,
      description: prefab.description, group: prefab.group,
      thumbnail: prefab.thumbnail, requiredAssets: prefab.requiredAssets ?? [],
      createdAt: now, updatedAt: now,
    }
    const metas = await readMetas()
    metas.push(meta)
    await writeMetas(metas)

    res.json(prefab)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to create prefab' })
  }
})

// PATCH /api/prefabs/:id
router.patch('/:id', async (req, res) => {
  try {
    const metas = await readMetas()
    const idx = metas.findIndex(m => m.id === req.params.id)
    if (idx < 0) return res.status(404).json({ error: 'Prefab not found' })

    const now = new Date().toISOString()
    const { name, group, description, thumbnail, prefabType, requiredAssets, snapshot } = req.body
    if (name !== undefined) metas[idx].name = name
    if (prefabType !== undefined) metas[idx].prefabType = prefabType
    if (group !== undefined) metas[idx].group = group
    if (description !== undefined) metas[idx].description = description
    if (thumbnail !== undefined) metas[idx].thumbnail = thumbnail
    if (requiredAssets !== undefined) metas[idx].requiredAssets = requiredAssets
    metas[idx].updatedAt = now
    await writeMetas(metas)

    // also update full file
    const full = JSON.parse(await fs.readFile(prefabFile(req.params.id), 'utf-8'))
    Object.assign(full, {
      name: metas[idx].name,
      prefabType: metas[idx].prefabType,
      group: metas[idx].group,
      description: metas[idx].description,
      thumbnail: metas[idx].thumbnail,
      requiredAssets: metas[idx].requiredAssets,
      ...(snapshot !== undefined ? { snapshot } : {}),
      updatedAt: now,
    })
    await fs.writeFile(prefabFile(req.params.id), JSON.stringify(full, null, 2))

    res.json(full)
  } catch {
    res.status(500).json({ error: 'Failed to update prefab' })
  }
})

// DELETE /api/prefabs/:id
router.delete('/:id', async (req, res) => {
  try {
    const metas = await readMetas()
    const idx = metas.findIndex(m => m.id === req.params.id)
    if (idx < 0) return res.status(404).json({ error: 'Prefab not found' })

    metas.splice(idx, 1)
    await writeMetas(metas)
    await fs.rm(prefabFile(req.params.id), { force: true })

    res.json({ success: true })
  } catch {
    res.status(500).json({ error: 'Failed to delete prefab' })
  }
})

export default router
