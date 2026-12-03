import { useEffect, useState } from 'react'
import { Input } from '@renderer/components/ui/input'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { useApp } from '@renderer/store/app-store'

export function ConfirmDialog(): JSX.Element {
  const confirm = useApp((s) => s.confirm)
  const askConfirm = useApp((s) => s.askConfirm)
  const [pending, setPending] = useState(false)

  async function run(): Promise<void> {
    if (!confirm) return
    setPending(true)
    try {
      await confirm.onConfirm()
    } finally {
      setPending(false)
      askConfirm(null)
    }
  }

  return (
    <Dialog open={confirm !== null} onOpenChange={(open) => !open && !pending && askConfirm(null)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{confirm?.title}</DialogTitle>
          <DialogDescription>{confirm?.description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => askConfirm(null)}>
            Cancelar
          </Button>
          <Button variant={confirm?.destructive ? 'destructive' : 'default'} disabled={pending} onClick={() => void run()}>
            {confirm?.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Short text prompt (rename…), opened with useApp().askText. */
export function PromptDialog(): JSX.Element {
  const prompt = useApp((s) => s.prompt)
  const askText = useApp((s) => s.askText)
  const [value, setValue] = useState('')
  const [pending, setPending] = useState(false)
  useEffect(() => {
    if (prompt) setValue(prompt.initial)
  }, [prompt])

  async function submit(): Promise<void> {
    if (!prompt || !value.trim() || pending) return
    setPending(true)
    try {
      await prompt.onSubmit(value.trim())
    } finally {
      setPending(false)
      askText(null)
    }
  }

  return (
    <Dialog open={prompt !== null} onOpenChange={(open) => !open && !pending && askText(null)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{prompt?.title}</DialogTitle>
          <DialogDescription className="sr-only">{prompt?.label}</DialogDescription>
        </DialogHeader>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">{prompt?.label}</span>
          <Input
            autoFocus
            value={value}
            maxLength={prompt?.maxLength ?? 120}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void submit()}
          />
        </label>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => askText(null)}>
            Cancelar
          </Button>
          <Button disabled={pending || !value.trim()} onClick={() => void submit()}>
            {prompt?.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
