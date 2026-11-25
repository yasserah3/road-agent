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
    total=0;limit=max(1,int(os.environ.get("RTA_MAX_DATASMITH_PACKAGE_MB","4096")))*1048576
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
    with tempfile.TemporaryDirectory(prefix="rta-datasmith-") as temp:
        temp=Path(temp);project=temp/"RTA_DatasmithBridge.uproject"
        project.write_text('{"FileVersion":3,"EngineAssociation":"'+version+'","Plugins":[{"Name":"DatasmithImporter","Enabled":true},{"Name":"PythonScriptPlugin","Enabled":true},{"Name":"EditorScriptingUtilities","Enabled":true},{"Name":"DatasmithContent","Enabled":true},{"Name":"GLTFExporter","Enabled":true}]}',encoding="utf-8")
        script=temp/"import_export.py"
        src=str(Path(source).resolve()).replace("\\","\\\\");dst=str(target).replace("\\\\","\\\\\\\\")
        assets=str(assets_folder.resolve()).replace("\\","\\\\")
        script.write_text(UE_SCRIPT.replace("__SOURCE__",src).replace("__OUTPUT__",dst).replace("__ASSETS__",assets),encoding="utf-8")
        cmd=[str(executable),str(project),"-unattended","-nop4","-nosplash","-nullrhi","-stdout","-FullStdOutLogOutput","-log",f"-ExecutePythonScript={script}"]
        result=subprocess.run(cmd,capture_output=True,text=True,timeout=max(60,int(os.environ.get("RTA_DATASMITH_TIMEOUT","1800"))))
        log=result.stdout+"\n"+result.stderr
        log_dir=temp/"Saved"/"Logs"
        if log_dir.is_dir():
            for log_file in sorted(log_dir.glob("*.log"),key=lambda p:p.stat().st_mtime,reverse=True)[:3]:
                try: log+="\n\n--- "+log_file.name+" ---\n"+log_file.read_text(encoding="utf-8",errors="replace")[-18000:]
                except OSError: pass
        log=log[-30000:]
        if result.returncode or not target.is_file() or target.stat().st_size<20:
            raise ValueError(f"Datasmith translation/glTF export failed in Unreal {version} (exit code {result.returncode}; GLB exists: {target.is_file()}). Confirm the GLTFExporter plugin is available in this Unreal installation. Full Unreal startup/import log follows:\n{log}")
    return {"engine_version":version,"metadata":metadata,"glb":str(target)}

UE_SCRIPT=r'''import unreal, os, traceback, json, struct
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

    # Datasmith normally wires imported textures automatically. Recover empty
    # texture parameters from the matching scene-named *_Assets sidecar.
    import re
    def rta_norm(value):
        return re.sub(r"[^a-z0-9]", "", str(value).lower())
    semantic_tokens={
        "basecolor":("basecolor","albedo","diffuse","diff","color","colour"),
        "normal":("normal","normalmap","nrm","bump"),
        "roughness":("roughness","rough","rgh"),
        "metallic":("metallic","metalness","metal"),
        "occlusion":("ambientocclusion","occlusion","ao"),
        "emissive":("emissive","emission"),
        "opacity":("opacity","alpha","transparency")
    }
    def rta_semantic(value):
        key=rta_norm(value)
        for semantic,tokens in semantic_tokens.items():
            if any(token in key for token in tokens):
                return semantic
        return None
    def rta_identity(value):
        key=rta_norm(value)
        for prefix in ('materialinstanceconstant','materialinstance','material','texture','tex','mat','mi','t'):
            if key.startswith(prefix):
                key=key[len(prefix):]
                break
        for tokens in semantic_tokens.values():
            for token in tokens:
                key=key.replace(token,'')
        for suffix in ('8k','4k','2k','1k','udim','1001'):
            key=key.replace(suffix,'')
        return key
    sidecar_files=[]
    for current,dirs,files in os.walk(assets_root):
        dirs.sort()
        for filename in files:
            if os.path.splitext(filename)[1].lower() in (".png",".jpg",".jpeg",".tga",".bmp",".exr",".tif",".tiff"):
                sidecar_files.append(os.path.splitext(filename)[0])
    texture_by_name={}
    for asset_path in texture_assets:
        texture=unreal.EditorAssetLibrary.load_asset(asset_path)
        if texture:
            texture_by_name[rta_norm(texture.get_name())]=texture
    recovered_links=0
    inspected_parameters=0
    for material_path in material_assets:
        material=unreal.EditorAssetLibrary.load_asset(material_path)
        if not material: continue
        material_class=material.get_class().get_name()
        try:
            parameter_names=unreal.MaterialEditingLibrary.get_texture_parameter_names(material)
        except Exception:
            parameter_names=[]
        if not parameter_names:
            continue
        if material_class!="MaterialInstanceConstant":
            unreal.log("RTA texture-link: parameterized material is not a MaterialInstanceConstant: "+material_path+" ("+material_class+")")
            continue
        material_key=rta_identity(material.get_name())
        for parameter in parameter_names:
            parameter_name=str(parameter)
            semantic=rta_semantic(parameter_name)
            if not semantic: continue
            inspected_parameters+=1
            try:
                existing=unreal.MaterialEditingLibrary.get_material_instance_texture_parameter_value(material,parameter)
            except Exception:
                existing=None
            if existing: continue
            candidates=[]
            for texture_key,texture in texture_by_name.items():
                if rta_semantic(texture_key)!=semantic: continue
                stripped=texture_key
                for token in semantic_tokens[semantic]:
                    stripped=stripped.replace(token,"")
                if material_key and (material_key in texture_key or texture_key in material_key or material_key in stripped or stripped in material_key):
                    candidates.append((texture_key,texture))
            if len(candidates)==1:
                try:
                    if unreal.MaterialEditingLibrary.set_material_instance_texture_parameter_value(material,parameter,candidates[0][1]):
                        recovered_links+=1
                        unreal.MaterialEditingLibrary.update_material_instance(material)
                        unreal.EditorAssetLibrary.save_loaded_asset(material)
                except Exception as link_error:
                    unreal.log_warning("RTA texture-link failed for "+material_path+" / "+parameter_name+": "+str(link_error))
            elif len(candidates)>1:
                unreal.log_warning("RTA texture-link ambiguous for "+material_path+" / "+parameter_name+": "+", ".join(item[0] for item in candidates))
    unreal.log("RTA Datasmith texture-link diagnostics: sidecar image files="+str(len(sidecar_files))+", imported texture assets="+str(len(texture_by_name))+", inspected parameters="+str(inspected_parameters)+", recovered empty parameter links="+str(recovered_links))
    for material_path in material_assets:
        material=unreal.EditorAssetLibrary.load_asset(material_path)
        if not material: continue
        try:
            used=unreal.MaterialEditingLibrary.get_material_used_textures(material)
            if used:
                unreal.log("RTA material texture usage: "+material_path+" -> "+", ".join(item.get_name() for item in used if item))
        except Exception as usage_error:
            unreal.log_warning("RTA could not inspect material textures for "+material_path+": "+str(usage_error))

    world=unreal.EditorLevelLibrary.get_editor_world()
    actor_count=0
    mesh_components=0
    assigned_materials=0
    for actor in unreal.EditorLevelLibrary.get_all_level_actors():
        actor_count+=1
        for component in actor.get_components_by_class(unreal.StaticMeshComponent):
            mesh_components+=1
            for index in range(component.get_num_materials()):
                if component.get_material(index):
                    assigned_materials+=1
    unreal.log("RTA Datasmith diagnostics: world actors="+str(actor_count)+", static mesh components="+str(mesh_components)+", assigned material slots="+str(assigned_materials))
    if mesh_components==0: raise RuntimeError("Datasmith imported no StaticMeshComponents into the active level.")

    gltf_options=unreal.GLTFExportOptions()
    gltf_options.texture_image_format=unreal.GLTFTextureImageFormat.PNG
    gltf_options.bake_material_inputs=unreal.GLTFMaterialBakeMode.USE_MESH_DATA
    # Datasmith materials often contain non-trivial material-function graphs.
    # Give the exporter a real bake resolution and prefer the largest source
    # texture found in each material input graph when available.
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
    images=len(document.get("images",[]))
    textures=len(document.get("textures",[]))
    materials=len(document.get("materials",[]))
    texture_refs=0
    for material in document.get("materials",[]):
        pbr=material.get("pbrMetallicRoughness",{})
        texture_refs+=sum(key in pbr for key in ("baseColorTexture","metallicRoughnessTexture"))
        texture_refs+=sum(key in material for key in ("normalTexture","occlusionTexture","emissiveTexture"))
    unreal.log("RTA Datasmith GLB diagnostics: materials="+str(materials)+", textures="+str(textures)+", images="+str(images)+", material texture references="+str(texture_refs))
    if texture_assets and (images==0 or textures==0 or texture_refs==0):
        raise RuntimeError("Datasmith imported "+str(len(texture_assets))+" texture assets but the GLB contains no usable material texture references (images="+str(images)+", textures="+str(textures)+", refs="+str(texture_refs)+"). The export is rejected instead of silently creating an untextured model. Check Unreal material/export warnings in the log.")
    if not texture_assets and images==0:
        unreal.log_warning("No texture assets were imported by Datasmith. Check that the scene-named _Assets folder contains the referenced texture files and that Materials & Textures import is enabled.")
    scene.destroy_scene()
    unreal.log("RTA Datasmith bridge exported GLB "+output)
except Exception:
    unreal.log_error(traceback.format_exc())
    raise
'''
