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
  - through junctions: yellow for left turns, green for right turns, red for U-turns at dead ends;
  - thin glowing curves for the turn paths.

### Traffic lights

- **Where they go:** a light is placed automatically at every junction where three or more roads meet.
- **How they cycle:** they alternate between two directions (green, then yellow, then all red), and each junction starts its cycle at a different time.
- **Green / Yellow / All red** set how many seconds each step lasts.
- **Lights at junctions** switches all lights off; cars then give way at junctions.

Per junction, choose one of:

- **Automatic cycle**
- **Hold green** for direction A or B
- **All red**
- **Flashing yellow**
- **Lights off**

**Frame junction** shows it, and **All automatic** resets every junction.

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
- **Junctions:** three or more roads meeting make a junction with lights.
- **Remove last** removes the last road you drew.

Settings, drawn lanes and placed cars and people are kept per scene (`workspace/traffic`).

## How it works

- **Lanes:** each street becomes lanes offset to the right of travel. At a junction:
  - straight connections link lane *i* to lane *min(i, n−1)*;
  - left turns use the inner lane;
  - right turns use the outer lane.
- **Cars:** they follow the car ahead with the intelligent driver model.
  - They stop for red, and for yellow when they still can.
  - At a junction without lights, they wait while another direction is crossing.
- **People:** they walk the sidewalks, which are joined at the corners.

## HTML export

The export carries the lanes, the options and the placed cars and people. The viewer runs the same simulation, with **Traffic** and **Lanes** buttons in its toolbar.
