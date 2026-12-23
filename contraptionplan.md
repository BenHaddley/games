# The Contraption — plan

One player is shut inside a wheezing time machine (a VR headset, or a screen). Everyone else holds the
instruction manual on their phones and cannot see the machine. Talk, or land among the dinosaurs.

**Inspired by** Keep Talking and Nobody Explodes (one person sees, the others read). The name, machine,
puzzles, symbols, words, pictures and sounds are our own, made in code.

## The game
- Three jumps through time, with 2, then 3, then 4 faults. All of a jump's faults are live at once.
- Each jump has a pressure clock (3:00, 3:30, 4:00). A mistake is a strike and costs 20 seconds.
- Three strikes or an empty clock: DINOSAURS. The same jump again, with new faults.

| Fault | The operator sees | The manual says |
|---|---|---|
| Pipes | coloured, patterned pipes, one hissing, a valve under each | three ordered rules and an "otherwise" |
| Levers | a lamp, levers with coloured knobs, a cord | one card per lamp colour: which knobs go up |
| Symbols | four buttons with odd symbols | four lists; find the list with all four, press in its order |
| Cuckoo | a clock whose bird calls, a coloured roof, a dial, a cord | one card per roof colour: a sum |

Each card is a separate sheet, dealt round the crew, so nobody holds enough alone. With two or more crew,
some words are blotted out and the word is on somebody else's scrap. Everything is re-made every game, so
nothing can be learnt by heart.

## Rooms
Host on the big screen (status only) or on the operator's own device (the operator is the host). Crew join by
QR or code. In a TV room any player can take the operator's seat. Up to 7: one operator, six crew.
**Practice** puts the manual beside the machine for one person. `?mode=demo` plays itself.

The host owns the game. The operator's device gets the machine's appearance, never the answers; crew phones
get sheets; spectator screens get the clock and strikes only.

## VR
No walking: you stand or sit and reach. Touch a control with a controller, or point, and pull the trigger.
Click a thumbstick to bring the cabin to your height again (children, sitting down).

## Files
`contraption-play.js` (rules, pure), `contraption.js` (page and room), `contraption-3d.js` (cabin, WebXR,
input; only the operator's device loads it and Three.js), `contraption.html`.

## Easy to touch (a firm requirement)
Fiddly interaction spoils VR, so: nothing is grabbed, dragged or aimed precisely. Every control has a touch
area much larger than its picture; a pointing hand snaps to the nearest control (8 degrees) and holds it
through a wobble (11); the target is framed in light with a haptic tick; trigger, grip, A/B/X/Y or a
bare-hand pinch all press it; one squeeze is one press; stations wrap round you within reach.
