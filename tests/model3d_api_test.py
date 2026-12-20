"""Model source API: settings and keys, the Meshy / Tripo / Rodin / custom 3D connectors (against fake servers that follow
each service's documented flow), the image path, and the built-in builder (needs the tools: npm install in road_texture/tools/model_agent)."""
import base64
import io
import zipfile
import json
import os
import re
import struct
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from phase0_smoke import RestoredBaseline

os.environ["RTA_MODEL3D_POLL"] = "0.05"
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")


def tiny_glb():
    import trimesh
    return trimesh.creation.box([1, 1, 1]).export(file_type="glb")


class Fake(ThreadingHTTPServer):
    """One fake server for every service: records the requests, answers by path."""
    daemon_threads = True

    def __init__(self):
        super().__init__(("127.0.0.1", 0), Handler)
        self.log, self.polls, self.glb = [], {}, tiny_glb()
        self.fail_meshy = False
        threading.Thread(target=self.serve_forever, daemon=True).start()

    @property
    def url(self):
        return f"http://127.0.0.1:{self.server_address[1]}"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, ctype="application/json", headers=None):
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n) if n else b""

    def do_GET(self):
        S, p = self.server, self.path.split("?")[0]
        S.log.append(("GET", p, self.headers.get("Authorization"), None))
        if p.endswith("/files/model.glb"):
            return self.send(200, S.glb, "model/gltf-binary")
        m = re.fullmatch(r"/openapi/v2/tasks/(\w+)", p)
        if m:
            S.polls[m[1]] = S.polls.get(m[1], 0) + 1
            if S.fail_meshy:
                return self.send(200, {"id": m[1], "status": "FAILED", "task_error": {"message": "content moderation"}})
            if S.polls[m[1]] < 2:
                return self.send(200, {"id": m[1], "status": "IN_PROGRESS", "progress": 40, "output": None})
            return self.send(200, {"id": m[1], "status": "SUCCEEDED", "progress": 100, "output": {"model_urls": {"glb": S.url + "/files/model.glb"}}})
        m = re.fullmatch(r"/v2/openapi/task/(\w+)", p)
        if m:
            S.polls[m[1]] = S.polls.get(m[1], 0) + 1
            if S.polls[m[1]] < 2:
                return self.send(200, {"code": 0, "data": {"task_id": m[1], "status": "running", "progress": 30}})
            return self.send(200, {"code": 0, "data": {"task_id": m[1], "status": "success", "progress": 100, "output": {"pbr_model": S.url + "/files/model.glb"}}})
        if p == "/openapi/v1/balance":
            return self.send(200, {"balance": 123})
        if p == "/v2/openapi/user/balance":
            return self.send(200, {"code": 0, "data": {"balance": 77}})
        if p == "/v1/models":
            return self.send(200, {"data": []})
        self.send(404, {"message": "not found"})

    def do_POST(self):
        S, p, raw = self.server, self.path.split("?")[0], self.body()
        auth = self.headers.get("Authorization")
        ctype = self.headers.get("Content-Type", "")
        try:
            doc = json.loads(raw) if "json" in ctype and raw else None
        except ValueError:
            doc = None
        S.log.append(("POST", p, auth, doc if doc is not None else raw[:4000]))
        if p in ("/openapi/v2/text-to-3d", "/openapi/v2/image-to-3d"):
            if auth == "Bearer bad":
                return self.send(402, {"message": "Insufficient credits"})
            return self.send(202, {"id": "mtask1", "result": "mtask1", "status": "PENDING"})
        if p == "/v2/openapi/upload":
            return self.send(200, {"code": 0, "data": {"image_token": "tok123"}})
        if p == "/v2/openapi/task":
            return self.send(200, {"code": 0, "data": {"task_id": "ttask1"}})
        if p == "/api/v2/rodin":
            return self.send(200, {"uuid": "ruuid1", "jobs": {"uuids": ["j1"], "subscription_key": "sub1"}})
        if p == "/api/v2/status":
            S.polls["rodin"] = S.polls.get("rodin", 0) + 1
            return self.send(200, {"jobs": [{"uuid": "j1", "status": "Generating" if S.polls["rodin"] < 2 else "Done"}]})
        if p == "/api/v2/download":
            return self.send(200, {"list": [{"url": S.url + "/files/preview.webp", "name": "preview.webp"}, {"url": S.url + "/files/model.glb", "name": "base_basic_pbr.glb"}]})
        if p == "/v1/images/generations":
            return self.send(200, {"data": [{"b64_json": base64.b64encode(PNG).decode()}]})
        self.send(404, {"message": "not found"})


def local_client(cls):
    """The browser of this computer, as the settings routes expect (they refuse other hosts and other pages)."""
    from fastapi.testclient import TestClient
    cls.client = TestClient(cls.server.app, raise_server_exceptions=False, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 50000))


class Model3D(RestoredBaseline):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        local_client(cls)
        cls.fake = Fake()
        for k in ("RTA_MESHY_API", "RTA_TRIPO_API", "RTA_RODIN_API"):
            os.environ[k] = cls.fake.url

    @classmethod
    def tearDownClass(cls):
        cls.fake.shutdown()
        super().tearDownClass()

    def setUp(self):
        import shutil
        for sub in ("model3d", "genai"):                  # every test starts with nothing set up
            for name in ("settings.json", "keys.json"):
                p = os.path.join(self.temporary.name, "agent", sub, name)
                if os.path.exists(p):
                    os.remove(p)
        self.fake.log.clear()
        self.fake.polls.clear()

    # -- helpers
    def save(self, **body):
        r = self.client.post("/api/agent/model3d/settings", json=body)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def job(self, **body):
        r = self.client.post("/api/agent/model3d/jobs", json=body)
        self.assertEqual(r.status_code, 200, r.text)
        jid = r.json()["id"]
        for _ in range(400):
            j = self.client.get(f"/api/agent/model3d/jobs/{jid}").json()
            if j["state"] != "running":
                return j
            time.sleep(0.05)
        self.fail("the job did not finish")

    def posts(self, path):
        return [x for x in self.fake.log if x[0] == "POST" and x[1] == path]

    # -- settings and keys
    def test_settings_default_and_keys_are_never_returned(self):
        s = self.client.get("/api/agent/model3d/settings").json()
        self.assertEqual(s["source"], "agent")
        self.assertEqual(s["provider"], "none")
        self.assertIn("meshy", s["model_lists"])
        self.assertTrue(any(o["kind"] == "sofa" for o in s["objects"]))
        saved = self.save(source="api3d", provider="meshy", models={"meshy": "meshy-7.5"}, keys={"meshy": "msy_SECRET_KEY_123456"})
        self.assertTrue(saved["keys_set"]["meshy"])
        self.assertTrue(saved["ready"]["api3d"])
        self.assertNotIn("SECRET_KEY", json.dumps(self.client.get("/api/agent/model3d/settings").json()))
        keyfile = os.path.join(self.temporary.name, "agent", "model3d", "keys.json")
        self.assertIn("msy_SECRET_KEY_123456", open(keyfile).read())
        removed = self.save(keys={"meshy": None})
        self.assertFalse(removed["keys_set"]["meshy"])
        self.assertFalse(removed["ready"]["api3d"])

    def test_settings_reject_bad_values_and_foreign_pages(self):
        for bad in ({"source": "magic"}, {"provider": "nope"}, {"custom": {"protocol": "x"}}, {"custom": {"url": "ftp://x"}}):
            self.assertEqual(self.client.post("/api/agent/model3d/settings", json=bad).status_code, 400, bad)
        r = self.client.post("/api/agent/model3d/settings", json={"source": "agent"}, headers={"Origin": "http://evil.example"})
        self.assertEqual(r.status_code, 403)
        r = self.client.post("/api/agent/model3d/jobs", json={"text": "x"}, headers={"Origin": "http://evil.example"})
        self.assertEqual(r.status_code, 403)

    # -- 3D services
    def test_meshy_text_to_3d_follows_the_documented_flow(self):
        self.save(source="api3d", provider="meshy", models={"meshy": "meshy-7.1"}, keys={"meshy": "msy_ok"})
        n = len(self.posts("/openapi/v2/text-to-3d"))
        j = self.job(text="make a 3D model of a modern lounge chair")
        self.assertEqual(j["state"], "done", j)
        sent = self.posts("/openapi/v2/text-to-3d")[n]
        self.assertEqual(sent[2], "Bearer msy_ok")
        self.assertEqual(sent[3]["prompt"], "modern lounge chair")
        self.assertEqual((sent[3]["ai_model"], sent[3]["should_texture"], sent[3]["texture_model"], sent[3]["enable_pbr"]), ("meshy-7.1", True, "meshy-7", True))
        self.assertNotIn("mode", sent[3])           # the preview/refine mode is deprecated: one call only
        glb = self.client.get(j["result"]["glb_url"])
        self.assertEqual(glb.content[:4], b"glTF")
        self.assertEqual(j["result"]["provider_name"], "Meshy")

    def test_generated_model_downloads_as_fbx_obj_and_glb_zips(self):
        self.save(source="api3d", provider="meshy", keys={"meshy": "msy_ok"})
        job = self.job(text="a textured test chair")
        self.assertEqual(job["state"], "done", job)
        mid = job["result"]["id"]
        for fmt, ext in (("fbx", ".fbx"), ("obj", ".obj"), ("glb", ".glb")):
            response = self.client.get(f"/api/agent/model3d/download/{mid}", params={"format": fmt, "name": "Test chair"})
            self.assertEqual(response.status_code, 200, response.text)
            with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
                names = archive.namelist()
                self.assertTrue(any(n.endswith(ext) for n in names), (fmt, names))
                self.assertTrue(any(n.startswith("textures/") for n in names), (fmt, names))

    def test_the_prompt_is_cleaned_however_3d_is_spelled(self):
        from app.agent_model3d import prompt_of
        for said in ("make a 3D model of a modern lounge chair", "make a 3 d model of a modern lounge chair", "generate a 3d model of a modern lounge chair", "create me a modern lounge chair"):
            self.assertEqual(prompt_of(said), "modern lounge chair", said)

    def test_meshy_failure_and_refused_key_come_back_as_readable_errors(self):
        self.save(source="api3d", provider="meshy", keys={"meshy": "bad"})
        j = self.job(text="a chair")
        self.assertEqual(j["state"], "error")
        self.assertIn("402", j["message"])
        self.assertIn("Insufficient credits", j["message"])
        self.save(keys={"meshy": "msy_ok"})
        self.fake.fail_meshy = True
        try:
            j = self.job(text="a chair")
        finally:
            self.fake.fail_meshy = False
        self.assertEqual((j["state"], j["kind"]), ("error", "service"))
        self.assertIn("content moderation", j["message"])

    def test_meshy_model_meshy_7_is_sent_as_7_1_and_smart_topology_gets_a_polycount(self):
        self.save(source="api3d", provider="meshy", models={"meshy": "meshy-t2.5"}, options={"polycount": 8000}, keys={"meshy": "msy_ok"})
        n = len(self.posts("/openapi/v2/text-to-3d"))
        self.assertEqual(self.job(text="a low poly bench")["state"], "done")
        self.assertEqual(self.posts("/openapi/v2/text-to-3d")[n][3]["target_polycount"], 8000)
        self.save(models={"meshy": "meshy-7"}, options={"polycount": 0})
        n = len(self.posts("/openapi/v2/text-to-3d"))
        self.assertEqual(self.job(text="a bench")["state"], "done")
        self.assertEqual(self.posts("/openapi/v2/text-to-3d")[n][3]["ai_model"], "meshy-7.1")

    def test_meshy_picture_to_3d(self):
        self.save(source="api3d", provider="meshy", models={"meshy": "latest"}, keys={"meshy": "msy_ok"})
        n = len(self.posts("/openapi/v2/image-to-3d"))
        j = self.job(text="turn this into 3d", image="data:image/png;base64," + base64.b64encode(PNG).decode())
        self.assertEqual(j["state"], "done", j)
        sent = self.posts("/openapi/v2/image-to-3d")[n][3]
        self.assertTrue(sent["image_url"].startswith("data:image/png;base64,"))
        self.assertEqual(sent["texture_model"], "meshy-7")

    def test_tripo_text_and_picture(self):
        self.save(source="api3d", provider="tripo", models={"tripo": "v2.5"}, keys={"tripo": "tsk_ok"})
        n = len(self.posts("/v2/openapi/task"))
        j = self.job(text="create a wooden stool")
        self.assertEqual(j["state"], "done", j)
        sent = self.posts("/v2/openapi/task")[n]
        self.assertEqual((sent[2], sent[3]["type"], sent[3]["prompt"], sent[3]["model_version"]), ("Bearer tsk_ok", "text_to_model", "wooden stool", "v2.5"))
        self.assertEqual(self.client.get(j["result"]["glb_url"]).content[:4], b"glTF")
        n = len(self.posts("/v2/openapi/task"))
        j = self.job(text="make it 3d", image="data:image/png;base64," + base64.b64encode(PNG).decode())
        self.assertEqual(j["state"], "done", j)
        body = self.posts("/v2/openapi/task")[n][3]
        self.assertEqual((body["type"], body["file"]["file_token"]), ("image_to_model", "tok123"))

    def test_rodin_text_to_3d_picks_the_glb_from_the_download_list(self):
        self.save(source="api3d", provider="rodin", models={"rodin": "Gen-2.5-High"}, keys={"rodin": "rk_ok"})
        n = len(self.posts("/api/v2/rodin"))
        j = self.job(text="generate a sci-fi crate")
        self.assertEqual(j["state"], "done", j)
        sent = self.posts("/api/v2/rodin")[n]
        self.assertEqual(sent[2], "Bearer rk_ok")
        for part in (b'name="prompt"', b"sci-fi crate", b'name="tier"', b"Gen-2.5-High", b'name="geometry_file_format"', b"glb"):
            self.assertIn(part, sent[3])
        self.assertEqual(self.client.get(j["result"]["glb_url"]).content[:4], b"glTF")

    def test_custom_endpoint_speaks_a_chosen_protocol_at_its_own_address(self):
        self.save(source="api3d", provider="custom", custom={"protocol": "tripo", "url": self.fake.url + "/"}, models={"custom": "my-model"}, keys={"custom": "own_key"})
        n = len(self.posts("/v2/openapi/task"))
        j = self.job(text="a custom thing")
        self.assertEqual(j["state"], "done", j)
        sent = self.posts("/v2/openapi/task")[n]
        self.assertEqual((sent[2], sent[3]["model_version"]), ("Bearer own_key", "my-model"))
        self.assertEqual(j["result"]["provider_name"], "Custom 3D endpoint")

    def test_connection_tests(self):
        self.save(provider="meshy", keys={"meshy": "msy_ok", "tripo": "tsk_ok"})
        self.assertIn("123", self.client.post("/api/agent/model3d/test", json={"source": "api3d", "provider": "meshy"}).json()["text"])
        self.assertIn("77", self.client.post("/api/agent/model3d/test", json={"source": "api3d", "provider": "tripo"}).json()["text"])
        r = self.client.post("/api/agent/model3d/test", json={"source": "api3d", "provider": "rodin"}).json()
        self.assertFalse(r["ok"])           # no Rodin key saved here

    def test_not_set_up_says_how(self):
        self.save(source="api3d", provider="none")
        j = self.job(text="a chair")
        self.assertEqual((j["state"], j["kind"]), ("error", "setup"))
        self.assertIn("3D API", j["message"])
        self.save(source="image")
        self.client.post("/api/agent/genai/settings", json={"provider": "none"})
        j = self.job(text="a chair")
        self.assertEqual(j["state"], "error")
        self.assertIn("Image API", j["message"])

    # -- the image path (a custom OpenAI-compatible address)
    def test_image_source_makes_a_picture_and_then_a_model_when_3d_is_set_up(self):
        saved = self.client.post("/api/agent/genai/settings", json={"provider": "custom", "urls": {"custom": self.fake.url}, "models": {"custom": "my-image-model"}, "keys": {"custom": "img_key"}})
        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertTrue(saved.json()["ready"])
        self.assertNotIn("img_key", saved.text)
        self.save(source="image", provider="none")
        j = self.job(text="a modern armchair")
        self.assertEqual(j["state"], "done", j)
        self.assertNotIn("glb_url", j["result"])
        pic = self.client.get(j["result"]["picture_url"])
        self.assertEqual(pic.content[:4], b"\x89PNG")
        gen = [x for x in self.fake.log if x[1] == "/v1/images/generations"][-1]
        self.assertEqual((gen[2], gen[3]["model"]), ("Bearer img_key", "my-image-model"))
        self.save(provider="meshy", keys={"meshy": "msy_ok"})
        n = len(self.posts("/openapi/v2/image-to-3d"))
        j = self.job(text="a modern armchair")
        self.assertEqual(j["state"], "done", j)
        self.assertEqual(self.client.get(j["result"]["glb_url"]).content[:4], b"glTF")
        self.assertEqual(len(self.posts("/openapi/v2/image-to-3d")), n + 1)

    def test_models_are_placed_side_by_side_and_it_is_remembered(self):
        a = self.client.post("/api/agent/model3d/placement", json={"scene": "abc", "footprint": 2.0}).json()["x"]
        b = self.client.post("/api/agent/model3d/placement", json={"scene": "abc", "footprint": 3.0}).json()["x"]
        c = self.client.post("/api/agent/model3d/placement", json={"scene": "other", "footprint": 3.0}).json()["x"]
        self.assertEqual(a, 0)
        self.assertGreaterEqual(b - a, 2.0 / 2 + 3.0 / 2)            # no overlap: edge to edge plus a gap
        self.assertEqual(c, 0)                                      # another scene starts again
        self.assertEqual(self.client.post("/api/agent/model3d/placement", json={"scene": "../x", "footprint": 1}).status_code, 400)
        self.assertGreater(self.client.post("/api/agent/model3d/placement", json={"scene": "abc", "footprint": 1}).json()["x"], b)

    def test_the_size_of_a_made_model_is_reported(self):
        self.save(source="api3d", provider="meshy", keys={"meshy": "msy_ok"})
        j = self.job(text="a box")
        self.assertEqual(j["result"]["size"], [1.0, 1.0, 1.0])

    def test_files_cannot_be_read_outside_the_output_folder(self):
        for path in ("/api/agent/model3d/file/../settings.json/model.glb", "/api/agent/model3d/file/zzzzzzzzzzzz/model.glb", "/api/agent/model3d/file/abcdefabcdef/secret.txt"):
            self.assertEqual(self.client.get(path).status_code, 404, path)


class ToolsInstall(RestoredBaseline):
    """The Install Sculta button: npm install in the background, status while it runs, ready when it is done (no restart)."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        local_client(cls)

    def setUp(self):
        if os.name == "nt":
            self.skipTest("uses a fake npm shell script")
        import tempfile, stat
        from app import agent_model3d
        self.agent_model3d = agent_model3d
        self.tmp = tempfile.TemporaryDirectory()
        self.tools = os.path.join(self.tmp.name, "tools")
        os.makedirs(self.tools)
        open(os.path.join(self.tools, "package.json"), "w").write("{}")
        self.bin = os.path.join(self.tmp.name, "bin")
        os.makedirs(self.bin)
        self.log = os.path.join(self.tmp.name, "npm.log")
        self.old = {k: os.environ.get(k) for k in ("PATH", "RTA_MODEL_TOOLS", "RTA_SCULTA")}
        os.environ["RTA_MODEL_TOOLS"] = self.tools
        os.environ.pop("RTA_SCULTA", None)
        os.environ["PATH"] = self.bin + os.pathsep + os.environ["PATH"]
        agent_model3d.INSTALL.update(state="idle", text="", started=0.0, finished=0.0)

    def tearDown(self):
        for k, v in self.old.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        self.tmp.cleanup()

    def fake_npm(self, ok=True, delay=0.6):
        import stat
        body = f"""#!/bin/sh
echo "$PWD $@" >> "{self.log}"
sleep {delay}
""" + ("""mkdir -p node_modules/.bin node_modules/@napi-rs/canvas
printf '#!/bin/sh\necho "sculta 9.9.9"\n' > node_modules/.bin/sculta
chmod +x node_modules/.bin/sculta
echo "added 4 packages"
""" if ok else 'echo "npm ERR! network" >&2\nexit 1\n')
        path = os.path.join(self.bin, "npm")
        open(path, "w").write(body.replace("\\n", "\n"))
        os.chmod(path, os.stat(path).st_mode | stat.S_IEXEC)

    def wait(self):
        for _ in range(100):
            t = self.client.get("/api/agent/model3d/tools").json()
            if t["install"]["state"] != "running":
                return t
            time.sleep(0.1)
        self.fail("the install did not finish")

    def test_before_the_install_the_tools_are_reported_missing(self):
        t = self.client.get("/api/agent/model3d/tools").json()
        self.assertFalse(t["ready"])
        self.assertFalse(t["sculta"])
        self.assertIn("the Sculta modeling engine", t["missing"])
        self.assertEqual(t["install"]["state"], "idle")
        self.assertEqual(t["folder"], self.tools)

    def test_the_button_installs_sculta_in_the_background_and_it_is_usable_without_a_restart(self):
        self.fake_npm()
        r = self.client.post("/api/agent/model3d/install")
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["install"]["state"], "running")
        again = self.client.post("/api/agent/model3d/install").json()           # a second press while it runs
        self.assertEqual(again["install"]["state"], "running")
        t = self.wait()
        self.assertEqual(t["install"]["state"], "done", t["install"])
        self.assertTrue(t["ready"])
        self.assertEqual((t["sculta"], t["canvas"]), (True, True))
        self.assertEqual(t["sculta_version"], "sculta 9.9.9")
        self.assertEqual(open(self.log).read().count("install --no-audit --no-fund"), 1)     # npm ran once, in the tools folder
        self.assertIn(os.path.realpath(self.tools), os.path.realpath(open(self.log).read().split(" install")[0].strip()))
        self.assertTrue(self.client.get("/api/agent/model3d/settings").json()["ready"]["agent"])

    def test_a_failed_install_says_why_and_can_be_pressed_again(self):
        self.fake_npm(ok=False, delay=0.1)
        self.client.post("/api/agent/model3d/install")
        t = self.wait()
        self.assertEqual(t["install"]["state"], "error")
        self.assertIn("npm ERR! network", t["install"]["text"])
        self.assertFalse(t["ready"])
        self.fake_npm(ok=True, delay=0.1)
        self.client.post("/api/agent/model3d/install")
        self.assertEqual(self.wait()["install"]["state"], "done")

    def test_without_node_the_button_says_so(self):
        os.environ["PATH"] = os.path.join(self.tmp.name, "nothing")
        self.client.post("/api/agent/model3d/install")
        t = self.wait()
        self.assertEqual(t["install"]["state"], "error")
        self.assertIn("nodejs.org", t["install"]["text"])

    def test_only_the_programs_own_page_may_press_it(self):
        self.fake_npm()
        r = self.client.post("/api/agent/model3d/install", headers={"Origin": "http://evil.example"})
        self.assertEqual(r.status_code, 403)
        self.assertEqual(self.client.get("/api/agent/model3d/tools").json()["install"]["state"], "idle")


class WaitingForKeys(Model3D):
    """A source that needs a key says what it is waiting for, and is wired the moment the key is entered."""

    def test_waiting_states_then_ready_when_the_key_arrives(self):
        s = self.client.get("/api/agent/model3d/settings").json()
        self.assertEqual(s["waiting"]["api3d"], "Choose a 3D service")
        self.assertEqual(s["waiting"]["image"], "Choose an image service")
        s = self.save(source="api3d", provider="tripo")
        self.assertEqual(s["waiting"]["api3d"], "Waiting for your Tripo key")
        self.assertFalse(s["ready"]["api3d"])
        j = self.job(text="a chair")                                  # asked before the key: a clear message, nothing sent out
        self.assertEqual((j["state"], j["kind"]), ("error", "setup"))
        self.assertEqual(len(self.posts("/v2/openapi/task")), 0)
        s = self.save(keys={"tripo": "tsk_now"})                      # the key is entered: wired at once, no restart
        self.assertIsNone(s["waiting"]["api3d"])
        self.assertTrue(s["ready"]["api3d"])
        self.assertEqual(self.job(text="a chair")["state"], "done")
        s = self.save(provider="custom", custom={"protocol": "meshy", "url": ""})
        self.assertEqual(s["waiting"]["api3d"], "Waiting for the address")
        r = self.client.post("/api/agent/genai/settings", json={"provider": "openai"}).json()
        self.assertEqual(self.client.get("/api/agent/model3d/settings").json()["waiting"]["image"], "Waiting for your OpenAI key")


class BuiltInBuilder(RestoredBaseline):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        local_client(cls)

    def setUp(self):
        from app.model_agent import runtime
        if not runtime.status()["ready"]:
            self.skipTest("model tools not installed (cd road_texture/tools/model_agent && npm install)")

    def job(self, **body):
        jid = self.client.post("/api/agent/model3d/jobs", json=body).json()["id"]
        for _ in range(900):
            j = self.client.get(f"/api/agent/model3d/jobs/{jid}").json()
            if j["state"] != "running":
                return j
            time.sleep(0.1)
        self.fail("the job did not finish")

    def gltf(self, raw):
        n = struct.unpack_from("<I", raw, 12)[0]
        return json.loads(raw[20:20 + n])

    def test_sentence_to_textured_model_and_into_a_scene(self):
        j = self.job(source="agent", text="a modern 3-seater sofa 2.4 m wide in grey, high detail")
        self.assertEqual(j["state"], "done", j)
        r = j["result"]
        self.assertTrue(r["watertight"])
        self.assertEqual(r["lint"], [])
        self.assertEqual((r["parts"], r["textured_parts"]), (11, 11))
        raw = self.client.get(r["glb_url"]).content
        g = self.gltf(raw)
        self.assertGreaterEqual(len(g["images"]), 6)
        self.assertTrue(all("TEXCOORD_0" in p["attributes"] for m in g["meshes"] for p in m["primitives"]))
        self.assertTrue(all("normalTexture" in m for m in g["materials"]))
        # the same file goes through the program's own scene import
        sid = self.client.post("/api/imported-scenes", json={"name": "Agent models"}).json()["id"]
        st = self.client.post(f"/api/imported-scenes/{sid}/imports", data={"role": "asset", "front": "+y"}, files={"file": ("sofa.glb", raw, "model/gltf-binary")})
        self.assertEqual(st.status_code, 200, st.text)
        stage = st.json()
        ap = self.client.post(f"/api/imported-scenes/{sid}/imports/{stage['id']}/apply", json={"revision": stage["revision"], "groups": stage["groups"]})
        self.assertEqual(ap.status_code, 200, ap.text)
        self.assertEqual(ap.json()["objects"], 11)

    def test_an_object_without_a_recipe_says_what_it_can_build(self):
        j = self.job(source="agent", text="a realistic dragon with wings")
        self.assertEqual((j["state"], j["kind"]), ("error", "no_recipe"))
        self.assertIn("sofa", j["message"])

    def test_sizes_colours_and_counts_from_the_sentence_change_the_model(self):
        a = self.job(source="agent", text="a modern 2-seater sofa 1.6 m wide in blue")["result"]
        b = self.job(source="agent", text="a modern 4-seater sofa 3 m wide in green")["result"]
        self.assertEqual((a["parts"], b["parts"]), (9, 13))      # frame + legs + (seat + back) per seat
        self.assertEqual(a["spec"]["colors"], ["blue"])
        self.assertEqual(b["spec"]["dims"]["w"], 3.0)


if __name__ == "__main__":
    unittest.main()
