# Export size regression and report

Preserving the original image encoding is not always the smallest choice. Flat
atlases can be smaller as PNG than as JPEG, and different source JPEGs may decode
to identical pixels but prevent exact-string deduplication.

The export serializer now compares a source JPEG with the PNG produced from its
decoded pixels and keeps the smaller representation. JPEGs producing identical
PNG pixels share one image Source ID, using the smallest encoding among the group.
Live textures remain unchanged. Packed colour/height PNG textures retain their
original bytes.

After export, **Download export size report** produces a small JSON file containing:

- Actual final HTML bytes and gzip payload bytes.
- Total serialized UTF-8 bytes and reused-string count.
- Serialized character counts grouped into scene geometry, scene textures,
  metadata, floor catalogs/images, baked lighting, skies and other root sections.
- Viewer-template size, packed-mesh count and selectable-object count.

Category character counts describe data before whole-payload gzip compression;
they are not individually measured compressed sizes. The final HTML byte count
is the size of the downloaded Blob. The report provides evidence for diagnosing
an actual export without transferring its complete geometry or images.

Regression tests cover smaller-source and smaller-PNG choices, shared decoded
images, unchanged live textures, and report/output byte counts.
