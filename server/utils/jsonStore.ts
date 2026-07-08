import fs from 'fs/promises'

/**
 * 原子写 JSON 文件：先写临时文件，再 rename，防止写入中断留下半截 JSON。
 */
export async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const tmp = `${filePath}.tmp`
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8')
  await fs.rename(tmp, filePath)
}
