"""Which 3ds Max bake element makes each map, per renderer (Render To Texture).

Pure Python: the 3ds Max side asks 3ds Max whether each element class exists before offering a
map, so a renderer version without one of these simply leaves that map unticked and greyed.
"""

MAPS = ('light', 'ambient_occlusion', 'diffuse', 'glossiness', 'roughness', 'metalness', 'specular', 'normal', 'opacity',
        'complete', 'lighting', 'shadows')
LEGACY = ('complete', 'lighting', 'shadows')        # the first plugin's maps (8 bit, no lamp layers)
HDR = ('light',)                                     # baked as Radiance HDR (linear light, no clipping)
MAP_LABELS = {
    'light': 'Light in layers (HDR)',
    'complete': 'Complete',
    'lighting': 'Lighting (8 bit)',
    'shadows': 'Shadows',
    'ambient_occlusion': 'Ambient occlusion',
    'diffuse': 'Base colour',
    'glossiness': 'Glossiness',
    'roughness': 'Roughness',
    'metalness': 'Metalness',
    'specular': 'Specular',
    'normal': 'Normal',
    'opacity': 'Opacity',
}
MAP_HINTS = {
    'light': 'The light alone in HDR: a base layer (sun, sky, fixed lights) and one layer per lamp, switched in Road Agent.',
    'glossiness': 'How sharp reflections are. Road Agent adds reflections with it.',
    'roughness': 'How blurred reflections are. Road Agent adds reflections with it.',
    'metalness': 'Metal or not.',
    'specular': 'The colour of reflections.',
    'normal': 'The small relief of the materials.',
    'opacity': 'Cut-outs: white is solid.',
    'complete': 'The finished look: colours and light together. Road Agent shows it as it is.',
    'lighting': 'The light alone (direct, bounced, shadows). Road Agent keeps each object\'s own colours and textures under it.',
    'shadows': 'Where shadows fall. Used when there is no lighting map.',
    'ambient_occlusion': 'Soft darkening in corners and under furniture.',
    'diffuse': 'The colours alone, without light. Road Agent shows them in place of the object\'s own.',
}

# element: a bake element class, or (element class, texture map class) for an element that bakes
# a texture (V-Ray Dirt, Corona AO for ambient occlusion), or a list of those: the first one this
# version of the renderer has is used.
ELEMENTS = {
    'vray': {
        'light': 'VRayRawTotalLightingMap',
        'glossiness': 'VRayMtlReflectGlossinessBake',
        'specular': 'VRayReflectionFilterMap',
        'normal': 'VRayBumpNormalsMap',
        'complete': 'VRayCompleteMap',
        'lighting': 'VRayRawTotalLightingMap',
        'shadows': 'VRayRawShadowMap',
        'ambient_occlusion': ('VRayExtraTex', 'VRayDirt'),
        'diffuse': 'VRayDiffuseFilterMap',
    },
    'corona': {
        'light': 'Corona_Light',
        'glossiness': ['Corona_ReflectGlossiness', 'Corona_Glossiness'],
        'roughness': ['Corona_ReflectRoughness', 'Corona_Roughness'],
        'metalness': ['Corona_Metalness'],
        'specular': ['Corona_ReflectColor', 'Corona_Reflect'],
        'normal': ['Corona_Normals', 'Corona_BumpNormals'],
        'opacity': ['Corona_Opacity'],
        'complete': 'Corona_Beauty',
        'lighting': 'Corona_Light',
        'shadows': 'Corona_Shadows',
        'ambient_occlusion': 'Corona_AO',
        'diffuse': 'Corona_DiffuseColor',
    },
    'scanline': {
        'light': 'LightingMap',
        'specular': 'SpecularMap',
        'normal': 'NormalsMap',
        'opacity': 'AlphaMap',
        'complete': 'CompleteMap',
        'lighting': 'LightingMap',
        'shadows': 'ShadowsMap',
        'ambient_occlusion': 'Ambient_Occlusion',
        'diffuse': 'DiffuseMap',
    },
}
FAMILY_NAMES = {'vray': 'V-Ray', 'corona': 'Corona', 'scanline': 'Scanline', 'arnold': 'Arnold', 'other': ''}
NOT_BAKING = {
    'arnold': 'Arnold does not bake through Render To Texture. Switch the renderer to V-Ray, Corona or Scanline to bake.',
    'other': 'This renderer does not bake through Render To Texture. Switch to V-Ray, Corona or Scanline to bake.',
}


def family(renderer_class):
    """The renderer family from 3ds Max's renderer class name (classOf renderers.current)."""
    name = str(renderer_class or '').lower()
    if 'v_ray' in name or 'vray' in name:
        return 'vray'
    if 'corona' in name:
        return 'corona'
    if 'arnold' in name:
        return 'arnold'
    if 'scanline' in name:
        return 'scanline'
    return 'other'


def _choices(element):
    return element if isinstance(element, list) else [element]


def _names(choice):
    return choice if isinstance(choice, tuple) else (choice,)


def element_for(family_name, kind, has_class):
    """The element (class name, texture map class or '') that bakes a map, or None."""
    element = (ELEMENTS.get(family_name) or {}).get(kind)
    for choice in (_choices(element) if element else []):
        if all(has_class(n) for n in _names(choice)):
            names = _names(choice)
            return names[0], names[1] if len(names) > 1 else ''
    return None


def available(family_name, has_class):
    """{map: None if it can be baked, else why not}. has_class(name) -> bool asks 3ds Max."""
    table = ELEMENTS.get(family_name)
    out = {}
    renderer = FAMILY_NAMES.get(family_name) or 'renderer'
    for kind in MAPS:
        if not table:
            out[kind] = NOT_BAKING.get(family_name, NOT_BAKING['other'])
        elif kind not in table:
            out[kind] = '%s can\'t bake %s through Render To Texture.' % (renderer, MAP_LABELS[kind].lower())
        else:
            out[kind] = None if element_for(family_name, kind, has_class) else 'This %s version can\'t bake %s. Update %s, or choose another map.' % (renderer, MAP_LABELS[kind].lower(), renderer)
    return out


def needs(family_name, kind):
    """The 3ds Max classes a map needs (for a tooltip)."""
    element = (ELEMENTS.get(family_name) or {}).get(kind)
    if not element:
        return ''
    return 'Needs ' + ' or '.join(' and '.join(_names(c)) for c in _choices(element))
