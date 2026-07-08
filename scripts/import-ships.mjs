import fs from 'fs'
import path from 'path'
import { nanoid } from 'nanoid'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, '..')
const SOURCE = '/media/edward/MAPLOC/code/vue3/Blue-Force-Digital-Gallery-Bridge_bk/public/data/ships'
const UPLOADS_DIR = path.join(ROOT, 'server/data/uploads')
const ASSETS_JSON = path.join(ROOT, 'server/data/assets.json')

// 舰船分类
const SHIP_CATEGORIES = {
  'CVN-76':  { secondary: '航空母舰' },
  'CVN-78':  { secondary: '航空母舰' },
  'CG-63':   { secondary: '巡洋舰' },
  'DD-110':  { secondary: '驱逐舰' },
  'DD-119':  { secondary: '驱逐舰' },
  'DD-151':  { secondary: '驱逐舰' },
  'DDG-125': { secondary: '导弹驱逐舰' },
  'DDG-173': { secondary: '导弹驱逐舰' },
  'DDG-1801':{ secondary: '导弹驱逐舰' },
  'DDG-991': { secondary: '导弹驱逐舰' },
  'DDH-183': { secondary: '直升机驱逐舰' },
  'FFM-1':   { secondary: '护卫舰' },
  'PFG-1101':{ secondary: '护卫舰' },
  'LHA-6':   { secondary: '两栖攻击舰' },
  'LHD-1':   { secondary: '两栖攻击舰' },
  'LPH-6111':{ secondary: '两栖舰' },
  'SS-501':  { secondary: '潜艇' },
  'SSN-773': { secondary: '核潜艇' },
  'AOS-5201':{ secondary: '辅助舰' },
  'T-AGOS-19':{ secondary: '侦察舰' },
}

const assets = JSON.parse(fs.readFileSync(ASSETS_JSON, 'utf-8'))

const ships = fs.readdirSync(SOURCE).filter(d => fs.statSync(path.join(SOURCE, d)).isDirectory())

for (const hull of ships) {
  const shipDir = path.join(SOURCE, hull)
  const glbPath = path.join(shipDir, 'models', 'ship_model.glb')
  const thumbPath = path.join(shipDir, 'images', 'preview.jpg')

  if (!fs.existsSync(glbPath)) {
    console.log(`⚠️  ${hull}: ship_model.glb not found, skipping`)
    continue
  }

  // 检查是否已导入
  const existing = assets.find(a => a.name === hull)
  if (existing) {
    console.log(`⏭️  ${hull}: already imported (id=${existing.id})`)
    continue
  }

  const id = nanoid(10)
  const filename = `${id}.glb`
  const destGlb = path.join(UPLOADS_DIR, 'models', filename)

  // 复制 GLB
  fs.copyFileSync(glbPath, destGlb)
  const size = fs.statSync(destGlb).size

  // 复制缩略图
  let thumbnailUrl
  if (fs.existsSync(thumbPath)) {
    const thumbFilename = `${id}_thumb.png`
    fs.copyFileSync(thumbPath, path.join(UPLOADS_DIR, 'thumbnails', thumbFilename))
    thumbnailUrl = `/uploads/thumbnails/${thumbFilename}`
  }

  const cat = SHIP_CATEGORIES[hull] ?? { secondary: '舰船' }

  const asset = {
    id,
    name: hull,
    type: 'model',
    filename,
    thumbnail: thumbnailUrl,
    url: `/uploads/models/${filename}`,
    size,
    tags: { primary: '舰船', secondary: cat.secondary },
    scale: 1,
    rotation: 0,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    uploadedAt: new Date().toISOString(),
    scope: 'global',
  }

  assets.push(asset)
  console.log(`✅  ${hull} → id=${id}, size=${(size/1024/1024).toFixed(1)}MB, cat=${cat.secondary}`)
}

fs.writeFileSync(ASSETS_JSON, JSON.stringify(assets, null, 2))
console.log(`\n✔ assets.json updated, total=${assets.length} entries`)
