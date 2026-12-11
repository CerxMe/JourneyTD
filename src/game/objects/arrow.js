import { ArrowHelper, Vector2 } from "three";

import Selection from "./selection";
import HexGrid from "./hexGrid";

export default class InterhexArrow {
    constructor (points) {
        this.SNAKE = points // points leg touches
      }
    resolve(){
      // CALCULATE INTERSECTION RESOLUTION (PICK OPTIMAL PATH)
      const selection = new Selection()

      // SIMULATE A 2D PLANE [LAYER WITH PACKED HEXAGONS] AT THE ORIGIN POINT OF A MIDDLE HEXAGON
      // Usage: 
      const grid = new HexGrid(new Vector2(0,0))
      const ring = grid.ring(grid.center)

      // ASSING SELECTION (0-6)
      switch (key) {
        case 0:
          return({q: 'top left'})
        case 1:
          return({w: 'top'})
        case 2:
          return({e: 'top right'})
        case 3:
          return({a: 'bottom left'})
        case 4:
          return({s: 'bottom'})
        case 5:
          return({d: 'bottom right'})
      default:
          break;
      }
      

      const directions = {
        q: 'top left',
        w: 'top',
        e: 'top right',
        a: 'bottom left',
        s: 'bottom',
        d: 'bottom right'
      }
      const keys = Object.keys(directions).fill({},0,1)





    // ON EVENT - EXTEND


    // BEFORE MOVE:
  //   const arw = new THREE.Shape()
  //   arw.moveTo(0, 0)
  //   // draw the snake leg
  //   for (let i = 0; i < 7; i++) {
  //     const radius = size
  //     const angle = i * Math.PI / 3
  //     if (i === 0) {
  //       hex.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
  //     } else {
  //       hex.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
  //     }
  //   }

    }


    // HEX MID TO CORRESPONDING HEX SIDE
}