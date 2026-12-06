import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { equipmentPhotoFileError } from "./validation";

/** Deletes a stored file from `_storage` if its metadata row still exists. */
export async function deleteStorageIfExists(
  ctx: MutationCtx,
  storageId: Id<"_storage">,
): Promise<void> {
  const existing = await ctx.db.system.get("_storage", storageId);
  if (existing !== null) {
    await ctx.storage.delete(storageId);
  }
}

/**
 * Validates an uploaded equipment photo in `_storage` (JPG/PNG, <= 5 MB).
 * Deletes the stored blob on MIME/size failure and returns a Serbian error message.
 */
export async function validateEquipmentPhotoStorage(
  ctx: MutationCtx,
  storageId: Id<"_storage">,
): Promise<string | null> {
  const metadata = await ctx.db.system.get("_storage", storageId);
  if (metadata === null) {
    return "Fotografija nije pronađena. Pošalji je ponovo.";
  }

  const error = equipmentPhotoFileError({
    type: metadata.contentType,
    size: metadata.size,
  });
  if (error !== null) {
    await ctx.storage.delete(storageId);
    return error;
  }

  return null;
}
