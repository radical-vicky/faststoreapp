import { Platform } from 'react-native';
import type { ImagePickerAsset } from 'expo-image-picker';

export type CloudinaryUploadResult = {
  url: string;
  publicId: string;
  resourceType: 'image' | 'video';
  format?: string;
};

const CLOUD_NAME = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
const UPLOAD_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

export async function uploadToCloudinary(
  asset: ImagePickerAsset
): Promise<CloudinaryUploadResult> {
  if (!CLOUD_NAME || !UPLOAD_PRESET) {
    throw new Error(
      'Cloudinary is not configured. Check your Cloudinary environment variables.'
    );
  }

  const resourceType = asset.type === 'video' ? 'video' : 'image';
  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${resourceType}/upload`;

  const formData = new FormData();

  formData.append('upload_preset', UPLOAD_PRESET);

  if (Platform.OS === 'web') {
    const response = await fetch(asset.uri);
    const blob = await response.blob();

    const extension = resourceType === 'video' ? 'mp4' : 'jpg';

    formData.append(
      'file',
      blob,
      asset.fileName || `fast-store-${Date.now()}.${extension}`
    );
  } else {
    formData.append(
      'file',
      {
        uri: asset.uri,
        name:
          asset.fileName ||
          `fast-store-${Date.now()}.${resourceType === 'video' ? 'mp4' : 'jpg'}`,
        type:
          asset.mimeType ||
          (resourceType === 'video' ? 'video/mp4' : 'image/jpeg'),
      } as unknown as Blob
    );
  }

  const uploadResponse = await fetch(endpoint, {
    method: 'POST',
    body: formData,
  });

  const result = await uploadResponse.json();

  if (!uploadResponse.ok) {
    throw new Error(
      result?.error?.message || 'Unable to upload your media. Please try again.'
    );
  }

  if (!result.secure_url || !result.public_id) {
    throw new Error('Cloudinary returned an invalid upload response.');
  }

  return {
    url: result.secure_url,
    publicId: result.public_id,
    resourceType,
    format: result.format,
  };
}
