# Giant's Pantry — plan

One player is a sleepy giant (VR headset, or a screen) standing at the kitchen table. Everyone else is a
critter on their own phone, carrying cheese home to the mousehole. Original names, art (the repo's own
critter cast) and sounds.

## Rules
- 90 seconds. The critters need `3 + 6 × critters` crumbs home; otherwise the giant wins.
- One crumb at a time: walk to the cheese, walk to the hole. The hole is safe.
- **Slam:** a shadow, then 0.75 s later the hand lands. Caught critters are flattened for 3.5 s, lose their
  crumb and pop up at the hole. Nobody is ever knocked out.
- **Teacups:** a critter can hide under one (safe from slams, can't move). The giant can lift a cup to
  turf it out.
- **Pepper pot:** a critter beside it can tip it: the giant sneezes and can't slam for 4 s. Then it refills.
- **Squeak:** anywhere else, the button squeaks: a distraction for your friends.
- Robot critters can fill the table. Practice: giant against robots. `?mode=demo` plays itself.

## Easy for the giant (a firm requirement)
No grabbing or precise aim. Point anywhere near a cup or critter and the marker snaps to it; trigger, grip
or A/X all work; or just slap the table. Click a thumbstick to bring the table back to your height.

## Netcode (lag must never feel unfair)
Each phone owns its own critter and moves it at once; it reports its position ~15 Hz. When a slam is
announced, each phone counts the 0.75 s from when it *heard*, and decides for itself whether it got out.
The host waits up to 0.9 s more for verdicts, then judges silent phones from their last position.

## Rooms and screens
Host on the big screen, or on the giant's own device. Up to 6 critters and 1 giant. The big screen shows
the table from above, what the giant sees, and highlights. Between rounds anyone can take the giant's seat.
