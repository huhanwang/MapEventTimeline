import express from 'express'
import fs from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'

const router = express.Router()
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, '../data')
const PROJECTS_JSON = path.join(DATA_DIR, 'projects.json')
const PROJECTS_DIR = path.join(DATA_DIR, 'projects')

interface Project {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

function nanoid(len = 10): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let result = ''
  for (let i = 0; i < len; i++) result += chars[Math.floor(Math.random() * chars.length)]
  return result
}

function projectDir(id: string) { return path.join(PROJECTS_DIR, id) }
function projectFile(id: string) { return path.join(projectDir(id), 'project.json') }

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true })
  await fs.mkdir(PROJECTS_DIR, { recursive: true })
  try { await fs.access(PROJECTS_JSON) } catch {
    await fs.writeFile(PROJECTS_JSON, JSON.stringify([]))
  }
}

async function readProjects(): Promise<Project[]> {
  await ensureDataDir()
  return JSON.parse(await fs.readFile(PROJECTS_JSON, 'utf-8'))
}

async function writeProjects(projects: Project[]) {
  await fs.writeFile(PROJECTS_JSON, JSON.stringify(projects, null, 2))
}

// GET /api/projects
router.get('/', async (_req, res) => {
  try {
    res.json(await readProjects())
  } catch {
    res.status(500).json({ error: 'Failed to read projects' })
  }
})

// POST /api/projects
router.post('/', async (req, res) => {
  try {
    const { name } = req.body
    if (!name) return res.status(400).json({ error: 'name is required' })

    const id = nanoid(10)
    const now = new Date().toISOString()
    const meta: Project = { id, name, createdAt: now, updatedAt: now }

    await fs.mkdir(projectDir(id), { recursive: true })

    const emptyProject = {
      meta: { id, title: name, createdAt: now, updatedAt: now, colorScheme: { us: '#ff4444', enemy: '#4488ff', neutral: '#888888' } },
      acts: [],
      objects: []
    }
    await fs.writeFile(projectFile(id), JSON.stringify(emptyProject, null, 2))

    const projects = await readProjects()
    projects.push(meta)
    await writeProjects(projects)

    res.json(meta)
  } catch (error) {
    console.error(error)
    res.status(500).json({ error: 'Failed to create project' })
  }
})

// GET /api/projects/:id
router.get('/:id', async (req, res) => {
  try {
    const projects = await readProjects()
    const meta = projects.find(p => p.id === req.params.id)
    if (!meta) return res.status(404).json({ error: 'Project not found' })
    const data = JSON.parse(await fs.readFile(projectFile(req.params.id), 'utf-8'))
    res.json(data)
  } catch {
    res.status(500).json({ error: 'Failed to load project' })
  }
})

// PUT /api/projects/:id
router.put('/:id', async (req, res) => {
  try {
    const projects = await readProjects()
    const idx = projects.findIndex(p => p.id === req.params.id)
    if (idx < 0) return res.status(404).json({ error: 'Project not found' })

    const now = new Date().toISOString()
    projects[idx].updatedAt = now
    await writeProjects(projects)
    await fs.writeFile(projectFile(req.params.id), JSON.stringify(req.body, null, 2))

    res.json(projects[idx])
  } catch {
    res.status(500).json({ error: 'Failed to save project' })
  }
})

// DELETE /api/projects/:id
router.delete('/:id', async (req, res) => {
  try {
    const projects = await readProjects()
    const idx = projects.findIndex(p => p.id === req.params.id)
    if (idx < 0) return res.status(404).json({ error: 'Project not found' })

    projects.splice(idx, 1)
    await writeProjects(projects)
    await fs.rm(projectDir(req.params.id), { recursive: true, force: true })

    res.json({ success: true })
  } catch {
    res.status(500).json({ error: 'Failed to delete project' })
  }
})

export default router
