import { Vector3 } from 'three'
import Hex from './hex'
// Represents a hexagonal grid that can is used to place objects on.
const SQRT_THREE = Math.sqrt(3)

export default class HexGrid {
  constructor (center) {
    this.center = center.clone ? center.clone() : new Vector3(center.x, center.y, center.z)
    this.populatedHexes = []
  }

  toAxial (position) {
    const x = position.x - this.center.x
    const y = position.y - this.center.y
    const q = Math.round(x / 1.5)
    const r = Math.round(q / 2 - y / SQRT_THREE)
    return { q, r }
  }

  toPosition (q, r) {
    return new Vector3(
      this.center.x + 1.5 * q,
      this.center.y + SQRT_THREE * (q / 2 - r),
      this.center.z
    )
  }

  createMap (initialRadius) {
    this.populatedHexes = []
    const center = this.toPosition(0, 0)
    this.addHex(center)

    for (let radius = 1; radius <= initialRadius; radius++) {
      for (const point of this.ring(center, radius)) {
        this.addHex(point)
      }
    }

    // console.log(`got ${this.populatedHexes.length} hexagons`)
  }

  addHex (point) {
    const hex = new Hex(point)
    this.populatedHexes.push(hex)
    return hex
  }

  ring (center, radius) {
    const pts = []
    if (radius <= 0) {
      return pts
    }

    const { q: centerQ, r: centerR } = this.toAxial(center)
    for (let q = -radius; q <= radius; q++) {
      for (let r = -radius; r <= radius; r++) {
        if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q - r)) === radius) {
          pts.push(this.toPosition(centerQ + q, centerR + r))
        }
      }
    }
    return pts
  }
}
