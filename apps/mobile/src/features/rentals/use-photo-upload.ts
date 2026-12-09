import { api } from '@bumerang/backend/convex/_generated/api';
import type { Id } from '@bumerang/backend/convex/_generated/dataModel';
import { useConvex } from 'convex/react';
import { useCallback } from 'react';

import type { CapturedPhoto } from '@/features/rentals/use-photo-capture';
import {
  isClientConnected,
  OfflineMutationError,
  useGuardedMutation,
} from '@/lib/connection-gate';

/** Error thrown when Convex file storage rejects an uploaded return photo. */
export class PhotoUploadError extends Error {
  constructor(message = 'Slanje fotografije nije uspelo.') {
    super(message);
    this.name = 'PhotoUploadError';
  }
}

/**
 * Sequentially uploads captured JPEG photos to Convex storage with connectivity
 * checks before each file and progress callbacks as each upload finishes.
 */
export function usePhotoUpload(): (
  photos: readonly CapturedPhoto[],
  onProgress?: (done: number) => void,
) => Promise<Id<'_storage'>[]> {
  const convex = useConvex();
  const generatePhotoUploadUrl = useGuardedMutation(api.rentals.generatePhotoUploadUrl);

  return useCallback(
    async (
      photos: readonly CapturedPhoto[],
      onProgress?: (done: number) => void,
    ): Promise<Id<'_storage'>[]> => {
      const storageIds: Id<'_storage'>[] = [];

      for (let i = 0; i < photos.length; i += 1) {
        if (!isClientConnected(convex)) {
          throw new OfflineMutationError();
        }

        const uploadUrl = await generatePhotoUploadUrl({});

        let blob: Blob;
        try {
          blob = await (await fetch(photos[i].uri)).blob();
        } catch {
          throw new PhotoUploadError();
        }

        let response: Response;
        try {
          response = await fetch(uploadUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'image/jpeg',
            },
            body: blob,
          });
        } catch {
          throw new OfflineMutationError();
        }

        if (!response.ok) {
          throw new PhotoUploadError();
        }

        let payload: { storageId?: Id<'_storage'> };
        try {
          payload = (await response.json()) as { storageId?: Id<'_storage'> };
        } catch {
          throw new PhotoUploadError();
        }

        if (!payload.storageId) {
          throw new PhotoUploadError();
        }

        storageIds.push(payload.storageId);
        onProgress?.(i + 1);
      }

      return storageIds;
    },
    [convex, generatePhotoUploadUrl],
  );
}
