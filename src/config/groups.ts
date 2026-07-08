/** 默认分组名称（新建对象未指定分组时使用） */
export const DEFAULT_GROUP = '未分组'

/** 预设分组列表（按顺序显示） */
export const PRESET_GROUPS: string[] = [
  '作战单位',
  '地理背景',
  '战术符号',
  '屏幕元素',
]

/** 获取对象的分组名，没有时返回默认分组 */
export function getObjectGroup(meta: { group?: string }): string {
  return meta.group || DEFAULT_GROUP
}

/**
 * 合并预设分组和项目中已有的自定义分组，返回排序后的完整列表。
 * 顺序：预设分组 → 自定义分组（字母序）→ 未分组
 */
export function mergeGroups(customGroups: string[]): string[] {
  const custom = [...new Set(customGroups)].filter(g => !PRESET_GROUPS.includes(g) && g !== DEFAULT_GROUP)
  custom.sort()
  return [...PRESET_GROUPS, ...custom, DEFAULT_GROUP]
}
