import { mergeAttributes } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import { assetUrl } from '@renderer/lib/utils'

const PREFIX = /^vault-asset:\/\/[^/]+\//

/** Images are stored in Markdown by relative path (assets/...); the DOM shows them through vault-asset://. */
export function createImage(worldId: string) {
  return Image.extend({
    parseHTML() {
      return [
        {
          tag: 'img[src]',
          getAttrs: (el) => {
            const src = (el as HTMLElement).getAttribute('src') ?? ''
            return {
              src: PREFIX.test(src) ? decodeURIComponent(src.replace(PREFIX, '').split('?')[0]) : src,
              alt: (el as HTMLElement).getAttribute('alt'),
              title: (el as HTMLElement).getAttribute('title')
            }
          }
        }
      ]
    },
    renderHTML({ HTMLAttributes }) {
      const raw = String(HTMLAttributes.src ?? '')
      const src = raw.startsWith('assets/') ? assetUrl(worldId, raw) : raw
      return ['img', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, { src, draggable: 'false' })]
    }
  }).configure({ allowBase64: false })
}
