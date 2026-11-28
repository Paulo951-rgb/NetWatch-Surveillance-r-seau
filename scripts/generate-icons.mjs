#!/usr/bin/env node
/**
 * Génère les icônes InternetDNA (PNG 512 build + 256 resources + ICO + tray)
 * sans dépendance externe : marque « empreinte » cyan/violet sur fond nuit.
 */
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

const crc32 = (buffer) => {
  let crc = -1
  for (let i = 0; i < buffer.length; i++) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ -1) >>> 0
}

const chunk = (type, data) => {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crcBuffer = Buffer.alloc(4)
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crcBuffer])
}

function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const clamp01 = (value) => Math.max(0, Math.min(1, value))
const mix = (a, b, t) => a + (b - a) * t

function roundedRectDistance(x, y, size, radius) {
  const half = size / 2
  const dx = Math.abs(x - half) - (half - radius)
  const dy = Math.abs(y - half) - (half - radius)
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius
}

/** Arc d'empreinte : cercle partiel centré, ouvert vers le bas. */
function arcDistance(nx, ny, cx, cy, radius, from, to) {
  const dx = nx - cx
  const dy = ny - cy
  const distance = Math.abs(Math.hypot(dx, dy) - radius)
  let angle = Math.atan2(dy, dx)
  if (angle < 0) angle += Math.PI * 2
  if (angle >= from && angle <= to) return distance
  return Number.POSITIVE_INFINITY
}

function glow(nx, ny, cx, cy, scale) {
  return Math.exp(-((nx - cx) ** 2 + (ny - cy) ** 2) / scale)
}

const CYAN = [34, 211, 238]
const BLUE = [56, 189, 248]
const VIOLET = [167, 139, 250]

function helixColor(nx, ny) {
  const t = clamp01((nx - 0.25) / 0.5)
  const base = t < 0.5 ? mix(CYAN[0], BLUE[0], t * 2) : mix(BLUE[0], VIOLET[0], (t - 0.5) * 2)
  const second = t < 0.5 ? mix(CYAN[1], BLUE[1], t * 2) : mix(BLUE[1], VIOLET[1], (t - 0.5) * 2)
  const third = t < 0.5 ? mix(CYAN[2], BLUE[2], t * 2) : mix(BLUE[2], VIOLET[2], (t - 0.5) * 2)
  return [base, second, third]
}

function sample(x, y, size, transparent) {
  const nx = x / size
  const ny = y / size
  const edge = roundedRectDistance(x, y, size, 0.22 * size)
  if (edge > 0) return [0, 0, 0, 0]

  if (transparent) {
    let alpha = 0
    let color = CYAN
    for (let index = 0; index < 4; index++) {
      const radius = 0.13 + index * 0.075
      const from = Math.PI * 0.08
      const to = Math.PI * 0.92
      const d = arcDistance(nx, ny, 0.5, 0.5, radius, from, to)
      if (d < 0.026) {
        color = helixColor(nx, ny)
        alpha = Math.max(alpha, 1 - d / 0.026)
      }
    }
    const core = Math.abs(nx - 0.5) < 0.022 && ny > 0.3 && ny < 0.78
    if (core) alpha = Math.max(alpha, 1)
    return [...color, Math.round(alpha * 255)]
  }

  // Fond nuit avec halo discret.
  const halo = glow(nx, ny, 0.5, 0.45, 0.09)
  const base = mix(5, 12, halo)
  let r = base
  let g = mix(8, 26, halo)
  let b = mix(15, 42, halo)

  // Motif empreinte : 4 arcs partiels + cœur.
  let intensity = 0
  for (let index = 0; index < 4; index++) {
    const radius = 0.135 + index * 0.072
    const from = Math.PI * 0.06
    const to = Math.PI * 0.94
    const d = arcDistance(nx, ny, 0.5, 0.5, radius, from, to)
    if (d < 0.03) intensity = Math.max(intensity, 1 - d / 0.03)
  }
  const core = Math.abs(nx - 0.5) < 0.024 && ny > 0.28 && ny < 0.8
  if (core) intensity = Math.max(intensity, 0.95)
  if (intensity > 0) {
    const color = helixColor(nx, ny)
    r = mix(r, color[0], intensity)
    g = mix(g, color[1], intensity)
    b = mix(b, color[2], intensity)
  }

  return [Math.round(r), Math.round(g), Math.round(b), 255]
}

function render(size, transparent = false) {
  const rgba = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = sample(x + 0.5, y + 0.5, size, transparent)
      const offset = (y * size + x) * 4
      rgba[offset] = r
      rgba[offset + 1] = g
      rgba[offset + 2] = b
      rgba[offset + 3] = a
    }
  }
  return encodePng(size, size, rgba)
}

function icoFrom(png, size) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(1, 4)
  const entry = Buffer.alloc(16)
  entry[0] = size >= 256 ? 0 : size
  entry[1] = size >= 256 ? 0 : size
  entry.writeUInt16LE(1, 4)
  entry.writeUInt16LE(32, 6)
  entry.writeUInt32LE(png.length, 8)
  entry.writeUInt32LE(22, 12)
  return Buffer.concat([header, entry, png])
}

mkdirSync(resolve(root, 'build'), { recursive: true })
mkdirSync(resolve(root, 'resources'), { recursive: true })

const appPng = render(512, false)
const smallPng = render(256, false)
const trayPng = render(64, true)
writeFileSync(resolve(root, 'build/icon.png'), appPng)
writeFileSync(resolve(root, 'build/icon.ico'), icoFrom(smallPng, 256))
writeFileSync(resolve(root, 'resources/icon.png'), smallPng)
writeFileSync(resolve(root, 'resources/tray.png'), trayPng)
console.log('Icônes InternetDNA générées : build/icon.png, build/icon.ico, resources/icon.png, resources/tray.png')
