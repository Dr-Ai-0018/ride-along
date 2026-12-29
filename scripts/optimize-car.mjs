// 素材预处理：CarConcept（© Darmstadt Graphics Group GmbH，CC BY 4.0）删内部零件、减面、压缩。
// 用法：bun scripts/optimize-car.mjs <CarConcept.gltf> src/assets/car.glb（需另装 @gltf-transform 与 meshoptimizer）
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, join, meshopt, prune, simplify, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(process.argv[2]),
  root = doc.getRoot()
for (const n of root.listNodes()) {
  if (
    /^(Engine|InteriorPedal|BodyHoodInterior|BodyHoodUnder|InteriorDoor|InteriorCage|InteriorFloormats|License|Axles|.*BrakePad|.*Emblem)/.test(
      n.getName(),
    )
  )
    n.dispose()
}
for (const e of root.listExtensionsUsed())
  if (/variants|iridescence|transmission/.test(e.extensionName)) e.dispose()
for (const n of root.listNodes())
  if (/^Wheel(Front|Rear)[LR]$/.test(n.getName()))
    console.log(
      n.getName(),
      n
        .getTranslation()
        .map((x) => +x.toFixed(2))
        .join(','),
    )
await doc.transform(
  prune(),
  dedup(),
  weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: 0.6, error: 0.0006, lockBorder: true }),
  join({ keepNamed: false }),
  prune(),
  meshopt({ encoder: MeshoptEncoder, level: 'high' }),
)
let tris = 0
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3
await io.write(process.argv[3], doc)
console.log('meshes', root.listMeshes().length, 'tris', tris)
