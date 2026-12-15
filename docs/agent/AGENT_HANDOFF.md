# Agent work: handoff (read this first to continue)

This file is for continuing the Agent work in a new session: after a usage limit, a container reset or a
new conversation. It is updated at the end of each step. The report and the plan are in
[AGENT_PHASES.md](AGENT_PHASES.md).

**Last updated:** 2026-12-15, after phase 1 was merged.

## Where things stand

- **Phase 1 is done and merged**: [yasserah3/road-agent#390](https://github.com/yasserah3/road-agent/pull/390),
  merge commit `b034e8e`.
- **Branch**: `claude/zen-goldberg-t04ax6` was reset to `main` after the merge. It has no work of its own.
- **Phase 2 has not started.** It waits for the user's OK and for a Google OAuth client ID (Desktop app type).
- **Phase 3** comes after phase 2 is merged.

## The user's rules (keep them)

- **Goal**: a fast 3D view. Nothing may lower the graphics while the view moves.
- **Do not change behaviour**: "be really sure that you will not change any feature or any process or
  break anything in the system".
- **Prove fixes**: "you should be sure before you said you fixed it". Test in the browser before
  saying a fix works.
- **No test files in the repository.** Test scripts live in the session's scratchpad.
- **Make it general**: "be sure that this fix will work with all projects not just this one".
- **Review requests change nothing.** When the user only asks for a review, make no changes.
- **Never delete the user's workspace folder** (no `git clean`). Stop only programs you started.
- **Plain English**: write simply for the user. Use full markdown links for pull requests.
- **The user's email address is private.**
- **For the Agent, size is no limit**: "i do not care if you wrote hundred of thousands or code lines,
  i want the maximum result we can reach and have".
- **Workflow per change**: implement → test headless → commit and push to `claude/zen-goldberg-t04ax6`
  → report to the user → merge **only** when the user says "merge".
- **Commit messages** end with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_011qHgxw3ZZUutoysbqbDhg7
  ```
  No model names or IDs anywhere else in the repository.

## How to merge (when the user says "merge")

GraphQL is refused, so `gh pr` commands fail. Use `gh api` REST:

1. **Write `pr.json`** with python `json.dump`:
   - `title`
   - `head`: `claude/zen-goldberg-t04ax6`
   - `base`: `main`
   - `body`: ends with "🤖 Generated with [Claude Code](https://claude.com/claude-code)", a blank line,
     then the session link above.
2. **Open the pull request:**
   ```bash
   n=$(gh api repos/yasserah3/road-agent/pulls --input pr.json --jq .number)
   ```
3. **Wait about 4 seconds:**
   ```bash
   python3 -c "import time;time.sleep(4)"
   ```
4. **Merge it:**
   ```bash
   gh api -X PUT repos/yasserah3/road-agent/pulls/$n/merge -f merge_method=merge
   ```
   If the answer is "Base branch was modified", check `git merge-base --is-ancestor origin/main HEAD`
   and try again.
5. **Reset the branch to the new main:**
   ```bash
   git fetch -q origin main && git checkout -q -B claude/zen-goldberg-t04ax6 origin/main && git push -qf origin HEAD:claude/zen-goldberg-t04ax6 && git branch -u origin/claude/zen-goldberg-t04ax6
   ```

## Running and testing

**Install** (from `road_texture`). This is needed again after a container reset:
```bash
pip install -r requirements.txt
```

**Start the test server.** It uses its own workspace, so the real one is never touched:
```bash
cd road_texture && (RTA_WORKSPACE=$S/ws nohup python3 -m uvicorn server:app --host 127.0.0.1 --port 8797 > $S/srv.log 2>&1 &)
```

**Stop the test server:**
```bash
pkill -INT -f "uvicorn server:app --host 127.0.0.1 --port 8797"
```

- `$S` is the session's scratchpad.
- Restart the server after Python changes. JS changes only need a page reload.

**Headless Chromium**:
- Launch with `--use-gl=swiftshader --enable-unsafe-swiftshader`.
- Click with `el.click()` inside `page.evaluate`.
- Screenshots meant for the user use `deviceScaleFactor: 2`.
- Warnings that are not from the Agent: "Mismatch between texture format and sampler type",
  "GPU stall due to ReadPixels", `toNonIndexed()`.

**Syntax checks before each commit:**
```bash
for f in road_texture/ui/agent/*.js road_texture/ui/agent/skills/*.js; do node --check $f; done
```
```bash
python3 -m py_compile road_texture/app/agent.py road_texture/server.py
```
```bash
git diff --check
```

### Rebuilding the test scene (the scratchpad may be gone)

1. **Make the model.** The scene is five boxes in one GLB: House (8×6×10 m), Garage (5×3×6 at 10,0,2),
   Tower (4×18×4 at −12,0,−4), Bench (2×0.5×0.6 at 4,0,9) and Ground slab (40×0.2×40). Write them with
   a small python script (numpy + struct, a glTF 2.0 binary).
2. **Import it.**
   1. `POST /api/imported-scenes {name}` makes the scene.
   2. `POST /api/imported-scenes/{id}/imports` sends the GLB as multipart, with the fields
      `role=building`, `scale=1`, `front=+y` and `file`.
   3. `POST /api/imported-scenes/{id}/imports/{import id}/apply` with
      `{revision, groups}`, both taken from the import's answer.

### The chat driver (save as `$S/drive.js`)

Run it as `node drive.js <scene id> <out prefix> '["message", ...]'`. It prints each answer, the errors,
and every HTTP answer ≥ 400.

```js
const { chromium } = require('playwright');
const [sid, out, msgsJson] = process.argv.slice(2);
const msgs = JSON.parse(msgsJson || '[]');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 400)); });
  page.on('response', r => { if (r.status() >= 400) errs.push('HTTP ' + r.status() + ' ' + r.request().method() + ' ' + r.url()); });
  await page.goto('http://127.0.0.1:8797/', { waitUntil: 'load' });
  await page.evaluate(() => document.querySelector('.tab[data-tab="view3d"]')?.click());
  await page.waitForFunction(() => window.rta3DView && window.rtaSceneAPI, null, { timeout: 60000 });
  await page.evaluate(id => window.rtaSceneAPI.open(id), sid);
  await page.waitForTimeout(3000);
  await page.evaluate(() => document.querySelector('.tab[data-tab="agent"]').click());
  await page.waitForFunction(() => window.rtaAgent && window.rtaAgent.ui, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  for (const m of msgs) {
    const t0 = Date.now();
    const res = await page.evaluate(async m => {
      await window.rtaAgent.ask(m);
      const last = [...document.querySelectorAll('.ag-msg')].pop();
      return last ? last.innerText.slice(0, 900) : '(no msg)';
    }, m);
    console.log('\n>>> ' + m + '  (' + (Date.now() - t0) + ' ms)\n' + res);
  }
  await page.screenshot({ path: out + '.png' });
  console.log('\nERRORS:\n' + errs.join('\n'));
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
```

**Useful selectors:**
- Views: `[data-view="chats|skills|brain"]`
- Chat sub-tabs: `[data-sub="chat|template"]`
- New chat: `[data-new-chat]`
- Node editor: `[data-ne="starter|run|stop"]`
- Pass viewer: `.ag-viewer [data-pass="beauty|normal|depth|ao|..."]`
- Brain try box: `.ag-br-try input` and `button`, output in `.ag-br-out`
- Phone tree toggle: `.ag-tree-tog`

**The regression set that passed at the end of phase 1:**
- hello
- what can you do?
- make it golden hour
- select the house and the garage then make them blue
- undo
- how many objects are there?
- what is selected?
- set shadow quality to ultra
- let width = 3
- what is width * 2?
- where is the fog setting?
- view from the top
- make the house glossy
- how do I export to html?
- why is it slow?
- list projects
- make the two biggest buildings 20% smaller
- undo
- clear the selection (it must **not** delete anything)
- what does skip objects hidden behind walls do?
- set exposure to 1.2 (the panel then shows +1.2 EV)
- clear the console (runs `clear`)

## Map of the Agent code

See the Agent entry in `CLAUDE.md` for the full description. In short:

| File | What it does |
|---|---|
| `road_texture/app/agent.py` | Tabs, chats (tree, lineage), renders, code index. Everything is stored under `<workspace>/agent/` |
| `ui/agent/agent.js` | Entry, `window.rtaAgent` `{ask, open, knowledge, skills, brain, ui}` |
| `ui/agent/lexicon.js`, `vocab.js`, `english.js`, `language.js`, `parser.js` | Understanding |
| `ui/agent/knowledge.js` | Reads the program. `setValueChecked` learns a slider's shown unit (`localStorage` `rta.agent.scales.v1`) |
| `ui/agent/brain.js` | Memory, `resolveTargets`, `runSteps` (waits for `rtaSceneAPI.whenSaved()` before each step) |
| `ui/agent/skills/*.js` | The 64 skills, each `{id, name, cat, acts, summary, params, match, run}` |
| `ui/agent/passes.js`, `image-ops.js` | Render passes and looks |
| `ui/agent/nodes.js` | The Template node editor |
| `ui/agent/ui.js`, `blob.js`, `agent.css` | The tab, the viewer and the paint blob |

**Where phase 2 plugs in:**
- `lexicon.js`, `english.js` and `vocab.js` already say that words learned from the daily training are
  added to the same vocabulary.
- New server code would go in `road_texture/app/agent_training.py` (Drive sign-in, sync, schedule,
  analysis), registered from `agent.py` or `server.py`.
- The image analysis reuses `road_texture/app/analysis.py`: neighbour pixels, far pixel pairs and
  random rectangles.

## The dataset (Google Drive, "Texture Agent")

**Layout**
- Root `1O2wMCoBZMem536B2MWBq3AsGnRZ_x1nH`, with `DAILY_PROGRESS_REPORT.md` in it.
- Folders: Domain / Category / `<Slug>_Day<DD>_Set<NN>/`. Each set has `00_Prompt.txt` and
  `NN_<Channel>.png` + `.txt` pairs.
- `00_Prompt.txt` lines: Set, Category, Poly Tier, Scene/Model/Description, Geometry Tier / Mesh
  Topology / Surface Detail, Includes.

**Domains**

| Domain | Folder id | Sets | Files |
|---|---|---|---|
| Architecture | `1gJg50QmVxf0n3CiII2AlUhaVH_Dz642S` | Interior, Exterior, Enviroment: 4 sets a day each, 13 files a set | 01_Beauty, 02_Albedo, 03_Normal (camera space: R=+X, G=+Y, B=+Z toward the camera), 04_Depth (near = 255), 05_AmbientOcclusion (255 = open), 06_Lighting_Reflections |
| Materials | `10xc20CDrKjSiNFGfoj4ZflpJmmK3gvPh` | 22 categories × 2 sets a day, 19 files a set, 1024² seamless | 01_BaseColor, 02_Normal_DirectX (G = −Y; OpenGL G = 255 − G), 03_Roughness, 04_Height, 05_AmbientOcclusion, 06_Specular, 07_Emission, 08_Metallic, 09_Material_Preview |
| Light | `1JrKf68zK7y5oHTsNRvHHVwEiv_zeNlkB` | Light_Study: 6 sets a day, 1024×768, 11 files | 01_Morning_LowAngle_Directional (5200K), 02_Noon_HighZenith_Daylight, 03_GoldenHour_Grazing_Sunlight (3400K), 04_Night_Warm_Emissive_2700K, 05_Night_MultiColor_Emissive_Interaction |
| 3D Models | `1fqTcdyG971H8RE28RJETldaoOgWkLuj3` | 19 categories × 2 sets a day, 5 files | 01_Object_Sheet.png, 02_Clay_Wireframe_Sheet.png (1600×1200, 6 panels) |

**Panel crops of the 3D Models sheets** (x1, y1, x2, y2):

| View | Box |
|---|---|
| FRONT | 28,100,528,578 |
| BACK | 550,100,1050,578 |
| 3/4 PERSPECTIVE | 1072,100,1572,578 |
| LEFT | 28,634,528,1112 |
| RIGHT | 550,634,1050,1112 |
| TOP | 1072,634,1572,1112 |

**Category folder ids**

| # | Category | Folder id |
|---|---|---|
| 1 | Interior | `1O9wteFBbweBTjoXiX1AFdBLTGcLiWq1M` |
| 2 | Exterior | `1S2LzvnTkBj9cAd3i32S5w4yhVI4VGoFj` |
| 3 | Enviroment | `1d8JdUidGZcamYzSdmvSPmm4KBmcYaxe2` |
| 4 | Concrete | `1AORF0zfhcrqx7BKWQywvIJhcjKfBghZQ` |
| 5 | Street | `1HtQ_-NV2f4P4itNrSUGECQ9mOwwaT2Rz` |
| 6 | Steel | `1YqY9Gr0yIs_3L84xtE-ctg2CE3botua4` |
| 7 | Wood | `1SltKKsEE_oeMgbM70f8f-CmHPYofkPRi` |
| 8 | Masonry_Brick_Stone_Blocks | `1CBHUJ-sISZVJ-7pV6NZJ4nwnItvLaooh` |
| 9 | Glass | `1LvhibAF3jvXV3W4GysbGn6t4g4RKuDzx` |
| 10 | Aluminum_Metals | `1kncgM8UdphXeAQlv1K0Z3J5DV2KbV-gC` |
| 11 | Stone_Facade_Panels | `1K0e4HQOZ5xGdBH9iIs1k19FZMQYAkkJL` |
| 12 | Plasters_Boards_Insulation | `19Y20S2JLAJGMxlIzLzkK7WSyZ0JMAOgC` |
| 13 | Porcelain_Ceramic_Tile | `1nPD3kG-UNmjn8o9k5Lft0ggIrWC4Vp2a` |
| 14 | Terrazzo | `1-_CPd7LYF6pM86IkftEcikcnw0IUzaby` |
| 15 | Architectural_Textiles_Leather | `1jU_f5TwjA2QKdKBnRsJfsCrvyhx66FMJ` |
| 16 | Asphalt_Shingles_Clay_Concrete_Roof_Tiles | `1sgSIJVtgrsw6He4MWPse13OsByXmeZTC` |
| 17 | Single_Ply_Membranes_EPDM_TPO_PVC | `1sKkwonkPidheWJvXBA3uo7JNDhk_pXzB` |
| 18 | Bitumen_Liquid_Applied_Waterproofing | `1AhlA6OXGnYI-Z7pMrIsEbP2wz9fCJ1SY` |
| 19 | Mineral_Wool_Fiberglass | `1fSoSgKjNKY8VIjs6OXms-0GFd8C__4yn` |
| 20 | Acoustic_Wood_Slats_Micro_Perforated_Panels | `1qMAz98DMyAWNBY7qIzWwNGrYmY3v7u3i` |
| 21 | Fiber_Reinforced_Polymers_FRP_GFRP | `19AiTw5GSuVwEED-PvY74j52xveTLr8OM` |
| 22 | Corten_Weathering_Steel | `1qW0EoL9UNTo8Z92tZzZXKjDU1aEFHGfZ` |
| 23 | Translucent_Concrete_LiTraCon | `1cROATuXTeu1PPFfVJeOHpVKCbkAe00Ga` |
| 24 | Aerogel_Insulation | `13_XLTdylInrHjM2Fblen7_TFkf2nAHii` |
| 25 | Phase_Change_Materials_PCMs | `1fJdImFDUT8tcqmzN6P9p3bAFvypBX37H` |
| 26 | Light_Study | `1JrKf68zK7y5oHTsNRvHHVwEiv_zeNlkB` |
| 27 | Windows_Skylights | `1ky3S3O1ZDuyxULHSWJySrn5qfU_y6S4H` |
| 28 | Doors_Gates | `1NGYCHSCduBOIolhUIgnnugtG3YH0XI-Z` |
| 29 | Stairs_Railings_Elevators | `188B1K0VVMcmYglrtqF4KObgYwal02j5k` |
| 30 | Columns_Beams_Trusses | `1gT1g_W2u6AzSm2d8wpP89WuG_95A8dSy` |
| 31 | Roofs_Gutters_Chimneys | `1l5Bi9K0FeW6UYZJhHyVkz6vSZh6HPpM-` |
| 32 | Seating | `1KdgM6lgHxc2V1zciFzOg0zzHe_-c5Aww` |
| 33 | Tables | `1XTxtOBpjt3A7Fo4F3i_kYWkirchBay-z` |
| 34 | Beds_Storage | `18QTb8zeQ6yPX6vaNAXEBPL6NeMroinW4` |
| 35 | Kitchen | `1me3V6skZdYRMlphLHuptjFUl-uzE3y73` |
| 36 | Bathroom | `19bbotFCrCX56H1gKa5ok8ppNzBxSiSfV` |
| 37 | Indoor_Lights | `1qoZq2TXixHZanlp1JTlRsVaCL_-by3HS` |
| 38 | Outdoor_Lights | `1kpnNzNN8O60QwvotiBnzAaJVq-jQ9X9b` |
| 39 | Soft_Furnishings | `1BdUKb-9ejH7QS_Au9pIMaGmpaaUOvP4K` |
| 40 | Wall_Shelf_Decor | `1flAfDT4Mfx_lIOB9eKLeJZHJpmOtixAF` |
| 41 | Electronics_Appliances | `1LUcWLzWYBAZ_WNKqII4MOVxdV7QH4mKj` |
| 42 | Plants_Trees | `1winZUPRB6r0wXPFU1YmPHNqwsndCksUX` |
| 43 | Landscape_Hardscape | `1B4PBSUc8DfRRADvC1jfZnHyrnskUKqV2` |
| 44 | Street_City_Props | `14xIaYYB0LM30FS3VhcarT-ISgP3dW_V8` |
| 45 | People_Animals | `1vmhqZGokW4A8xNrb7n3yAyDoloEZh1VW` |

## Next steps

1. **Wait for the user** to OK phase 2 and send a Google OAuth client ID (Desktop app type, Google
   Drive API turned on, scope `drive.readonly`).
2. **Build phase 2** as planned in [AGENT_PHASES.md](AGENT_PHASES.md):
   - sign-in
   - daily sync
   - schedule
   - text and image training
   - per-day log
   - the Training view
3. **Test without the real Google account**: point the sync at a stand-in for Drive (a local folder
   served in the same shape). Only the user can test the real sign-in, on their computer.
4. **Commit, push and report.** Merge only on "merge". Then update this file.
