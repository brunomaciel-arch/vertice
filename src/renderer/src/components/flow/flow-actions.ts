import type { ReactFlowInstance } from '@xyflow/react'
import { toast } from 'sonner'
import type { FlowEdge, FlowNode } from '@renderer/lib/flow-model'
import { assetUrl } from '@renderer/lib/utils'
import { useFlow } from '@renderer/store/flow-store'
import { useWorld } from '@renderer/store/world-store'

type Rf = ReactFlowInstance<FlowNode, FlowEdge>

export function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

/** Flow coordinates of the middle of the visible canvas, with a small cascade so new nodes do not stack. */
export function centerPosition(rf: Rf, cascade = 0): { x: number; y: number } {
  const rect = document.querySelector('.react-flow')?.getBoundingClientRect()
  const p = rf.screenToFlowPosition({ x: (rect?.left ?? 0) + (rect?.width ?? 800) / 2 - 150, y: (rect?.top ?? 0) + (rect?.height ?? 600) / 2 - 90 })
  return { x: Math.round(p.x + (cascade % 6) * 28), y: Math.round(p.y + (cascade % 6) * 28) }
}

function naturalSize(url: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight })
    img.onerror = () => resolve({ w: 320, h: 220 })
    img.src = url
  })
}

export async function addImageFromAsset(assetPath: string, position: { x: number; y: number }): Promise<void> {
  const worldId = useWorld.getState().worldId
  if (!worldId) return
  const { w, h } = await naturalSize(assetUrl(worldId, assetPath))
  const scale = Math.min(1, 360 / Math.max(w, h, 1))
  useFlow.getState().addImage(assetPath, position, Math.max(80, Math.round(w * scale)), Math.max(60, Math.round(h * scale)))
}

const EXT_BY_TYPE: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }

/** Pasted or dropped image files become Image nodes. Dropped files with a disk path are copied by the main process. */
export async function addImagesFromFiles(files: File[], position: { x: number; y: number }, fromDrop: boolean): Promise<void> {
  const worldId = useWorld.getState().worldId
  if (!worldId) return
  let offset = 0
  try {
    if (fromDrop) {
      const result = await window.api.files.importDropped(worldId, 'assets/images', files)
      for (const path of result.imported) {
        await addImageFromAsset(path, { x: position.x + offset * 30, y: position.y + offset * 30 })
        offset++
      }
      if (result.skipped > 0) toast.warning(`${result.skipped} arquivo(s) ignorado(s): só imagens são aceitas no canvas.`)
      return
    }
    for (const file of files) {
      const ext = EXT_BY_TYPE[file.type]
      if (!ext) continue
      const bytes = new Uint8Array(await file.arrayBuffer())
      const path = await window.api.images.saveBytes(worldId, ext, bytes)
      await addImageFromAsset(path, { x: position.x + offset * 30, y: position.y + offset * 30 })
      offset++
    }
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Não foi possível adicionar a imagem.')
  }
}
