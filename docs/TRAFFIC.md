# Traffic

Cars on the road lanes, people on the sidewalks and traffic lights at the junctions. The traffic runs in the 3D tab and in exported HTML.

## Cars and people (Dynamic creation > Assets)

**Cars** and **People** open the catalog of low-poly models, with a turning preview of each model in all its colours.

- **Cars:** sedan, hatchback, SUV, taxi, van and bus.
- **People:** casual, formal, thobe/abaya and child.

Tick the models the traffic should use and click **Save**.

## Running it (3D tab > Traffic)

- **Traffic running** starts or stops the cars and people.
- **Cars / People** set how many there are.
- **Speed limit** sets how fast cars drive (each car drives at 85–110% of it).
- **Simulation speed** slows the whole traffic down or speeds it up (0–4×).
- **Show lane system** draws glowing arrows along every lane:
  - cyan along a street, pink against it;
  - through junctions: yellow for left turns, green for right turns;
  - thin glowing curves for the turn paths.

### Traffic lights

Lights follow the usual real-world rules: each road gets **green**, then **yellow**, then a short **all red** while the junction empties, then the next road's turn. Traffic keeps to the right.

- **Lights at:**
  - **Every junction** where three or more roads meet;
  - **Main roads only:** junctions with a road 12 m wide or more. The others have no lights;
  - **No lights:** at every junction drivers give way, the wider road first.
- **Who goes together:**
  - **Each road in turn:** one road has green at a time, so nobody crosses another car's path. Safest; each road waits for all the others.
  - **Opposite roads together** (the default): facing roads share the green. Cars turning left give way to oncoming cars and turn in a gap, or at the end of the green. Wide roads (more than two lanes each way) still go one at a time.
- **Green time:**
  - **Smart (sensors):** green lasts at least *Minimum green*, stays while cars are queued at the line or reach it within 2.5 s, and ends after a 1.2 s gap in that (about a 3.5 s gap between cars) or at *Maximum green*. A road with nobody waiting is skipped.
  - **Fixed:** every road gets *Green* seconds, whether cars are waiting or not.
- **Yellow and all red from the speed and junction size** (on by default): yellow = 1 s + speed ÷ (2 × 3 m/s²), from 3 to 6 s (the ITE formula); all red = (junction width + a car's length) ÷ speed, from 1 to 4 s. Switch it off to type your own times.
- **Turn right on red after stopping:** cars turning right stop at the line, then go when nothing is crossing.

### At the junction

- **Where cars stop:** the front bumper stops about 0.8 m before the stop line. Each road's stop line stands clear of the widest road it crosses (a main road's cars stop just before a narrow side street, not as far back as the side street's own line).
- **Into the junction only when it is free:** a car goes in only when no car is on (or has started into) a turn that crosses or joins its own, and when there is room for it on the road it turns into, so nobody stops inside the junction or drives through another car.
- **Who gives way:** with lights, a left turn gives way to oncoming cars going straight or turning right (a gap of 4.5 s), and a car turning right on red gives way to everyone with green. Without lights (or flashing): the wider road first; on equal roads whoever stopped first goes first, and a car arriving gives way to the car on its right. After a long wait (20 s) a car from the smaller road takes a shorter gap.
- **Yellow:** a car that can still stop, stops; one too close goes on. Once its front is past the line it drives through.
- **Driving:** cars leave a queue about 2 s apart. Faster simulation speeds run in steps of 0.1 s, so cars still see each other in time. Long cars (buses) follow a turn with their front and rear wheels instead of swinging out of their lane.

**Each junction** (choose it in the list; **Show this junction** frames it and rings it in the view):

- **Normal cycle**
- **Keep green for traffic from the …** (named by compass direction)
- **All red (stop everyone)**
- **Flashing yellow (give way)**
- **Switched off (give way)**

The **Now** line shows what that junction is doing, for example *Green for traffic from the north (12 s)*. **All back to normal** resets every junction.

### Lane rules

- Left turns go from the leftmost lane into the leftmost lane; right turns from the rightmost into the rightmost; going straight keeps the lane.
- At a T-junction every lane has a turn: on a two-lane approach, the left lane turns left and the right lane turns right.
- **No U-turns.** At an open road end cars drive out of the scene, and new cars drive in.
- A road drawn straight through a junction is split there, so the side roads meet it. A road drawn both whole and in pieces is kept once. Roads crossing at different heights (a bridge) cross without a junction.
- A junction never joins both ends of the same road, so short roads still make proper junctions.

### Place by hand

1. Choose a car or person model.
2. Click **Place car** or **Place person**.
3. Click in the view. The car snaps to the nearest lane, the person to the nearest sidewalk (within 12 m).

Placed ones stay when the numbers change. **Remove placed** clears them.

### Draw lanes

Generated roads (Generate tab) get their lanes automatically: each street's centreline, width and number of lanes each way come from the road model. Traffic keeps to the right.

Imported scenes and linked HTML have no lane data, so you draw it:

1. Choose the lanes (1 or 2 each way, or one-way) and the road width.
2. Click **Draw a road lane**.
3. Click along the middle of the road. Double-click or press Enter to finish.

- **Joining roads:** ends within 3 m of another drawn road join it.
- **Junctions:** three or more roads meeting make a junction (with lights, depending on **Lights at**).
- **Remove last** removes the last road you drew.

Settings, drawn lanes and placed cars and people are kept per scene (`workspace/traffic`).

## Imported scenes: roads found in the scene

An imported scene has no generated roads, so the Traffic panel looks for them in the scene's objects
(**Roads found in the scene**, shown only for imported scenes; on by default).

- **Which objects count:**
  - objects (or parts inside them) named *road, street, asphalt, highway, carriageway* or *motorway*;
  - Layout objects in the **Street** group.
- **Left out:** buildings, plants, interiors and characters, the ground (*ground, terrain, site, landscape, grass, plot*),
  and street parts that are not the driving surface (*sidewalk, pavement, kerb, markings, crossing, lamp, light, sign, pole,
  rail, barrier, fence, island, median, parking, car, tree* …). "Street" itself is not mistaken for "tree".
- **How:** the upward faces of these objects are drawn from above into a grid (0.5 m cells, coarser for very big scenes),
  small cracks between pieces are closed, the shape is thinned to its middle lines, and each piece between two junctions
  or ends becomes a street. Its width is measured from the middle line to the road's edge; the lanes each way follow the
  width (1; from 11 m 2; from 16 m 3; from 22 m 4). Pieces narrower than 3 m or wider than 40 m, and short stubs, are dropped.
- The found roads are used together with your drawn roads (**Draw lanes**). Untick the switch to use only the drawn ones;
  **Find roads again** reads the scene again after you move or add road objects. The note under it says how many pieces,
  object parts, lanes and junctions were found, or why none were.
- They go into the HTML export like the other lanes.

## How it works

- **Lanes:** each street becomes lanes offset to the right of travel. At a junction:
  - straight connections link lane *i* to lane *min(i, n−1)*;
  - left turns use the inner lane;
  - right turns use the outer lane.
- **Cars:** they follow the car ahead with the intelligent driver model.
  - They stop for red, and for yellow when they can stop safely; a car already too close to stop goes through.
  - At a junction without lights, they wait while another direction is crossing, the wider road first.
- **People:** they walk the sidewalks, which are joined at the corners.

## HTML export

The export carries the lanes, the options and the placed cars and people. The viewer runs the same simulation, with **Traffic** and **Lanes** buttons in its toolbar.
