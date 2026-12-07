"""Datasmith bridge for UE 5.7/5.8. Unreal translates the source, then exports FBX for the existing GLB pipeline."""
import os, re, subprocess, tempfile, zipfile, xml.etree.ElementTree as ET
from pathlib import Path, PurePosixPath

ENGINE_ENV={"5.7":"RTA_UNREAL_57_PATH","5.8":"RTA_UNREAL_58_PATH"}
DEFAULT_ROOT=Path(os.environ.get("ProgramFiles",r"C:\Program Files"))/"Epic Games"

def inspect_file(source):
    path=Path(source)
    if path.suffix.lower()!=".udatasmith": raise ValueError("Expected a .udatasmith scene file.")
    if not path.is_file() or path.stat().st_size==0: raise ValueError("Datasmith file is missing or empty.")
    try: root=ET.parse(path).getroot()
    except (ET.ParseError,OSError,UnicodeDecodeError) as error:
        raise ValueError("The .udatasmith file is not readable XML. Confirm export completed and keep its referenced asset folder beside it.") from error
    metadata=[]
    for node in root.iter():
        for key,value in node.attrib.items():
            if re.search(r"version|exporter|engine|datasmith",key,re.I): metadata.append(f"{key}={value}")
    raw=" ".join(metadata)
    versions=sorted(set(re.findall(r"(?:UE|Unreal Engine|Engine)?[ _-]*(5\.[78](?:\.[0-9]+)?)",raw,re.I)))
    return {"root_tag":root.tag,"version_strings":versions,"metadata":"; ".join(metadata)[:1000]}



def expected_assets_folder_name(scene_path):
    """Datasmith companion folder is named after the scene file, not an arbitrary asset directory."""
    return Path(scene_path).stem + "_Assets"


def find_assets_folder(scene_path, search_root=None):
    """Find the exact scene-named companion folder and place it beside the .udatasmith file."""
    scene_path=Path(scene_path)
    expected=expected_assets_folder_name(scene_path)
    root=Path(search_root) if search_root is not None else scene_path.parent
    if not root.is_dir():
        raise ValueError(f"Cannot search for Datasmith assets because the package folder is missing: {root}")

    target=scene_path.parent/expected
    if target.is_dir() and any(p.is_file() for p in target.rglob("*")):
        return target

    matches=[]
    for current,dirs,_ in os.walk(root,followlinks=False):
        dirs[:]=[name for name in dirs if not (Path(current)/name).is_symlink()]
        for name in dirs:
            candidate=Path(current)/name
            if name.casefold()==expected.casefold() and any(p.is_file() for p in candidate.rglob("*")):
                resolved=candidate.resolve()
                if resolved not in matches:
                    matches.append(resolved)

    if not matches:
        raise ValueError(
            f"Datasmith companion folder not found. This scene requires a folder named "
            f"'{expected}' (the .udatasmith filename without its extension, followed by '_Assets'). "
            f"Include that folder with the scene and preserve its contents."
        )
    if len(matches)>1:
        locations=", ".join(str(path) for path in matches[:4])
        raise ValueError(f"Found multiple '{expected}' folders in the package. Keep only the correct companion folder. Found: {locations}")

    source=matches[0]
    try:
        same=source.samefile(target)
    except OSError:
        same=False
    if same:
        return target
    if target.exists():
        raise ValueError(f"A conflicting '{expected}' folder already exists beside the Datasmith scene.")
    import shutil
    shutil.copytree(source,target)
    return target

def extract_package(archive,destination):
    """Safely unpack a Datasmith ZIP with one scene and its relative assets."""
    destination=Path(destination);destination.mkdir(parents=True,exist_ok=True)
    total=0;limit=max(1,int(os.environ.get("RTA_MAX_DATASMITH_PACKAGE_MB","65536")))*1048576
    scenes=[]
    try:
        with zipfile.ZipFile(archive) as z:
            for info in z.infolist():
                name=info.filename.replace("\\","/")
                rel=PurePosixPath(name)
                if rel.is_absolute() or any(part in ("..","") or ":" in part or "\x00" in part for part in rel.parts):raise ValueError("ZIP contains an unsafe path.")
                mode=(info.external_attr>>16)&0o170000
                if mode==0o120000:raise ValueError("Datasmith package ZIP may not contain symbolic links.")
                if info.is_dir():continue
                total+=info.file_size
                if total>limit:raise ValueError(f"Datasmith package expands beyond {limit//1048576:,} MB. Increase RTA_MAX_DATASMITH_PACKAGE_MB only if you trust the archive.")
                out=destination.joinpath(*rel.parts);out.parent.mkdir(parents=True,exist_ok=True)
                with z.open(info) as src,out.open("wb") as dst:
                    while chunk:=src.read(8*1048576):dst.write(chunk)
                if out.suffix.lower()==".udatasmith":scenes.append(out)
    except zipfile.BadZipFile as error:raise ValueError("The uploaded ZIP package is invalid or incomplete.") from error
    if len(scenes)!=1:raise ValueError("ZIP package must contain exactly one .udatasmith scene file (plus its referenced asset folders).")
    scene=scenes[0]
    find_assets_folder(scene,destination)
    return scene


def publish_native_glb(source, import_folder):
    """Persist the converted Datasmith GLB at the stable path used by native scene references."""
    import shutil
    source=Path(source)
    folder=Path(import_folder)
    if not source.is_file() or source.stat().st_size<16:
        raise ValueError(f"Converted Datasmith GLB is missing or empty: {source}")
    target=folder/"source.glb"
    if source.resolve()!=target.resolve():
        temporary=folder/"source.glb.tmp"
        try:
            shutil.copyfile(source,temporary)
            temporary.replace(target)
        finally:
            temporary.unlink(missing_ok=True)
    return target

def engine_executable(version):
    env=ENGINE_ENV[version];configured=os.environ.get(env,"").strip().strip('"');candidates=[]
    if configured:
        p=Path(configured);candidates.append(p if p.name.lower().endswith(".exe") else p/"Engine"/"Binaries"/"Win64"/"UnrealEditor-Cmd.exe")
    candidates.append(DEFAULT_ROOT/f"UE_{version}"/"Engine"/"Binaries"/"Win64"/"UnrealEditor-Cmd.exe")
    for candidate in candidates:
        if candidate.is_file():return candidate
    raise ValueError(f"Unreal Engine {version} is required for Datasmith import. Install it or set {env} to UnrealEditor-Cmd.exe (or the engine folder). This pipeline targets UE 5.7 and 5.8.")



def build_unreal_command(executable, project, script):
    """Run the command-line editor off-screen with a real RHI for material baking."""
    return [
        str(executable), str(project), "-unattended", "-nop4", "-nosplash",
        "-RenderOffscreen", "-stdout", "-FullStdOutLogOutput", "-log",
        f"-ExecutePythonScript={script}",
    ]


def failure_reason(log, work_dir):
    """What Unreal's log says went wrong, in plain words (None when it says nothing we know)."""
    text = log or ""
    drive = Path(work_dir).anchor or str(work_dir)
    if re.search(r"not enough space on the disk|Error 0x00000070|Insufficient Storage \(507\)|disk is full", text, re.I):
        where = re.search(r"([A-Za-z]:)[/\\]Users[/\\][^/\\]+[/\\]AppData", text)
        on = where.group(1) if where else drive
        return (f"Unreal ran out of disk space (drive {on}) while building the scene's meshes. Free space on {on} "
                f"(Unreal's mesh cache can need many gigabytes for a large scene), or set RTA_UNREAL_WORK to a folder on a drive with room, then import again.")
    if re.search(r"Ran out of memory|paging file is too small|out of memory", text, re.I):
        used = re.search(r"UsedPhysical \d+ \(([\d.]+ GiB)\)", text)
        return ("Unreal ran out of memory" + (f" (it was using {used.group(1)})" if used else "") + " while building the scene. "
                "Close other programs and import again. If drive C: is nearly full, Windows cannot grow its paging file: free space on C: first, "
                "or split the Datasmith scene into smaller parts.")
    if re.search(r"Cache path .+ is longer than \d+ characters", text, re.I):
        return ("Unreal Engine rejected the cache folder path because it exceeds Unreal's 119-character limit. "
                "Set RTA_UNREAL_WORK to a short folder path (for example C:\\rta_ue or D:\\rta_ue) and import again.")
    if re.search(r"GLTFExporter", text) and re.search(r"(plugin|module).{0,80}(not found|could not be found|failed to load|missing)", text, re.I):
        return "Unreal's GLTFExporter plugin is missing or failed to load. Enable it (Edit > Plugins > glTF Exporter) in this Unreal installation."
    return None


# Unreal Engine 5.8 FileSystemCacheStore.cpp enforces a hard 119-character limit on UE-LocalDataCachePath.
# Adding "/ds_xxxxxxxx/ddc" adds 16 characters, so work_root must stay <= 94 chars to leave safe headroom.
MAX_DDC_PATH_LEN = 110
_WORK_ROOT_BUDGET = MAX_DDC_PATH_LEN - len("/ds_12345678/ddc")


def _can_write_dir(path: Path) -> bool:
    try:
        path.mkdir(parents=True, exist_ok=True)
        probe = tempfile.mkdtemp(prefix="_p", dir=str(path))
        Path(probe).rmdir()
        return True
    except OSError:
        return False


def pick_work_root(preferred, env_override=None):
    """Choose a writable Unreal temp root short enough that <root>/ds_XXXXXXXX/ddc stays under Unreal's 119-char limit."""
    configured = (os.environ.get("RTA_UNREAL_WORK", "") if env_override is None else str(env_override)).strip().strip('"')
    base = Path(configured) if configured else Path(preferred)
    candidates = [base]
    anchor = base.anchor or Path(preferred).anchor
    if anchor:
        candidates.append(Path(anchor) / ".rta_ue")
        candidates.append(Path(anchor) / "rta_ue")
    try:
        candidates.append(Path.home() / ".rta_ue")
    except RuntimeError:
        pass
    candidates.append(Path(tempfile.gettempdir()) / "rta_ue")

    seen = set()
    for cand in candidates:
        key = str(cand)
        if key in seen:
            continue
        seen.add(key)
        if len(key) <= _WORK_ROOT_BUDGET and _can_write_dir(cand):
            return cand
    # Last resort: honor base even if long (Unreal will surface the clear cache-path message)
    base.mkdir(parents=True, exist_ok=True)
    return base


def unreal_environment(work):
    """Unreal's caches inside this import's own folder (removed with it), never in the user's AppData on C:."""
    env = dict(os.environ)
    ddc = Path(work) / "ddc"
    ddc.mkdir(parents=True, exist_ok=True)
    env["UE-LocalDataCachePath"] = str(ddc)
    env["UE-ZenSubprocessDataPath"] = str(Path(work) / "zen")
    env["UE-SharedDataCachePath"] = "None"
    return env


def check_room(folder, source):
    """Unreal needs room for its mesh cache and the export: about four times the scene, 20 GB at least."""
    import shutil
    size = sum(f.stat().st_size for f in Path(source).parent.rglob("*") if f.is_file()) if Path(source).is_file() else 0
    need = max(20 * 1024 ** 3, 4 * size)
    free = shutil.disk_usage(folder).free
    if free < need:
        raise ValueError(f"Not enough free disk space for Unreal to convert this Datasmith scene: {free / 1024 ** 3:.1f} GB free on "
                         f"{Path(folder).anchor or folder}, about {need / 1024 ** 3:.0f} GB needed. Free space there, or set RTA_UNREAL_WORK to a folder on a drive with room.")


def convert(source,target_glb):
    metadata=inspect_file(source);target=Path(target_glb).resolve();target.parent.mkdir(parents=True,exist_ok=True)
    detected=[]
    for token in metadata["version_strings"]:
        match=re.search(r"5\.[78]",token)
        if match and match.group(0) not in detected:detected.append(match.group(0))
    order=detected+[v for v in ("5.8","5.7") if v not in detected];executable=None;version=None;errors=[]
    for candidate in order:
        try:executable=engine_executable(candidate);version=candidate;break
        except ValueError as error:errors.append(str(error))
    if executable is None:raise ValueError(" ".join(errors))
    # Resolve the Datasmith sidecar explicitly for deterministic texture recovery.
    assets_folder=find_assets_folder(source)
    # Pick a short writable temp root (same drive when possible) so UE-LocalDataCachePath stays < 119 chars
    work_root=pick_work_root(target.parent)
    check_room(work_root,source)
    with tempfile.TemporaryDirectory(prefix="ds_",dir=str(work_root)) as temp:
        temp=Path(temp);project=temp/"RTA_DatasmithBridge.uproject"
        project.write_text('{"FileVersion":3,"EngineAssociation":"'+version+'","Plugins":[{"Name":"DatasmithImporter","Enabled":true},{"Name":"PythonScriptPlugin","Enabled":true},{"Name":"EditorScriptingUtilities","Enabled":true},{"Name":"DatasmithContent","Enabled":true},{"Name":"GLTFExporter","Enabled":true}]}',encoding="utf-8")
        script=temp/"import_export.py"
        src=str(Path(source).resolve()).replace("\\","\\\\");dst=str(target).replace("\\\\","\\\\\\\\")
        assets=str(assets_folder.resolve()).replace("\\","\\\\")
        script.write_text(UE_SCRIPT.replace("__SOURCE__",src).replace("__OUTPUT__",dst).replace("__ASSETS__",assets),encoding="utf-8")
        cmd=build_unreal_command(executable,project,script)
        result=subprocess.run(cmd,capture_output=True,text=True,env=unreal_environment(temp),timeout=max(60,int(os.environ.get("RTA_DATASMITH_TIMEOUT","1800"))))
        log=result.stdout+"\n"+result.stderr
        log_dir=temp/"Saved"/"Logs"
        if log_dir.is_dir():
            for log_file in sorted(log_dir.glob("*.log"),key=lambda p:p.stat().st_mtime,reverse=True)[:3]:
                try: log+="\n\n--- "+log_file.name+" ---\n"+log_file.read_text(encoding="utf-8",errors="replace")[-18000:]
                except OSError: pass
        log=log[-30000:]
        if result.returncode or not target.is_file() or target.stat().st_size<20:
            reason=failure_reason(log,work_root)
            raise ValueError(f"Datasmith translation/glTF export failed in Unreal {version} (exit code {result.returncode}; GLB exists: {target.is_file()}). "
                             +(reason or "Unreal's log below says why; if it mentions GLTFExporter, confirm that plugin is enabled in this Unreal installation.")
                             +f" Full Unreal startup/import log follows:\n{log}")
    return {"engine_version":version,"metadata":metadata,"glb":str(target)}

UE_SCRIPT=r'''import unreal, os, traceback, json, struct, re
source=r"__SOURCE__"
output=r"__OUTPUT__"
assets_root=r"__ASSETS__"
try:
    scene=unreal.DatasmithSceneElement.construct_datasmith_scene_from_file(source)
    if scene is None: raise RuntimeError("Datasmith translator could not read this file.")
    options=scene.get_options(unreal.DatasmithImportOptions)
    if options:
        options.base_options.scene_handling=unreal.DatasmithImportScene.NEW_LEVEL
        options.base_options.include_geometry=True
        options.base_options.include_material=True
    result=scene.import_scene("/Game/RTA_DatasmithBridge")
    if not result or not result.import_succeed: raise RuntimeError("Datasmith import failed.")

    asset_paths=unreal.EditorAssetLibrary.list_assets("/Game/RTA_DatasmithBridge",recursive=True,include_folder=False)
    texture_assets=[]
    material_assets=[]
    for asset_path in asset_paths:
        asset=unreal.EditorAssetLibrary.load_asset(asset_path)
        if not asset: continue
        class_name=asset.get_class().get_name()
        if class_name.startswith("Texture"): texture_assets.append(asset_path)
        if class_name.startswith("Material"): material_assets.append(asset_path)
    unreal.log("RTA Datasmith diagnostics: imported texture assets="+str(len(texture_assets))+", material assets="+str(len(material_assets)))

    # Record sidecar image presence for diagnostics. Datasmith itself resolves these
    # references; guessing material links from filenames can assign the wrong map.
    sidecar_image_files=[]
    for current,dirs,files in os.walk(assets_root):
        dirs.sort()
        for filename in files:
            if os.path.splitext(filename)[1].lower() in (".png",".jpg",".jpeg",".tga",".bmp",".exr",".tif",".tiff"):
                sidecar_image_files.append(os.path.join(current,filename))
    unreal.log("RTA Datasmith sidecar diagnostics: image files="+str(len(sidecar_image_files))+
               ", imported texture assets="+str(len(texture_assets)))

    world=unreal.EditorLevelLibrary.get_editor_world()
    actor_count=0
    mesh_components=0
    assigned_materials=0
    source_textured_materials={}
    for actor in unreal.EditorLevelLibrary.get_all_level_actors():
        actor_count+=1
        for component in actor.get_components_by_class(unreal.StaticMeshComponent):
            mesh_components+=1
            for index in range(component.get_num_materials()):
                material=component.get_material(index)
                if not material:
                    continue
                assigned_materials+=1
                try:
                    used=unreal.MaterialEditingLibrary.get_material_used_textures(material) or []
                except Exception as usage_error:
                    raise RuntimeError("Could not inspect textures on assigned Datasmith material "+material.get_name()+": "+str(usage_error))
                if used:
                    source_textured_materials[material.get_name()]=sorted(set(item.get_name() for item in used if item))
    unreal.log("RTA Datasmith diagnostics: world actors="+str(actor_count)+", static mesh components="+str(mesh_components)+", assigned material slots="+str(assigned_materials)+", assigned textured materials="+str(len(source_textured_materials)))
    if mesh_components==0: raise RuntimeError("Datasmith imported no StaticMeshComponents into the active level.")

    gltf_options=unreal.GLTFExportOptions()
    gltf_options.texture_image_format=unreal.GLTFTextureImageFormat.PNG
    gltf_options.bake_material_inputs=unreal.GLTFMaterialBakeMode.USE_MESH_DATA
    # Bake complex Datasmith material graphs into embedded PBR textures.
    gltf_options.default_material_bake_size=unreal.GLTFMaterialBakeSize(2048,2048,True)
    # Keep Unreal's version-specific default bake filter; TextureFilter enum names differ across engine builds.
    gltf_options.export_texture_transforms=True
    gltf_options.export_uniform_scale=0.01
    export_ok=unreal.GLTFExporter.export_to_gltf(world,output,gltf_options,set())
    if not export_ok:
        raise RuntimeError("Unreal GLTFExporter returned False. Check the exporter warnings above; no valid textured export was confirmed.")
    if not os.path.isfile(output) or os.path.getsize(output)<20:
        raise RuntimeError("No valid GLB output was written.")

    with open(output,"rb") as stream:
        magic,version,total_size=struct.unpack("<III",stream.read(12))
        if magic!=0x46546c67 or version!=2: raise RuntimeError("Unreal output is not a valid GLB 2.0 file.")
        chunk_length,chunk_type=struct.unpack("<II",stream.read(8))
        if chunk_type!=0x4e4f534a: raise RuntimeError("GLB has no JSON chunk.")
        document=json.loads(stream.read(chunk_length).decode("utf-8").rstrip(" \\t\\r\\n\\0"))
    images=document.get("images",[])
    textures=document.get("textures",[])
    materials=document.get("materials",[])
    def rta_texture_refs(value):
        count=0
        if isinstance(value,dict):
            for key,item in value.items():
                if key.lower().endswith("texture") and isinstance(item,dict) and "index" in item:
                    texture_index=item["index"]
                    if not isinstance(texture_index,int) or not 0<=texture_index<len(textures):
                        raise RuntimeError("A GLB material references a missing texture index: "+str(texture_index))
                    count+=1
                else:
                    count+=rta_texture_refs(item)
        elif isinstance(value,list):
            for item in value:
                count+=rta_texture_refs(item)
        return count
    def rta_name(value):
        return re.sub(r"[^a-z0-9]","",str(value).lower())
    texture_refs=sum(rta_texture_refs(material) for material in materials)
    # Every exported texture must point to a valid image embedded in the GLB.
    for texture_index,texture in enumerate(textures):
        image_indices=[]
        if "source" in texture:
            image_indices.append(texture["source"])
        for extension in texture.get("extensions",{}).values():
            if isinstance(extension,dict) and "source" in extension:
                image_indices.append(extension["source"])
        if not image_indices:
            raise RuntimeError("GLB texture "+str(texture_index)+" has no image source.")
        for image_index in image_indices:
            if not isinstance(image_index,int) or not 0<=image_index<len(images):
                raise RuntimeError("GLB texture "+str(texture_index)+" references a missing image.")
            image=images[image_index]
            if "bufferView" not in image and not str(image.get("uri","")).startswith("data:"):
                raise RuntimeError("GLB texture "+str(texture_index)+" is not embedded. Datasmith imports must produce a self-contained GLB.")
    # Verify the materials assigned to imported mesh components survived export,
    # rather than accepting unrelated texture references elsewhere in the file.
    exported_by_name={}
    for index,material in enumerate(materials):
        name=rta_name(material.get("name",""))
        if name:
            exported_by_name[name]=(index,material)
    used_material_indices=set()
    for node in document.get("nodes",[]):
        mesh_index=node.get("mesh")
        if isinstance(mesh_index,int) and 0<=mesh_index<len(document.get("meshes",[])):
            for primitive in document["meshes"][mesh_index].get("primitives",[]):
                if isinstance(primitive.get("material"),int):
                    used_material_indices.add(primitive["material"])
    missing_materials=[]
    for source_name,source_textures in sorted(source_textured_materials.items()):
        exported=exported_by_name.get(rta_name(source_name))
        if not exported:
            missing_materials.append(source_name+" (material missing from GLB)")
            continue
        exported_index,exported_material=exported
        if exported_index not in used_material_indices:
            missing_materials.append(source_name+" (not assigned to an exported mesh)")
        elif rta_texture_refs(exported_material)==0:
            missing_materials.append(source_name+" (exported without texture references; source textures: "+", ".join(source_textures)+")")
    unreal.log("RTA Datasmith GLB diagnostics: materials="+str(len(materials))+", textures="+str(len(textures))+", images="+str(len(images))+", material texture references="+str(texture_refs)+", source textured materials="+str(len(source_textured_materials))+", missing textured materials="+str(len(missing_materials)))
    if texture_assets and (not images or not textures or not texture_refs):
        raise RuntimeError("Datasmith imported "+str(len(texture_assets))+" texture assets but the GLB contains no usable material texture references (images="+str(len(images))+", textures="+str(len(textures))+", refs="+str(texture_refs)+"). Export rejected.")
    if missing_materials:
        raise RuntimeError("The GLB export lost textures or material assignments for Datasmith materials: "+"; ".join(missing_materials[:30])+". Export rejected instead of importing an untextured object.")
    if not texture_assets and not images:
        unreal.log_warning("No texture assets were imported by Datasmith. Check that the scene-named _Assets folder contains the referenced texture files and that Materials & Textures import is enabled.")
    scene.destroy_scene()
    unreal.log("RTA Datasmith bridge exported GLB "+output)
except Exception:
    unreal.log_error(traceback.format_exc())
    raise
'''
