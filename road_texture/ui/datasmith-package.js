// A Datasmith scene (.udatasmith) keeps its geometry and textures in a folder beside it named after
// the file: building.udatasmith -> building_Assets. A browser hands over only the file that was
// picked, so the import window asks for that folder too (in Chrome and Edge the folder window
// opens where the .udatasmith file is), checks it, and packs the scene and its folder as one
// ZIP for the server's Datasmith pipeline (app/datasmith_bridge.py), which expects that layout.
import {zipWebFiles} from './web-package.js';

export const assetsFolderName = sceneName => String(sceneName || '').replace(/\.udatasmith$/i, '') + '_Assets';
export const isDatasmith = name => /\.udatasmith$/i.test(String(name || ''));

// Every file under a directory handle, with paths relative to it (folders first-level names kept).
export async function filesOfDirectory(dir, prefix = '', out = [], limit = 200000) {
  for await (const [name, handle] of dir.entries()) {
    if (out.length >= limit) throw new Error('The assets folder has too many files.');
    if (handle.kind === 'file') out.push({path: prefix + name, file: await handle.getFile()});
    else await filesOfDirectory(handle, prefix + name + '/', out, limit);
  }
  return out;
}

// The assets folder from what was chosen: the _Assets folder itself, or the folder that holds the
// .udatasmith and its _Assets folder. Returns {name, handle} or throws a clear message.
export async function resolveAssetsDirectory(chosen, sceneName) {
  const expected = assetsFolderName(sceneName);
  if (chosen.name.toLowerCase() === expected.toLowerCase()) return {name: chosen.name, handle: chosen};
  for await (const [name, handle] of chosen.entries()) {
    if (handle.kind === 'directory' && name.toLowerCase() === expected.toLowerCase()) return {name, handle};
  }
  throw new Error(`“${chosen.name}” is not ${expected}. Choose the folder named ${expected}, next to ${sceneName}.`);
}

// The same from a folder chosen with <input webkitdirectory> (browsers without folder handles):
// files carry paths like "building_Assets/Textures/brick.png" or "Exports/building_Assets/...".
export function resolveAssetsFileList(files, sceneName) {
  const expected = assetsFolderName(sceneName).toLowerCase(), out = [];
  let root = null;
  for (const file of files) {
    const parts = String(file.webkitRelativePath || file.name).split('/');
    const at = parts.findIndex(p => p.toLowerCase() === expected);
    if (at < 0) continue;
    root ??= parts[at];
    out.push({path: parts.slice(at + 1).join('/'), file});
  }
  if (!out.length) {
    const top = String(files[0]?.webkitRelativePath || '').split('/')[0] || 'That folder';
    throw new Error(`“${top}” is not ${assetsFolderName(sceneName)}. Choose the folder named ${assetsFolderName(sceneName)}, next to ${sceneName}.`);
  }
  return {name: root, files: out};
}

// One ZIP: the .udatasmith at the top and its assets under <name>_Assets/, file names in UTF-8.
export async function packDatasmith(sceneFile, assets, progress = () => {}) {
  const folder = assetsFolderName(sceneFile.name), files = new Map([[sceneFile.name, sceneFile]]);
  for (const {path, file} of assets) files.set(folder + '/' + path, file);
  const blob = await zipWebFiles(files, progress, {utf8: true});
  return new File([blob], sceneFile.name.replace(/\.udatasmith$/i, '') + '.zip', {type: 'application/zip'});
}

export const describeSize = bytes => bytes >= 1073741824 ? (bytes / 1073741824).toFixed(1) + ' GB' : bytes >= 1048576 ? (bytes / 1048576).toFixed(0) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
