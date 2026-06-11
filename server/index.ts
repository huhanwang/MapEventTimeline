import express from 'express'
import cors from 'cors'
import path from 'path'
import { fileURLToPath } from 'url'
import assetsRouter from './routes/assets.js'
import projectsRouter from './routes/projects.js'
import prefabsRouter from './routes/prefabs.js'
import exportJobsRouter from './routes/exportJobs.js'

const app = express()
const PORT = 3001

app.use(cors({ origin: ['http://localhost:5173', 'http://localhost:5174'] }))
app.use(express.json({ limit: '50mb' }))

const __dirname = path.dirname(fileURLToPath(import.meta.url))
app.use('/uploads', express.static(path.join(__dirname, 'data/uploads')))

app.use('/api/assets', assetsRouter)
app.use('/api/projects', projectsRouter)
app.use('/api/prefabs', prefabsRouter)
app.use('/api/export-jobs', exportJobsRouter)

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`)
})
