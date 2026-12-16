import { recognizeText } from 'expo-ocr-kit';

export async function readSellerIdText(uri: string): Promise<string> {
  const result = await recognizeText(uri);
  return result.text ?? '';
}