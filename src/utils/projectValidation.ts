import type { Component, ProjectFile, SceneObject, TrackNode } from '../types/project'

export interface ProjectValidationIssue {
  path: string
  message: string
  severity: 'error' | 'warning'
}

export class ProjectValidationError extends Error {
  issues: ProjectValidationIssue[]

  constructor(issues: ProjectValidationIssue[]) {
    super(formatProjectValidationIssues(issues))
    this.name = 'ProjectValidationError'
    this.issues = issues
  }
}

export function validateProject(project: ProjectFile): ProjectValidationIssue[] {
  const issues: ProjectValidationIssue[] = []
  const objectIds = new Set<string>()
  const actSeqs = new Set<number>()

  if (!project.meta?.id) addIssue(issues, 'meta.id', '项目 id 不能为空')
  if (!project.meta?.title) addIssue(issues, 'meta.title', '项目标题不能为空')

  project.acts.forEach((act, index) => {
    const path = `acts[${index}]`
    if (!Number.isFinite(act.seq)) addIssue(issues, `${path}.seq`, '幕 seq 必须是有效数字')
    else if (actSeqs.has(act.seq)) addIssue(issues, `${path}.seq`, `幕 seq 重复：${act.seq}`)
    else actSeqs.add(act.seq)
    if (!Number.isFinite(act.startTime) || act.startTime < 0) addIssue(issues, `${path}.startTime`, '幕开始时间必须大于等于 0')
    if (!Number.isFinite(act.duration) || act.duration <= 0) addIssue(issues, `${path}.duration`, '幕时长必须大于 0')
  })

  project.objects.forEach((obj, index) => {
    validateObject(obj, `objects[${index}]`, issues, objectIds, new Set<string>())
  })

  return issues
}

export function assertValidProject(project: ProjectFile) {
  const issues = validateProject(project)
  const errors = issues.filter(issue => issue.severity === 'error')
  if (errors.length > 0) throw new ProjectValidationError(errors)
}

export function formatProjectValidationIssues(issues: ProjectValidationIssue[], limit = 12): string {
  const shown = issues.slice(0, limit).map(issue => `${issue.path}: ${issue.message}`)
  const suffix = issues.length > limit ? `\n... 另有 ${issues.length - limit} 个问题` : ''
  return `项目数据校验失败：\n${shown.join('\n')}${suffix}`
}

function validateObject(
  obj: SceneObject,
  path: string,
  issues: ProjectValidationIssue[],
  objectIds: Set<string>,
  ancestors: Set<string>,
) {
  if (!obj.id) {
    addIssue(issues, `${path}.id`, '对象 id 不能为空')
  } else if (objectIds.has(obj.id)) {
    addIssue(issues, `${path}.id`, `对象 id 重复：${obj.id}`)
  } else {
    objectIds.add(obj.id)
  }

  if (obj.id && ancestors.has(obj.id)) {
    addIssue(issues, `${path}.children`, `对象存在父子循环：${obj.id}`)
    return
  }

  if (!obj.name) addIssue(issues, `${path}.name`, '对象名称不能为空')
  if (!obj.transform) addIssue(issues, `${path}.transform`, '对象 transform 缺失')
  else validateTransform(obj.transform, `${path}.transform`, issues)

  obj.components?.forEach((comp, index) => validateComponent(comp, `${path}.components[${index}]`, issues))
  obj.track?.forEach((track, index) => validateTrack(track, `${path}.track[${index}]`, issues))
  obj.keyframes?.forEach((kf, index) => {
    if (!kf.id) addIssue(issues, `${path}.keyframes[${index}].id`, '关键帧 id 不能为空')
    if (!Number.isFinite(kf.time) || kf.time < 0) addIssue(issues, `${path}.keyframes[${index}].time`, '关键帧时间必须大于等于 0')
  })

  const nextAncestors = new Set(ancestors)
  if (obj.id) nextAncestors.add(obj.id)
  obj.children?.forEach((child, index) => validateObject(child, `${path}.children[${index}]`, issues, objectIds, nextAncestors))
}

function validateTransform(transform: SceneObject['transform'], path: string, issues: ProjectValidationIssue[]) {
  for (const key of ['lon', 'lat', 'height', 'scale', 'rotation'] as const) {
    const value = transform[key]
    if (value !== undefined && !Number.isFinite(value)) addIssue(issues, `${path}.${key}`, `${key} 必须是有效数字`)
  }
}

function validateTrack(track: TrackNode, path: string, issues: ProjectValidationIssue[]) {
  if (!track.id) addIssue(issues, `${path}.id`, '轨道 id 不能为空')
  if (!Number.isFinite(track.startTime) || track.startTime < 0) addIssue(issues, `${path}.startTime`, '轨道开始时间必须大于等于 0')
  if (!Number.isFinite(track.duration) || track.duration <= 0) addIssue(issues, `${path}.duration`, '轨道时长必须大于 0')
  track.keyframes?.forEach((kf, index) => {
    const kfPath = `${path}.keyframes[${index}]`
    if (!Number.isFinite(kf.time) || kf.time < 0) addIssue(issues, `${kfPath}.time`, '轨道关键帧时间必须大于等于 0')
    else if (Number.isFinite(track.duration) && kf.time > track.duration) addIssue(issues, `${kfPath}.time`, '轨道关键帧超出轨道时长', 'warning')
  })
}

function validateComponent(comp: Component, path: string, issues: ProjectValidationIssue[]) {
  if (comp.type === 'media' && !comp.assetId) addIssue(issues, `${path}.assetId`, '媒体组件必须指定 assetId')
  if (comp.type === 'icon' && !comp.assetId) addIssue(issues, `${path}.assetId`, '图标组件必须指定 assetId')
  if (comp.type === 'model' && !comp.assetId) addIssue(issues, `${path}.assetId`, '模型组件必须指定 assetId')
  if (comp.type === 'circle' && (!Number.isFinite(comp.radius) || comp.radius <= 0)) addIssue(issues, `${path}.radius`, '圆形半径必须大于 0')
  if (comp.type === 'line' || comp.type === 'railway' || comp.type === 'blockade') {
    if (!Array.isArray(comp.points)) {
      if (isGeoHydratableComponent(comp)) addIssue(issues, `${path}.points`, '线类组件 points 缺失，将依赖 geo 补水', 'warning')
      else addIssue(issues, `${path}.points`, '线类组件 points 必须是数组')
    }
    else if (comp.points.length < 2) addIssue(issues, `${path}.points`, '线类组件至少需要 2 个点')
  }
  if (comp.type === 'polygon' && (!comp.shape || comp.shape === 'custom')) {
    if (!Array.isArray(comp.points)) {
      if (isGeoHydratableComponent(comp)) addIssue(issues, `${path}.points`, '自定义多边形 points 缺失，将依赖 geo 补水', 'warning')
      else addIssue(issues, `${path}.points`, '自定义多边形 points 必须是数组')
    }
    else if (comp.points.length < 3) addIssue(issues, `${path}.points`, '自定义多边形至少需要 3 个点')
  }
}

function isGeoHydratableComponent(comp: Component): boolean {
  return 'geoPreset' in comp && !!comp.geoPreset
}

function addIssue(issues: ProjectValidationIssue[], path: string, message: string, severity: ProjectValidationIssue['severity'] = 'error') {
  issues.push({ path, message, severity })
}
