# Model source: where Agent 3D models come from

The button left of the Agent's message box chooses who makes a 3D model from a sentence
("make a modern 3-seater sofa 2.4 m wide in grey").

| Source | What it is | Needs |
|---|---|---|
| **Agent (built-in)** | `road_texture/app/model_agent`: sentence → spec → Sculta script → check → UVs → the program's own textures (`ui/agent/paint/pattern.js`). Builds sofa, nesting tables, pendant lamp, villa. No LLM. | Node.js and `npm install` in `road_texture/tools/model_agent` (or the **Install tools** button) |
| **3D API** | Meshy, Tripo, Rodin (Hyper3D) or a custom address speaking one of those protocols. Text → 3D and picture → 3D. | Your own key, typed in the window |
| **Image API** | The AI picture settings (OpenAI, Stability, Automatic1111, ComfyUI, or a custom OpenAI-compatible address). The picture is turned into 3D when a 3D API is also set. | Your own key / address |

Keys are saved in `<workspace>/agent/model3d/keys.json` (3D) and `agent/genai/keys.json` (images); the page never reads them back.
Generated models first appear as an interactive, orbitable preview inside the chat. They do not create a project or modify a scene automatically. **Approve & add to scene** imports the reviewed model parts into the currently open scene; if no scene is open, the user chooses an existing scene or creates one. **Save to PC** offers FBX, OBJ or GLB and downloads a ZIP containing the model plus a `textures/` folder.

Backend: `app/agent_model3d.py` (routes under `/api/agent/model3d/…`). UI: `ui/agent/model3d.js`, `ui/agent/skills/model3d.js`.
Tests: `tests/model3d_api_test.py` (fake Meshy / Tripo / Rodin / OpenAI-style servers; the built-in builder tests skip when the tools are missing).

Licence note: the Sculta engine is GPL-3.0-or-later. It is run as a separate program (`tools/model_agent/node_modules/.bin/sculta`), not linked in.
