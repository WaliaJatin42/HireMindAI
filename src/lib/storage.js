import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getEnv, requireEnv } from "@/lib/env";

let client = null;

/**
 * S3-compatible object storage client. Works with both AWS S3 and Cloudflare R2
 * (set STORAGE_ENDPOINT for R2, leave empty for standard AWS S3).
 */
export function getStorageClient() {
  if (!client) {
    const env = getEnv();
    client = new S3Client({
      region: env.STORAGE_REGION,
      ...(env.STORAGE_ENDPOINT ? { endpoint: env.STORAGE_ENDPOINT } : {}),
      credentials: {
        accessKeyId: requireEnv("STORAGE_ACCESS_KEY_ID"),
        secretAccessKey: requireEnv("STORAGE_SECRET_ACCESS_KEY"),
      },
    });
  }
  return client;
}

export async function createSignedUploadUrl(key, contentType, expiresInSeconds = 300) {
  const command = new PutObjectCommand({
    Bucket: requireEnv("STORAGE_BUCKET"),
    Key: key,
    ContentType: contentType,
  });
  return getSignedUrl(getStorageClient(), command, { expiresIn: expiresInSeconds });
}

export async function createSignedDownloadUrl(key, expiresInSeconds = 300) {
  const command = new GetObjectCommand({
    Bucket: requireEnv("STORAGE_BUCKET"),
    Key: key,
  });
  return getSignedUrl(getStorageClient(), command, { expiresIn: expiresInSeconds });
}

export async function deleteStoredObject(key) {
  const command = new DeleteObjectCommand({
    Bucket: requireEnv("STORAGE_BUCKET"),
    Key: key,
  });
  await getStorageClient().send(command);
}
