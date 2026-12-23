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

Ten more live in `contraption-puzzles.js`, each with its own rules, pages and drawing:

| Fault | The operator sees | The manual says |
|---|---|---|
| Star Window | some of nine squares lit | four charts: match the stars, press the ringed square |
| Ballast | four coloured crates and a target number | what each colour weighs |
| Signal Lamp | a lamp flashing four long or short | which button each message means |
| Copycat Lamps | a lamp flashing three colours, and a badge | a colour swap table per badge |
| Ticket Machine | a word, and buttons YES, YEP, YEAH, AYE | which corner for each word (spell it: THEIR or THERE?) |
| Compass | a needle and a flag | a turning rule per flag colour |
| Marsh | a hat, a flag, a lantern, stepping stones | three maps of safe stones |
| Tea Urn | four jars | clues to the order, one per page |
| Stowaway | six faces | four clues, one per page |
| Cogworks | three cogs with coloured hubs | where each arrow points, and the COPYCAT rule |

A voyage has nine faults, drawn from a bag of all fourteen, so none repeats within a voyage and the rest
turn up next time. `?puzzles=marsh,tea` asks for particular ones in practice. The ten are painted flat by
one builder, so a new one needs no 3D code.

Each card is a separate sheet, dealt round the crew, so nobody holds enough alone. With two or more crew,
some words are blotted out and the word is on somebody else's scrap (a lobby switch, on by default and
remembered by the host, turns this off). Everything is re-made every game, so
nothing can be learnt by heart.

On a phone the fault names at the top are buttons: tap one to see only its pages (torn scraps always show).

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
`contraption-play.js` (rules, pure), `contraption-puzzles.js` (ten of the faults), `contraption.js` (page and room), `contraption-3d.js` (cabin, WebXR,
input; only the operator's device loads it and Three.js), `contraption.html`.

## Easy to touch (a firm requirement)
Fiddly interaction spoils VR, so: nothing is grabbed, dragged or aimed precisely. Every control has a touch
area much larger than its picture; a pointing hand snaps to the nearest control (8 degrees) and holds it
through a wobble (11); the target is framed in light with a haptic tick; trigger, grip, A/B/X/Y or a
bare-hand pinch all press it; one squeeze is one press; stations wrap round you within reach.
