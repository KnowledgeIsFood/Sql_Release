import { readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const sizes = [256, 48, 32, 16]
const images = sizes.map((size) => {
  const data = readFileSync(join(root, 'build', `icon-${size}.png`))
  return { size, data }
})

const count = images.length
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(count, 4)

const entries = []
let offset = 6 + 16 * count
for (const image of images) {
  const entry = Buffer.alloc(16)
  entry[0] = image.size >= 256 ? 0 : image.size
  entry[1] = image.size >= 256 ? 0 : image.size
  entry.writeUInt16LE(1, 4)
  entry.writeUInt16LE(32, 6)
  entry.writeUInt32LE(image.data.length, 8)
  entry.writeUInt32LE(offset, 12)
  entries.push(entry)
  offset += image.data.length
}

writeFileSync(join(root, 'build', 'icon.ico'), Buffer.concat([header, ...entries, ...images.map((item) => item.data)]))
console.log('wrote build/icon.ico')
