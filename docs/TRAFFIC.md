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
  - **Opposite roads together:** facing roads share the green. Cars turning left give way to oncoming cars and turn in a gap, or at the end of the green. Wide roads (more than two lanes each way) still go one at a time.
- **Green time:**
  - **Smart (sensors):** green lasts at least *Minimum green*, stays while cars keep arriving, and ends after a 3 s gap or at *Maximum green*. A road with nobody waiting is skipped.
  - **Fixed:** every road gets *Green* seconds, whether cars are waiting or not.
- **Yellow and all red from the speed and junction size** (on by default): yellow = 1 s + speed ÷ (2 × 3 m/s²), from 3 to 6 s (the ITE formula); all red = (junction width + a car's length) ÷ speed, from 1 to 4 s. Switch it off to type your own times.
- **Turn right on red after stopping:** cars turning right stop at the line, then go when nothing is crossing.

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
