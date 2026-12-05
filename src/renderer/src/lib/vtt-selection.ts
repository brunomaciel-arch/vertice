import { removeTokens } from '@renderer/lib/vtt-tokens'
import { NO_SELECTION, selectionSize, useVtt } from '@renderer/store/vtt-store'

/** Deletes everything selected on the VTT (tokens, walls/doors, free lights) as a single undo step. */
export function deleteSelection(): void {
  const s = useVtt.getState()
  const sel = s.selection
  if (!selectionSize(sel)) return
  const tokens = new Set(sel.tokens)
  const walls = new Set(sel.walls)
  const lights = new Set(sel.lights)
  const fog = new Set(sel.fog)
  const templates = new Set(sel.templates)
  const drawings = new Set(sel.drawings)
  s.mutate((sc) => {
    const out = tokens.size ? removeTokens(sc, tokens) : sc
    return {
      ...out,
      templates: out.templates.filter((t) => !templates.has(t.id)),
      drawings: out.drawings.filter((d) => !drawings.has(d.id)),
      walls: out.walls.filter((w) => !walls.has(w.id)),
      lights: out.lights.filter((l) => !lights.has(l.id)),
      fog: fog.size ? { ...out.fog, ops: out.fog.ops.filter((o) => !fog.has(o.id)) } : out.fog
    }
  })
  s.select(NO_SELECTION)
}
