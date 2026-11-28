"""Which 3ds Max bake element makes each map, per renderer (Render To Texture).

Pure Python: the 3ds Max side asks 3ds Max whether each element class exists before offering a
map, so a renderer version without one of these simply leaves that map unticked and greyed.
"""

MAPS = ('complete', 'lighting', 'shadows', 'ambient_occlusion', 'diffuse')
MAP_LABELS = {
    'complete': 'Complete',
    'lighting': 'Lighting',
    'shadows': 'Shadows',
    'ambient_occlusion': 'Ambient occlusion',
    'diffuse': 'Diffuse',
}
MAP_HINTS = {
    'complete': 'The finished look: colours and light together. Road Agent shows it as it is.',
    'lighting': 'The light alone (direct, bounced, shadows). Road Agent keeps each object\'s own colours and textures under it.',
    'shadows': 'Where shadows fall. Used when there is no lighting map.',
    'ambient_occlusion': 'Soft darkening in corners and under furniture.',
    'diffuse': 'The colours alone, without light.',
}

# element: a bake element class, or (element class, texture map class) for an element that bakes
# a texture (V-Ray Dirt, Corona AO for ambient occlusion).
ELEMENTS = {
    'vray': {
        'complete': 'VRayCompleteMap',
        'lighting': 'VRayRawTotalLightingMap',
        'shadows': 'VRayRawShadowMap',
        'ambient_occlusion': ('VRayExtraTex', 'VRayDirt'),
        'diffuse': 'VRayDiffuseFilterMap',
    },
    'corona': {
        'complete': 'CShading_Beauty',
        'lighting': 'CShading_RawComponent',
        'shadows': 'CShading_Shadows',
        'ambient_occlusion': ('CESSENTIAL_Texmap', 'CoronaAO'),
        'diffuse': 'CShading_Albedo',
    },
    'scanline': {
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


def available(family_name, has_class):
    """{map: None if it can be baked, else why not}. has_class(name) -> bool asks 3ds Max."""
    table = ELEMENTS.get(family_name)
    out = {}
    for kind in MAPS:
        if not table:
            out[kind] = NOT_BAKING.get(family_name, NOT_BAKING['other'])
            continue
        element = table[kind]
        names = element if isinstance(element, tuple) else (element,)
        missing = [n for n in names if not has_class(n)]
        renderer = FAMILY_NAMES.get(family_name) or 'renderer'
        out[kind] = None if not missing else 'This %s version can\'t bake %s. Update %s, or choose another map.' % (renderer, MAP_LABELS[kind].lower(), renderer)
    return out


def needs(family_name, kind):
    """The 3ds Max classes a map needs (for a tooltip)."""
    element = (ELEMENTS.get(family_name) or {}).get(kind)
    if not element:
        return ''
    return 'Needs ' + ' and '.join(element if isinstance(element, tuple) else (element,))
