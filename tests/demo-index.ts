import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { mockVision } from './synthetic-vision'
import pets from '../web/public/models/twin_catalog.json'

// Run only to rebuild the synthetic fixture with the bundled stock portraits.
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  const vectors: Buffer[] = []
  for (const pet of pets) {
    const jpg = await readFile(new URL('../web/public/pets/' + pet.avatar_svg_seed + '.jpg', import.meta.url))
    const bytes = await page.evaluate(async base64 => {
      const image = new Image()
      image.src = 'data:image/jpeg;base64,' + base64
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 224
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0, 224, 224)
      return Array.from(ctx.getImageData(0, 0, 224, 224).data)
    }, jpg.toString('base64'))
    const { embedding } = mockVision(new Uint8ClampedArray(bytes))
    pet.emb_scale = Math.max(...embedding.map(Math.abs)) / 127
    vectors.push(Buffer.from(Int8Array.from(embedding, x => Math.round(x / pet.emb_scale))))
  }
  const dir = new URL('./node_modules/.tmp/synthetic/', import.meta.url)
  await mkdir(dir, { recursive: true })
  await writeFile(new URL('twin_catalog.json', dir), JSON.stringify(pets, null, 2) + '\n')
  const binary = Buffer.concat(vectors)
  await writeFile(new URL('twin_index_int8.bin', dir), binary)
  const sha256 = createHash('sha256').update(binary).digest('hex')
  await writeFile(new URL('demo-index.json', dir), JSON.stringify({ sha256 }) + '\n')
} finally { await browser.close() }
