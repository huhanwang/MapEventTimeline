import type { SceneObject } from '../types/project'

/**
 * 在对象树中递归查找指定 id 的对象。
 */
export function findObjectById(objects: SceneObject[], id: string): SceneObject | undefined {
  for (const obj of objects) {
    if (obj.id === id) return obj
    if (obj.children?.length) {
      const found = findObjectById(obj.children, id)
      if (found) return found
    }
  }
  return undefined
}

/**
 * 在对象树中查找指定 id 的父对象和在父列表中的下标。
 * 未找到时返回 { parent: null, index: -1 }。
 */
export function findParentAndIndex(
  objects: SceneObject[],
  id: string,
  parent: SceneObject | null = null
): { parent: SceneObject | null; index: number } {
  for (let i = 0; i < objects.length; i++) {
    if (objects[i].id === id) return { parent, index: i }
    const found = findParentAndIndex(objects[i].children ?? [], id, objects[i])
    if (found.index >= 0) return found
  }
  return { parent: null, index: -1 }
}

/**
 * 判断 obj 的子树中是否包含指定 id。
 */
export function containsObjectId(obj: SceneObject, id: string): boolean {
  return obj.children?.some(child => child.id === id || containsObjectId(child, id)) ?? false
}

/**
 * 把对象树扁平化为数组（深度优先）。
 */
export function flattenObjects(objects: SceneObject[]): SceneObject[] {
  const result: SceneObject[] = []
  for (const obj of objects) {
    result.push(obj)
    if (obj.children?.length) result.push(...flattenObjects(obj.children))
  }
  return result
}

/**
 * 把对象树扁平化为 Map<id, SceneObject>，方便 O(1) 查找。
 */
export function flattenObjectsById(objects: SceneObject[], out = new Map<string, SceneObject>()): Map<string, SceneObject> {
  for (const obj of objects) {
    out.set(obj.id, obj)
    if (obj.children?.length) flattenObjectsById(obj.children, out)
  }
  return out
}
