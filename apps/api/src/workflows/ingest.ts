import { Material } from '../models/index.js';

/** Phase 1 stub: real pipeline lands in Phase 2. */
export async function ingestMaterial(materialId: string, _opts: { skipDuplicateCheck?: boolean } = {}) {
  await Material.updateOne({ _id: materialId }, { status: 'pending_review' });
  return { materialId, status: 'pending_review' };
}
