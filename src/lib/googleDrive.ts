export interface DriveFileResult {
  id: string;
  name: string;
  webViewLink: string;
}

export interface ResolvedDriveFolder {
  id: string;
  name: string;
  webViewLink: string;
  createdNew: boolean;
  fallbackUsed: boolean;
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

export const DEFAULT_APP_DRIVE_FOLDER_NAME = 'PANTAU BANJIR - Kab. Pasuruan';
export const DEFAULT_GDRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1GiusOlYZLjy7mwOXisogT3ywyqwEtrO5';

/**
 * Extracts a Google Drive folder ID from common Drive URL formats.
 */
export function extractDriveFolderId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch?.[1]) return folderMatch[1];
  try {
    const parsed = new URL(trimmed);
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) return idParam;
  } catch {
    return null;
  }
  return null;
}

function buildFolderWebLink(folderId: string): string {
  return `https://drive.google.com/drive/folders/${folderId}`;
}

function buildFileWebLink(fileId: string): string {
  return `https://drive.google.com/file/d/${fileId}/view`;
}

async function parseDriveErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as {
      error?: { message?: string; errors?: { reason?: string }[] };
    };
    const rawMsg = data?.error?.message || '';
    const reasons = (data?.error?.errors || []).map((e) => e.reason || '');
    const lower = rawMsg.toLowerCase();
    if (
      reasons.includes('accessNotConfigured') ||
      lower.includes('has not been used in project') ||
      lower.includes('is disabled')
    ) {
      return 'Google Drive API belum diaktifkan pada project Google Cloud. Aktifkan "Google Drive API" di Google Cloud Console lalu coba unggah kembali dalam beberapa menit.';
    }
    if (reasons.includes('insufficientFilePermissions') || reasons.includes('forbidden')) {
      return 'Akses ditolak oleh Google Drive. Pastikan izin folder dan login akun Google sudah benar.';
    }
    if (rawMsg) return rawMsg;
  } catch {
    // Ignore non-JSON error responses
  }
  return fallback;
}

/**
 * Finds an existing app-managed folder in Google Drive or creates a new one.
 * Works strictly within the least-privilege `drive.file` scope.
 */
export async function findOrCreateAppDriveFolder(
  accessToken: string,
  folderName: string = DEFAULT_APP_DRIVE_FOLDER_NAME,
): Promise<{ id: string; name: string; webViewLink: string; createdNew: boolean }> {
  const escapedName = folderName.replace(/'/g, "\\'");
  const query = encodeURIComponent(
    `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,webViewLink)&pageSize=5`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (searchRes.status === 401) {
    throw new DriveApiError('Sesi izin Google Drive berakhir. Silakan izinkan ulang.', 401);
  }
  if (!searchRes.ok) {
    throw new DriveApiError(
      await parseDriveErrorMessage(searchRes, 'Gagal mencari folder Google Drive.'),
      searchRes.status,
    );
  }

  const searchData = (await searchRes.json()) as {
    files?: { id: string; name: string; webViewLink?: string }[];
  };
  const existing = searchData.files?.[0];
  if (existing?.id) {
    return {
      id: existing.id,
      name: existing.name || folderName,
      webViewLink: existing.webViewLink || buildFolderWebLink(existing.id),
      createdNew: false,
    };
  }

  const createRes = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    },
  );

  if (createRes.status === 401) {
    throw new DriveApiError('Sesi izin Google Drive berakhir. Silakan izinkan ulang.', 401);
  }
  if (!createRes.ok) {
    throw new DriveApiError(
      await parseDriveErrorMessage(createRes, 'Gagal membuat folder baru di Google Drive.'),
      createRes.status,
    );
  }

  const created = (await createRes.json()) as { id: string; name?: string; webViewLink?: string };
  return {
    id: created.id,
    name: created.name || folderName,
    webViewLink: created.webViewLink || buildFolderWebLink(created.id),
    createdNew: true,
  };
}

/**
 * Resolves the target Drive folder: prefers the configured folder URL if it is
 * writable under `drive.file`, otherwise creates/reuses the app-managed folder.
 */
export async function resolveTargetDriveFolder(
  accessToken: string,
  configuredFolderUrl: string,
): Promise<ResolvedDriveFolder> {
  const configuredId = extractDriveFolderId(configuredFolderUrl);
  if (configuredId) {
    const metaRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        configuredId,
      )}?fields=id,name,mimeType,trashed,webViewLink`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (metaRes.status === 401) {
      throw new DriveApiError('Sesi izin Google Drive berakhir. Silakan izinkan ulang.', 401);
    }
    if (metaRes.ok) {
      const meta = (await metaRes.json()) as {
        id: string;
        name?: string;
        mimeType?: string;
        trashed?: boolean;
        webViewLink?: string;
      };
      if (
        !meta.trashed &&
        meta.mimeType === 'application/vnd.google-apps.folder'
      ) {
        return {
          id: meta.id,
          name: meta.name || DEFAULT_APP_DRIVE_FOLDER_NAME,
          webViewLink: meta.webViewLink || buildFolderWebLink(meta.id),
          createdNew: false,
          fallbackUsed: false,
        };
      }
    }
  }

  const appFolder = await findOrCreateAppDriveFolder(accessToken);
  return {
    ...appFolder,
    fallbackUsed: Boolean(configuredId),
  };
}

/**
 * Uploads a single photo File into a specific Google Drive folder using
 * Drive v3 multipart upload.
 */
export async function uploadPhotoToDrive(
  accessToken: string,
  file: File,
  folderId: string,
): Promise<DriveFileResult> {
  const metadata = {
    name: file.name,
    parents: [folderId],
    mimeType: file.type || 'image/jpeg',
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
  );
  form.append('file', file);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    },
  );

  if (res.status === 401) {
    throw new DriveApiError('Sesi izin Google Drive berakhir. Silakan izinkan ulang.', 401);
  }
  if (!res.ok) {
    throw new DriveApiError(
      await parseDriveErrorMessage(res, `Gagal mengunggah "${file.name}" ke Google Drive.`),
      res.status,
    );
  }

  const uploaded = (await res.json()) as { id: string; name?: string; webViewLink?: string };
  return {
    id: uploaded.id,
    name: uploaded.name || file.name,
    webViewLink: uploaded.webViewLink || buildFileWebLink(uploaded.id),
  };
}

/**
 * Converts a base64 image data URL into a File object for uploading existing
 * report thumbnails to Google Drive.
 */
export function dataUrlToImageFile(dataUrl: string, filename: string): File | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  const mimeType = match[1];
  const base64 = match[2];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return new File([blob], filename, { type: mimeType });
}
