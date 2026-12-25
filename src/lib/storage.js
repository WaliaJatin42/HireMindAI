import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getEnv, requireEnv } from "./env.js";

const LOCAL_PRIVATE_ROOT = path.join(process.cwd(), ".storage-private");
let client = null;

/**
 * Returns true when private S3 / Cloudflare R2 credentials are configured.
 */
export function isS3Configured() {
  const env = getEnv();
  return Boolean(env.STORAGE_BUCKET && env.STORAGE_ACCESS_KEY_ID && env.STORAGE_SECRET_ACCESS_KEY);
}

/**
 * S3-compatible object storage client (works with both AWS S3 and Cloudflare R2).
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

function resolveLocalPath(key) {
  const normalized = path.normalize(key).replace(/^(\.\.(\/|\\|$))+/, "");
  const target = path.resolve(LOCAL_PRIVATE_ROOT, normalized);
  if (!target.startsWith(LOCAL_PRIVATE_ROOT + path.sep)) {
    throw new Error("Invalid storage key path.");
  }
  return target;
}

function getPreviewSigningSecret() {
  return process.env.BETTER_AUTH_SECRET || process.env.STORAGE_SECRET_ACCESS_KEY || "hiremind-dev-preview-key";
}

/**
 * Uploads a private object to S3/R2 when configured, or to `.storage-private/`
 * outside `public/` during local development.
 */
export async function putStoredObject({ key, buffer, contentType }) {
  if (isS3Configured()) {
    await getStorageClient().send(
      new PutObjectCommand({
        Bucket: requireEnv("STORAGE_BUCKET"),
        Key: key,
        Body: buffer,
        ContentType: contentType,
      }),
    );
    return { provider: "s3", key };
  }

  const filePath = resolveLocalPath(key);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, buffer);
  return { provider: "local", key };
}

export async function readLocalStoredObject(key) {
  const filePath = resolveLocalPath(key);
  return fs.readFile(filePath);
}

/**
 * Reads a stored file's raw Buffer from either S3/R2 or local `.storage-private/`.
 */
export async function readStoredObjectBuffer({ key, provider = "local" }) {
  if (!key) return null;
  if (provider === "s3" && isS3Configured()) {
    const response = await getStorageClient().send(
      new GetObjectCommand({
        Bucket: requireEnv("STORAGE_BUCKET"),
        Key: key,
      }),
    );
    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  }
  return readLocalStoredObject(key);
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

/**
 * Creates a short-lived HMAC-signed preview token for private local files.
 */
export function createPreviewToken(
  { key, organizationId, mimeType, fileName, expiresInSeconds = 300 },
  secret = getPreviewSigningSecret(),
) {
  const payload = {
    key,
    organizationId,
    mimeType,
    fileName,
    exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

/**
 * Verifies an HMAC-signed preview token and checks expiry using timing-safe comparison.
 */
export function verifyPreviewToken(token, secret = getPreviewSigningSecret()) {
  if (!token || typeof token !== "string" || !token.includes(".")) {
    return null;
  }
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) {
    return null;
  }
  const expected = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

/**
 * Returns a short-lived resume/document preview URL (S3/R2 presigned or HMAC route).
 */
export async function createPreviewUrl(fileRecord, expiresInSeconds = 300) {
  if (fileRecord.storageProvider === "s3" && isS3Configured()) {
    return createSignedDownloadUrl(fileRecord.storageKey, expiresInSeconds);
  }
  const token = createPreviewToken({
    key: fileRecord.storageKey,
    organizationId: fileRecord.organizationId,
    mimeType: fileRecord.mimeType,
    fileName: fileRecord.originalFileName,
    expiresInSeconds,
  });
  return `/api/files/${encodeURIComponent(token)}`;
}

export async function deleteStoredObject(key) {
  const command = new DeleteObjectCommand({
    Bucket: requireEnv("STORAGE_BUCKET"),
    Key: key,
  });
  await getStorageClient().send(command);
}

/**
 * Safely deletes a private file from either S3/R2 or `.storage-private/`.
 * Never throws ENOENT if the object was already removed during cleanup.
 */
export async function deleteStoredObjectSafe({ key, provider = "s3" }) {
  if (!key) return;
  if (provider === "s3" && isS3Configured()) {
    try {
      await deleteStoredObject(key);
    } catch (err) {
      if (err?.$metadata?.httpStatusCode !== 404) {
        throw err;
      }
    }
    return;
  }

  try {
    await fs.unlink(resolveLocalPath(key));
  } catch (err) {
    if (err?.code !== "ENOENT") {
      throw err;
    }
  }
}
