import { useEffect, useState, type FormEvent } from 'react'
import { pickImageSource } from '@renderer/components/ImagePicker'
import { Crop, ImagePlus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ImageFraming, WorldMeta } from '@shared/types'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Input, Textarea } from '@renderer/components/ui/input'
import { ImageFramingDialog, type FramingRequest } from '@renderer/components/ImageFramingDialog'
import { framedImgStyle } from '@renderer/lib/framing'
import { assetUrl, pickedImageUrl } from '@renderer/lib/utils'
import { useApp } from '@renderer/store/app-store'

export function WorldFormDialog(): JSX.Element {
  const state = useApp((s) => s.worldDialog)
  const openWorldDialog = useApp((s) => s.openWorldDialog)
  const saveWorld = useApp((s) => s.saveWorld)

  const editing: WorldMeta | null = state?.mode === 'edit' ? state.world : null
  const [name, setName] = useState('')
  const [summary, setSummary] = useState('')
  const [coverToken, setCoverToken] = useState<string | null>(null)
  /** A picture already in this world's Files, copied into the covers folder on save. */
  const [coverFromAsset, setCoverFromAsset] = useState<string | null>(null)
  const [coverName, setCoverName] = useState<string | null>(null)
  const [removeCover, setRemoveCover] = useState(false)
  const [saving, setSaving] = useState(false)
  const [coverFraming, setCoverFraming] = useState<ImageFraming | null>(null)
  const [framingRequest, setFramingRequest] = useState<FramingRequest | null>(null)

  useEffect(() => {
    if (!state) return
    setName(state.mode === 'edit' ? state.world.name : '')
    setSummary(state.mode === 'edit' ? state.world.summary : '')
    setCoverToken(null)
    setCoverFromAsset(null)
    setCoverName(null)
    setRemoveCover(false)
    setSaving(false)
    setCoverFraming(state.mode === 'edit' ? (state.world.coverFraming ?? null) : null)
  }, [state])

  async function chooseCover(): Promise<void> {
    try {
      // a new world has no Files yet: straight to the computer
      if (!editing) {
        const picked = await window.api.worlds.pickCover()
        if (!picked) return
        setCoverToken(picked.token)
        setCoverFromAsset(null)
        setCoverName(picked.fileName)
        setRemoveCover(false)
        setCoverFraming(null)
        return
      }
      const r = await pickImageSource(editing.id, 'Escolher capa do mundo', () => window.api.worlds.pickCover())
      if (!r) return
      if ('asset' in r) {
        setCoverFromAsset(r.asset)
        setCoverToken(null)
        setCoverName(r.asset.split('/').pop() ?? r.asset)
      } else {
        setCoverToken(r.uploaded.token)
        setCoverFromAsset(null)
        setCoverName(r.uploaded.fileName)
      }
      setRemoveCover(false)
      setCoverFraming(null)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível abrir a imagem.')
    }
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    const ok = await saveWorld(editing?.id ?? null, { name, summary, coverToken, coverFromAsset, removeCover, coverFraming })
    setSaving(false)
    if (ok) openWorldDialog(null)
  }

  const hasExistingCover = Boolean(editing?.coverAssetPath) && !removeCover
  const showsPreview = coverToken !== null || coverFromAsset !== null || hasExistingCover
  const coverSrc = coverToken ? pickedImageUrl(coverToken) : coverFromAsset && editing ? assetUrl(editing.id, coverFromAsset) : hasExistingCover && editing?.coverAssetPath ? assetUrl(editing.id, editing.coverAssetPath, editing.updatedAt) : null

  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && !saving && openWorldDialog(null)}>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar mundo' : 'Novo mundo'}</DialogTitle>
            <DialogDescription>
              {editing
                ? 'Altere o nome, o resumo ou a imagem de capa.'
                : 'Cada mundo vira uma pasta no seu Vault, com wiki, fluxos, fichas e arquivos próprios.'}
            </DialogDescription>
          </DialogHeader>

          <label className="grid gap-1.5">
            <span className="text-sm font-medium">Nome</span>
            <Input
              autoFocus
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Aetoria"
              required
            />
          </label>

          <label className="grid gap-1.5">
            <span className="text-sm font-medium">Resumo</span>
            <Textarea
              value={summary}
              maxLength={600}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Uma ou duas frases sobre o mundo (opcional)"
            />
          </label>

          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Imagem de capa</span>
            <div className="flex items-center gap-3">
              <div className="aspect-[16/9] w-28 shrink-0 overflow-hidden rounded-md border">
                {coverSrc ? (
                  <img src={coverSrc} alt="Prévia da capa" className="block" style={framedImgStyle(coverFraming)} />
                ) : (
                  <div className="tactical-grid flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                    Sem capa
                  </div>
                )}
              </div>
              <div className="flex flex-col items-start gap-1.5">
                <Button variant="outline" size="sm" onClick={() => void chooseCover()}>
                  <ImagePlus /> {showsPreview ? 'Trocar imagem…' : 'Escolher imagem…'}
                </Button>
                {coverSrc && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setFramingRequest({
                        title: 'Ajustar capa do mundo',
                        src: coverSrc,
                        framing: coverFraming,
                        aspect: '16 / 9',
                        onSave: setCoverFraming
                      })
                    }
                  >
                    <Crop /> Ajustar enquadramento
                  </Button>
                )}
                {showsPreview && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setCoverToken(null)
                      setCoverName(null)
                      setRemoveCover(true)
                      setCoverFraming(null)
                    }}
                  >
                    <Trash2 /> Remover capa
                  </Button>
                )}
              </div>
            </div>
            {coverName && <p className="truncate text-xs text-muted-foreground">{coverName}</p>}
          </div>

          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => openWorldDialog(null)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving || !name.trim()}>
              {editing ? 'Salvar alterações' : 'Criar mundo'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      <ImageFramingDialog request={framingRequest} onClose={() => setFramingRequest(null)} />
    </Dialog>
  )
}
