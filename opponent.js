import {bots} from './agents.js'

// One request per turn. No shared game object, deck, or other private cards.
self.onmessage=({data:{ticket,seat,view}})=>{
  self.postMessage({ticket,move:bots[seat].decide(view)})
}
