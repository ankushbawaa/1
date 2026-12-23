import { GoogleAuthProvider, signInWithPopup, User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { InvoiceRecord } from '../types';
import { generateInvoicePdfBlob } from './invoicePdf';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
];

// In-memory token cache (never stored in localStorage or sessionStorage per Workspace security rules)
let cachedAccessToken: string | null = null;

export function getCachedAccessToken(): string | null {
  return cachedAccessToken;
}

export function setCachedAccessToken(token: string | null): void {
  cachedAccessToken = token;
}

export async function connectGoogleWorkspace(): Promise<{ user: User; accessToken: string }> {
  // Ensure provider requests full required scopes
  WORKSPACE_SCOPES.forEach((scope) => {
    try {
      googleProvider.addScope(scope);
    } catch {
      // Ignore if already added
    }
  });

  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken;
  if (!token) {
    throw new Error('No Google Workspace access token received. Please grant required permissions.');
  }
  cachedAccessToken = token;
  return { user: result.user, accessToken: token };
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  thumbnailLink?: string;
  iconLink?: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  parents?: string[];
}

export interface GmailProfile {
  emailAddress: string;
  messagesTotal: number;
  threadsTotal: number;
  historyId: string;
}

export interface GmailMessageHeader {
  name: string;
  value: string;
}

export interface GmailMessageItem {
  id: string;
  threadId: string;
  snippet?: string;
  subject?: string;
  from?: string;
  to?: string;
  date?: string;
  isUnread?: boolean;
}

export interface GmailMessageDetail extends GmailMessageItem {
  bodyText?: string;
  bodyHtml?: string;
}

// Base64URL encoder that correctly handles multi-byte UTF-8 strings
function base64UrlEncode(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input: string): string {
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

// ==================== GOOGLE DRIVE API ====================

export async function listDriveFiles(
  token: string,
  options?: { query?: string; folderId?: string; pageSize?: number }
): Promise<DriveFile[]> {
  const pageSize = options?.pageSize || 30;
  const queryParts: string[] = ['trashed = false'];

  if (options?.folderId) {
    queryParts.push(`'${options.folderId.replace(/'/g, "\\'")}' in parents`);
  }
  if (options?.query && options.query.trim()) {
    const cleanQ = options.query.trim().replace(/'/g, "\\'");
    queryParts.push(`name contains '${cleanQ}'`);
  }

  const qParam = encodeURIComponent(queryParts.join(' and '));
  const fields = encodeURIComponent(
    'files(id, name, mimeType, webViewLink, thumbnailLink, iconLink, size, createdTime, modifiedTime, parents)'
  );
  const url = `https://www.googleapis.com/drive/v3/files?q=${qParam}&fields=${fields}&pageSize=${pageSize}&orderBy=modifiedTime desc`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    if (res.status === 401) {
      cachedAccessToken = null;
      throw new Error('Google Workspace session expired. Please reconnect.');
    }
    const errText = await res.text();
    throw new Error(`Google Drive API error (${res.status}): ${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as { files?: DriveFile[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function getOrCreateBawaFolder(
  token: string,
  folderName = 'Bawa & Co. — Invoices'
): Promise<string> {
  const cleanName = folderName.replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `mimeType = 'application/vnd.google-apps.folder' and name = '${cleanName}' and trashed = false`
  );
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.ok) {
    const data = (await res.json()) as { files?: Array<{ id: string }> };
    if (data.files && data.files.length > 0) {
      return data.files[0].id;
    }
  }

  // Create folder if not found
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (!createRes.ok) {
    throw new Error('Failed to create folder in Google Drive.');
  }

  const folder = (await createRes.json()) as { id: string };
  return folder.id;
}

export async function uploadFileToDrive(
  token: string,
  params: {
    name: string;
    mimeType: string;
    blob: Blob;
    folderId?: string;
  }
): Promise<DriveFile> {
  const metadata: Record<string, unknown> = {
    name: params.name,
    mimeType: params.mimeType,
  };
  if (params.folderId) {
    metadata.parents = [params.folderId];
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', params.blob);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,size,createdTime',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Drive upload failed (${res.status}): ${errText.slice(0, 160)}`);
  }

  return (await res.json()) as DriveFile;
}

export async function uploadInvoicePdfToDrive(
  token: string,
  invoice: InvoiceRecord
): Promise<DriveFile> {
  const blob = await generateInvoicePdfBlob(invoice);
  const folderId = await getOrCreateBawaFolder(token, 'Bawa & Co. — Invoices');
  const safeNum = invoice.invoiceNumber.replace(/[^a-zA-Z0-9\-_]/g, '_');
  const name = `BawaAndCo-Invoice-${safeNum}.pdf`;

  return uploadFileToDrive(token, {
    name,
    mimeType: 'application/pdf',
    blob,
    folderId,
  });
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok && res.status !== 404) {
    const err = await res.text();
    throw new Error(`Failed to delete file from Google Drive: ${err.slice(0, 160)}`);
  }
}

// ==================== GMAIL API ====================

export async function getGmailProfile(token: string): Promise<GmailProfile> {
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    if (res.status === 401) {
      cachedAccessToken = null;
      throw new Error('Google Workspace session expired. Please reconnect.');
    }
    throw new Error('Failed to load Gmail profile.');
  }
  return (await res.json()) as GmailProfile;
}

export async function listGmailMessages(
  token: string,
  queryStr = '',
  maxResults = 25
): Promise<GmailMessageItem[]> {
  const params = new URLSearchParams({
    maxResults: String(maxResults),
  });
  if (queryStr.trim()) {
    params.set('q', queryStr.trim());
  }

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  if (!listRes.ok) {
    if (listRes.status === 401) {
      cachedAccessToken = null;
      throw new Error('Google Workspace session expired. Please reconnect.');
    }
    return [];
  }

  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };

  const rawMessages = listData.messages || [];
  if (rawMessages.length === 0) return [];

  // Fetch metadata headers in parallel for top 20 messages
  const items: (GmailMessageItem | null)[] = await Promise.all(
    rawMessages.slice(0, 20).map(async (msg) => {
      try {
        const detailRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msg.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!detailRes.ok) return null;
        const detailData = (await detailRes.json()) as {
          id: string;
          threadId: string;
          snippet?: string;
          labelIds?: string[];
          payload?: { headers?: GmailMessageHeader[] };
        };

        const headers = detailData.payload?.headers || [];
        const findHeader = (name: string) =>
          headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

        return {
          id: detailData.id,
          threadId: detailData.threadId,
          snippet: detailData.snippet || '',
          subject: findHeader('Subject') || '(No Subject)',
          from: findHeader('From') || '',
          to: findHeader('To') || '',
          date: findHeader('Date') || '',
          isUnread: Boolean(detailData.labelIds?.includes('UNREAD')),
        };
      } catch {
        return null;
      }
    })
  );

  return items.filter((m): m is GmailMessageItem => m !== null);
}

export async function getGmailMessageDetail(
  token: string,
  messageId: string
): Promise<GmailMessageDetail> {
  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) {
    throw new Error('Could not load email message details.');
  }

  interface GmailPart {
    mimeType?: string;
    body?: { data?: string };
    parts?: GmailPart[];
  }

  const data = (await res.json()) as {
    id: string;
    threadId: string;
    snippet?: string;
    payload?: {
      mimeType?: string;
      headers?: GmailMessageHeader[];
      body?: { data?: string };
      parts?: GmailPart[];
    };
  };

  const headers = data.payload?.headers || [];
  const findHeader = (name: string) =>
    headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

  let bodyText = '';
  let bodyHtml = '';

  const extractBody = (part: GmailPart | undefined) => {
    if (!part) return;
    if (part.mimeType === 'text/plain' && part.body?.data && !bodyText) {
      try {
        bodyText = base64UrlDecode(part.body.data);
      } catch {
        // Ignore decode error
      }
    }
    if (part.mimeType === 'text/html' && part.body?.data && !bodyHtml) {
      try {
        bodyHtml = base64UrlDecode(part.body.data);
      } catch {
        // Ignore decode error
      }
    }
    if (Array.isArray(part.parts)) {
      part.parts.forEach(extractBody);
    }
  };

  extractBody(data.payload as GmailPart);
  if (!bodyText && !bodyHtml && data.payload?.body?.data) {
    try {
      bodyText = base64UrlDecode(data.payload.body.data);
    } catch {
      bodyText = data.snippet || '';
    }
  }

  return {
    id: data.id,
    threadId: data.threadId,
    snippet: data.snippet || '',
    subject: findHeader('Subject') || '(No Subject)',
    from: findHeader('From') || '',
    to: findHeader('To') || '',
    date: findHeader('Date') || '',
    bodyText: bodyText || data.snippet || '',
    bodyHtml: bodyHtml || undefined,
  };
}

export async function sendGmailMessage(
  token: string,
  options: {
    to: string;
    subject: string;
    bodyText: string;
    htmlBody?: string;
    threadId?: string;
  }
): Promise<{ id: string; threadId: string }> {
  const boundary = `bawa_bound_${Date.now()}`;
  const lines: string[] = [
    `To: ${options.to}`,
    `Subject: =?utf-8?B?${btoa(unescape(encodeURIComponent(options.subject)))}?=`,
    'MIME-Version: 1.0',
  ];

  if (options.threadId) {
    lines.push(`In-Reply-To: ${options.threadId}`);
    lines.push(`References: ${options.threadId}`);
  }

  if (options.htmlBody) {
    lines.push(`Content-Type: multipart/alternative; boundary="${boundary}"`, '');
    lines.push(`--${boundary}`);
    lines.push('Content-Type: text/plain; charset=UTF-8', '');
    lines.push(options.bodyText, '');
    lines.push(`--${boundary}`);
    lines.push('Content-Type: text/html; charset=UTF-8', '');
    lines.push(options.htmlBody, '');
    lines.push(`--${boundary}--`);
  } else {
    lines.push('Content-Type: text/plain; charset=UTF-8', '');
    lines.push(options.bodyText);
  }

  const rawRfc2822 = lines.join('\r\n');
  const encodedRaw = base64UrlEncode(rawRfc2822);

  const payload: Record<string, unknown> = { raw: encodedRaw };
  if (options.threadId) payload.threadId = options.threadId;

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to send email via Gmail (${res.status}): ${errText.slice(0, 160)}`);
  }

  return (await res.json()) as { id: string; threadId: string };
}

export async function trashGmailMessage(token: string, messageId: string): Promise<void> {
  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Failed to move email to trash: ${err.slice(0, 160)}`);
  }
}
