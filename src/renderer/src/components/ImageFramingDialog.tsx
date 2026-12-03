import { useEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import type { ImageFraming } from '@shared/types'
import { DEFAULT_FRAMING, isDefaultFraming } from '@shared/image-framing'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { FramedImage } from '@renderer/components/sheet/PortraitFrame'
import { cn } from '@renderer/lib/utils'

export interface FramingRequest {
  title: string
  src: string
  framing: ImageFraming | null | undefined
  /** CSS aspect-ratio of the preview, matching where the image is shown. */
  aspect: string
  fit?: 'cover' | 'contain'
  /** Round preview (avatars shown as circles). */
  round?: boolean
  onSave: (framing: ImageFraming | null) => void
}

/** "Ajustar imagem": drag to reposition, zoom with the slider or the mouse wheel. Used by avatars, covers and image nodes. */
export function ImageFramingDialog({ request, onClose }: { request: FramingRequest | null; onClose: () => void }): JSX.Element {
  const [framing, setFraming] = useState<ImageFraming>(DEFAULT_FRAMING)
  useEffect(() => {
    if (request) setFraming(request.framing ?? DEFAULT_FRAMING)
  }, [request])

  return (
    <Dialog open={request !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{request?.title ?? 'Ajustar imagem'}</DialogTitle>
          <DialogDescription>Arraste a imagem para escolher a parte visível. Use o zoom (ou a roda do mouse) para aproximar.</DialogDescription>
        </DialogHeader>
        {request && (
          <div className={cn('mx-auto w-full', request.aspect === '1 / 1' ? 'max-w-[300px]' : 'max-w-md')}>
            <FramedImage
              src={request.src}
              alt="Prévia do enquadramento"
              aspect={request.aspect}
              fit={request.fit ?? 'cover'}
              framing={framing}
              editable
              onChange={setFraming}
              className={request.round ? 'rounded-full' : undefined}
            />
          </div>
        )}
        <div className="flex items-center gap-2 text-sm">
          <span className="w-12 shrink-0 text-muted-foreground">Zoom</span>
          <input
            type="range"
            aria-label="Zoom da imagem"
            min={1}
            max={5}
            step={0.05}
            value={framing.zoom}
            onChange={(e) => setFraming((f) => ({ ...f, zoom: Number(e.target.value) }))}
            className="min-w-0 flex-1 accent-[hsl(var(--primary))]"
          />
          <span className="w-12 text-right tabular-nums">{Math.round(framing.zoom * 100)}%</span>
          <Button variant="ghost" size="sm" disabled={isDefaultFraming(framing)} onClick={() => setFraming(DEFAULT_FRAMING)}>
            <RotateCcw /> Centralizar
          </Button>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            onClick={() => {
              request?.onSave(isDefaultFraming(framing) ? null : framing)
              onClose()
            }}
          >
            Aplicar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
