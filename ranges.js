import {ranks} from './poker.js'
export function combo(hand) {
  const [a,b]=hand.slice().sort((a,b)=>b%13-a%13)
  return ranks[a%13]+ranks[b%13]+(a%13===b%13?'':Math.floor(a/13)===Math.floor(b/13)?'s':'o')
}
// Cumulative opening tiers. Entries in each row are the extra combinations for later positions.
const tiers=[
  'AA KK QQ AKs AKo',
  'JJ TT AQs AQo AJs KQs',
  '99 88 77 ATs A9s A8s A7s A5s A4s AJo KJs KTs KQo QJs QTs JTs T9s 98s',
  '66 55 A6s A3s A2s ATo KJo K9s QJo Q9s J9s T8s 87s 76s',
  '44 33 22 A9o A8o KTo K8s K7s K6s K5s QTo Q8s JTo J8s 97s 86s 65s 54s',
  'A7o A6o A5o A4o A3o A2o K9o K8o K4s K3s K2s Q9o Q7s Q6s Q5s Q4s Q3s J9o J7s J6s T9o T7s T6s 98o 96s 95s 87o 85s 75s 74s 64s 53s 43s',
  'K7o K6o K5o Q8o Q2s J8o J5s T8o T5s 97o 94s 86o 84s 76o 73s 65o 63s 54o 52s 42s 32s'
]
const levels=new Map(tiers.flatMap((line,i)=>line.split(' ').map(c=>[c,i])))
export const tier=h=>levels.get(combo(h))??7
export const openings={UTG:2,HJ:3,CO:4,BTN:5,SB:5,BB:4}
