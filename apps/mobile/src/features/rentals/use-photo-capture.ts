import { photoFileError } from '@bumerang/backend/convex/lib/validation';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useCallback } from 'react';

const MAX_IMAGE_DIMENSION = 1600;
const JPEG_COMPRESSION = 0.7;

export type CapturedPhoto = {
  uri: string;
  width: number;
  height: number;
  size: number;
};

export type PhotoCaptureResult =
  | { status: 'ok'; photo: CapturedPhoto }
  | { status: 'cancelled' }
  | { status: 'denied' }
  | { status: 'invalid'; message: string };

async function processPickerResult(
  result: ImagePicker.ImagePickerResult,
): Promise<PhotoCaptureResult> {
  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { status: 'cancelled' };
  }

  const asset = result.assets[0];
  const context = ImageManipulator.manipulate(asset.uri, {
    maxWidth: MAX_IMAGE_DIMENSION,
    maxHeight: MAX_IMAGE_DIMENSION,
  });

  let rendered: Awaited<ReturnType<typeof context.renderAsync>> | undefined;
  try {
    rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      compress: JPEG_COMPRESSION,
      format: SaveFormat.JPEG,
    });
    const blob = await (await fetch(saved.uri)).blob();
    const size = blob.size;
    const error = photoFileError({ type: 'image/jpeg', size });
    if (error !== null) {
      return { status: 'invalid', message: error };
    }

    return {
      status: 'ok',
      photo: {
        uri: saved.uri,
        width: saved.width,
        height: saved.height,
        size,
      },
    };
  } finally {
    rendered?.release();
    context.release();
  }
}

/**
 * Provides camera capture and photo-library selection, normalizing each image
 * to at most 1600 px on the longer side at 0.7 JPEG quality and validating size.
 */
export function usePhotoCapture(): {
  takePhoto: () => Promise<PhotoCaptureResult>;
  pickFromLibrary: () => Promise<PhotoCaptureResult>;
} {
  const takePhoto = useCallback(async (): Promise<PhotoCaptureResult> => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      return { status: 'denied' };
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
    });
    return await processPickerResult(result);
  }, []);

  const pickFromLibrary = useCallback(async (): Promise<PhotoCaptureResult> => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
    });
    return await processPickerResult(result);
  }, []);

  return { takePhoto, pickFromLibrary };
}
