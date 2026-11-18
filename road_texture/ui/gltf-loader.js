import {queueTextureWarmup} from './texture-compression.js';
import {GLTFLoader as ThreeGLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {bufferViewAccessors,checkedBufferView} from './gltf-buffers.js';
import {retainEncodedTextures} from './export-textures.js';

// Use the supported loader plugin hook rather than modifying the bundled Three.js.
// This also protects previously saved surfaces, which may predate import validation.
export class GLTFLoader extends ThreeGLTFLoader {
  constructor(manager) {
    super(manager);
    this.register(parser => {
      const accessors = bufferViewAccessors(parser.json);
      return {
        name:'RTA_checked_buffer_views',
        afterRoot(result){return retainEncodedTextures(parser).then(()=>queueTextureWarmup(result.scene));},
        loadBufferView(index) {
          const view = parser.json.bufferViews[index];
          if (!view) return Promise.reject(new Error(`GLB buffer view ${index} is missing.`));
          return parser.getDependency('buffer',view.buffer).then(buffer => checkedBufferView(parser.json,index,buffer,accessors));
        },
      };
    });
  }
}
