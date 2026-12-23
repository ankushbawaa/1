import { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDrive,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  connectGoogleWorkspace,
  deleteDriveFile,
  DriveFile,
  getCachedAccessToken,
  getGmailMessageDetail,
  getGmailProfile,
  GmailMessageDetail,
  GmailMessageItem,
  GmailProfile,
  listDriveFiles,
  listGmailMessages,
  sendGmailMessage,
  setCachedAccessToken,
  trashGmailMessage,
  uploadFileToDrive,
  uploadInvoicePdfToDrive,
} from '../lib/workspace';
import { InvoiceRecord, OrderRecord } from '../types';

interface WorkspaceManagerProps {
  user: User | null;
  orders: OrderRecord[];
  invoices: InvoiceRecord[];
  onSignIn: () => void;
}

type WorkspaceSubTab = 'drive' | 'gmail';

export function WorkspaceManager({
  user,
  orders,
  invoices,
  onSignIn,
}: WorkspaceManagerProps) {
  const [token, setToken] = useState<string | null>(() => getCachedAccessToken());
  const [subTab, setSubTab] = useState<WorkspaceSubTab>('drive');
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState('');

  // Drive state
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveQuery, setDriveQuery] = useState('');
  const [driveNotice, setDriveNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [backingUpInvoices, setBackingUpInvoices] = useState(false);
  const [backupProgress, setBackupProgress] = useState<{ done: number; total: number } | null>(null);

  // Drive deletion confirmation state (MANDATORY explicit confirmation)
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<DriveFile | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Gmail state
  const [gmailProfile, setGmailProfile] = useState<GmailProfile | null>(null);
  const [gmailMessages, setGmailMessages] = useState<GmailMessageItem[]>([]);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailQuery, setGmailQuery] = useState('');
  const [selectedMessage, setSelectedMessage] = useState<GmailMessageDetail | null>(null);
  const [loadingMessageDetail, setLoadingMessageDetail] = useState(false);
  const [gmailNotice, setGmailNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  // Gmail trash confirmation state (MANDATORY explicit confirmation)
  const [confirmTrashMsg, setConfirmTrashMsg] = useState<GmailMessageItem | null>(null);
  const [trashBusy, setTrashBusy] = useState(false);

  // Gmail compose state & confirmation modal
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeSelectedOrder, setComposeSelectedOrder] = useState<string>('');
  const [showSendConfirmation, setShowSendConfirmation] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  const handleConnect = async () => {
    setConnecting(true);
    setConnectError('');
    try {
      const { accessToken } = await connectGoogleWorkspace();
      setToken(accessToken);
    } catch (err) {
      setConnectError(
        err instanceof Error
          ? err.message
          : 'Unable to connect Google Workspace. Please allow popups and approve requested scopes.'
      );
    } finally {
      setConnecting(false);
    }
  };

  // Load Drive files whenever token is active and subTab is drive
  const loadDrive = async (activeToken = token) => {
    if (!activeToken) return;
    setDriveLoading(true);
    setDriveNotice(null);
    try {
      const files = await listDriveFiles(activeToken, { query: driveQuery });
      setDriveFiles(files);
    } catch (err) {
      setDriveNotice({
        text: err instanceof Error ? err.message : 'Could not list Google Drive files.',
        isError: true,
      });
      if (err instanceof Error && err.message.includes('expired')) {
        setToken(null);
        setCachedAccessToken(null);
      }
    } finally {
      setDriveLoading(false);
    }
  };

  // Load Gmail messages and profile whenever token is active and subTab is gmail
  const loadGmail = async (activeToken = token) => {
    if (!activeToken) return;
    setGmailLoading(true);
    setGmailNotice(null);
    try {
      const [prof, msgs] = await Promise.all([
        getGmailProfile(activeToken).catch(() => null),
        listGmailMessages(activeToken, gmailQuery),
      ]);
      if (prof) setGmailProfile(prof);
      setGmailMessages(msgs);
    } catch (err) {
      setGmailNotice({
        text: err instanceof Error ? err.message : 'Could not list Gmail messages.',
        isError: true,
      });
      if (err instanceof Error && err.message.includes('expired')) {
        setToken(null);
        setCachedAccessToken(null);
      }
    } finally {
      setGmailLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    if (subTab === 'drive') {
      void loadDrive(token);
    } else {
      void loadGmail(token);
    }
  }, [token, subTab]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file || !token) return;
    setUploadingDrive(true);
    setDriveNotice(null);
    try {
      const uploaded = await uploadFileToDrive(token, {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        blob: file,
      });
      setDriveFiles((prev) => [uploaded, ...prev]);
      setDriveNotice({
        text: `Uploaded "${file.name}" to Google Drive successfully.`,
      });
    } catch (err) {
      setDriveNotice({
        text: err instanceof Error ? err.message : 'Failed to upload file to Google Drive.',
        isError: true,
      });
    } finally {
      setUploadingDrive(false);
    }
  };

  const handleBackupInvoicesToDrive = async () => {
    if (!token || invoices.length === 0) return;
    setBackingUpInvoices(true);
    setDriveNotice(null);
    setBackupProgress({ done: 0, total: invoices.length });

    let count = 0;
    try {
      for (const inv of invoices) {
        await uploadInvoicePdfToDrive(token, inv);
        count += 1;
        setBackupProgress({ done: count, total: invoices.length });
      }
      setDriveNotice({
        text: `Saved ${count} invoice ${count === 1 ? 'PDF' : 'PDFs'} to the "Bawa & Co. — Invoices" folder in Google Drive.`,
      });
      await loadDrive(token);
    } catch (err) {
      setDriveNotice({
        text: `Archived ${count} of ${invoices.length} invoices. Error: ${
          err instanceof Error ? err.message : 'Upload halted'
        }`,
        isError: true,
      });
    } finally {
      setBackingUpInvoices(false);
      setBackupProgress(null);
    }
  };

  const handleExecuteDeleteFile = async () => {
    if (!confirmDeleteFile || !token) return;
    setDeleteBusy(true);
    try {
      await deleteDriveFile(token, confirmDeleteFile.id);
      setDriveFiles((prev) => prev.filter((f) => f.id !== confirmDeleteFile.id));
      setDriveNotice({ text: `Deleted "${confirmDeleteFile.name}" from Google Drive.` });
      setConfirmDeleteFile(null);
    } catch (err) {
      setDriveNotice({
        text: err instanceof Error ? err.message : 'Could not delete file from Google Drive.',
        isError: true,
      });
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleOpenMessage = async (msg: GmailMessageItem) => {
    if (!token) return;
    setLoadingMessageDetail(true);
    setGmailNotice(null);
    try {
      const detail = await getGmailMessageDetail(token, msg.id);
      setSelectedMessage(detail);
    } catch (err) {
      setGmailNotice({
        text: err instanceof Error ? err.message : 'Could not read message.',
        isError: true,
      });
    } finally {
      setLoadingMessageDetail(false);
    }
  };

  const handleExecuteTrashMessage = async () => {
    if (!confirmTrashMsg || !token) return;
    setTrashBusy(true);
    try {
      await trashGmailMessage(token, confirmTrashMsg.id);
      setGmailMessages((prev) => prev.filter((m) => m.id !== confirmTrashMsg.id));
      if (selectedMessage?.id === confirmTrashMsg.id) {
        setSelectedMessage(null);
      }
      setGmailNotice({ text: 'Message moved to Gmail Trash.' });
      setConfirmTrashMsg(null);
    } catch (err) {
      setGmailNotice({
        text: err instanceof Error ? err.message : 'Failed to move email to trash.',
        isError: true,
      });
    } finally {
      setTrashBusy(false);
    }
  };

  const handleSelectOrderForEmail = (orderNum: string) => {
    setComposeSelectedOrder(orderNum);
    const order = orders.find((o) => o.orderNumber === orderNum);
    if (!order) return;
    if (order.customerEmail) setComposeTo(order.customerEmail);
    setComposeSubject(`Bawa & Co. — Update for Order ${order.orderNumber}`);
    setComposeBody(
      `Dear ${order.customerName},\n\n` +
        `Thank you for collecting with Bawa & Co. Maison Aurelle.\n` +
        `Regarding your order ${order.orderNumber} (${order.status.replace(/_/g, ' ')}):\n\n` +
        (order.awbNumber ? `Your courier AWB number is ${order.awbNumber}${order.courierName ? ` via ${order.courierName}` : ''}.\n\n` : '') +
        `If you need assistance with fitting or care, please reply directly to this email.\n\n` +
        `Warm regards,\n` +
        `Ankush Kumar Bawa\n` +
        `Bawa & Co. — Maison Aurelle`
    );
  };

  const handleExecuteSendEmail = async () => {
    if (!token) return;
    const cleanTo = composeTo.trim();
    const cleanSubject = composeSubject.trim();
    const cleanBody = composeBody.trim();
    if (!cleanTo || !cleanSubject || !cleanBody) return;

    setSendingEmail(true);
    setGmailNotice(null);
    try {
      await sendGmailMessage(token, {
        to: cleanTo,
        subject: cleanSubject,
        bodyText: cleanBody,
        htmlBody: `<div style="font-family:Georgia,serif;color:#141311;line-height:1.6;padding:16px;">${cleanBody.replace(/\n/g, '<br/>')}</div>`,
      });
      setGmailNotice({ text: `Email sent via Gmail to ${cleanTo}.` });
      setComposeOpen(false);
      setShowSendConfirmation(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      setComposeSelectedOrder('');
      await loadGmail(token);
    } catch (err) {
      setGmailNotice({
        text: err instanceof Error ? err.message : 'Failed to send email via Gmail.',
        isError: true,
      });
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Workspace Header & Status */}
      <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] uppercase tracking-[0.16em] text-[#8A6D3B] font-medium">
                Google Workspace Suite
              </span>
              {token && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2B5D3A] border border-[#B8D8C2] bg-[#F3FAF5] px-2 py-0.5">
                  <CheckCircle2 className="w-3 h-3" />
                  Active Session
                </span>
              )}
            </div>
            <h3 className="font-serif text-2xl text-[#141311] mt-1">
              Google Drive &amp; Gmail
            </h3>
            <p className="text-xs text-[#5A554E] mt-1 leading-relaxed max-w-xl">
              Archive customer GST invoices directly to Google Drive, manage studio photo assets, and communicate with collectors through your official Gmail account.
            </p>
          </div>

          {!token ? (
            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleConnect()}
              className="px-5 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.06em] font-medium hover:bg-[#262420] transition-colors whitespace-nowrap self-start disabled:opacity-60"
            >
              {connecting ? 'Connecting…' : 'Connect Google Workspace'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleConnect()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#DDD8CF] text-xs text-[#5A554E] hover:text-[#141311] hover:bg-[#EFEDE7] whitespace-nowrap self-start"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Switch / Refresh Account
            </button>
          )}
        </div>

        {connectError && (
          <p className="text-xs text-[#8C2D2D] border border-[#E2B8B8] bg-[#FDF5F5] p-3">
            {connectError}
          </p>
        )}
      </div>

      {!token ? (
        <div className="border border-[#DDD8CF] bg-[#FFFFFF] p-8 sm:p-12 text-center space-y-4">
          <div className="flex items-center justify-center gap-3 text-[#8A6D3B]">
            <HardDrive className="w-7 h-7" />
            <span className="text-xl font-serif text-[#141311]">·</span>
            <Mail className="w-7 h-7" />
          </div>
          <h4 className="font-serif text-2xl text-[#141311]">
            Connect Google Workspace
          </h4>
          <p className="text-xs text-[#5A554E] max-w-md mx-auto leading-relaxed">
            Sign in with Google to grant permission to access your Google Drive (for invoice archiving and studio assets) and Gmail (for order notifications and client emails).
          </p>
          <div className="pt-2">
            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleConnect()}
              className="px-6 py-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors disabled:opacity-60"
            >
              {connecting ? 'Connecting to Google…' : 'Sign in with Google Workspace'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Sub-tab Navigation */}
          <div className="flex border-b border-[#DDD8CF] gap-6 bg-[#FFFFFF] px-4">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'drive'}
              onClick={() => setSubTab('drive')}
              className={`py-3 text-xs tracking-[0.06em] font-medium border-b-2 flex items-center gap-2 transition-colors ${
                subTab === 'drive'
                  ? 'border-[#141311] text-[#141311]'
                  : 'border-transparent text-[#5A554E] hover:text-[#141311]'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5 text-[#8A6D3B]" />
              Google Drive ({driveFiles.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'gmail'}
              onClick={() => setSubTab('gmail')}
              className={`py-3 text-xs tracking-[0.06em] font-medium border-b-2 flex items-center gap-2 transition-colors ${
                subTab === 'gmail'
                  ? 'border-[#141311] text-[#141311]'
                  : 'border-transparent text-[#5A554E] hover:text-[#141311]'
              }`}
            >
              <Mail className="w-3.5 h-3.5 text-[#8A6D3B]" />
              Gmail Inbox {gmailProfile?.emailAddress ? `(${gmailProfile.emailAddress})` : ''}
            </button>
          </div>

          {/* ==================== GOOGLE DRIVE SECTION ==================== */}
          {subTab === 'drive' && (
            <div className="space-y-5">
              {driveNotice && (
                <p
                  className={`text-xs p-3 border ${
                    driveNotice.isError
                      ? 'border-[#E2B8B8] bg-[#FDF5F5] text-[#8C2D2D]'
                      : 'border-[#B8D8C2] bg-[#F3FAF5] text-[#2B5D3A]'
                  }`}
                >
                  {driveNotice.text}
                </p>
              )}

              {/* Action Toolbar */}
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium cursor-pointer hover:bg-[#262420] transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingDrive ? 'Uploading…' : 'Upload File to Drive'}</span>
                    <input
                      type="file"
                      className="hidden"
                      disabled={uploadingDrive}
                      onChange={(e) => {
                        void handleFileUpload(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    disabled={backingUpInvoices || invoices.length === 0}
                    onClick={() => void handleBackupInvoicesToDrive()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#141311] text-xs font-medium text-[#141311] hover:bg-[#EFEDE7] transition-colors disabled:opacity-50"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#8A6D3B]" />
                    <span>
                      {backingUpInvoices
                        ? `Archiving (${backupProgress?.done}/${backupProgress?.total})…`
                        : `Archive All ${invoices.length} Invoices to Drive`}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#767067] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={driveQuery}
                      onChange={(e) => setDriveQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void loadDrive();
                      }}
                      placeholder="Search Drive files…"
                      className="pl-8 pr-3 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={driveLoading}
                    onClick={() => void loadDrive()}
                    aria-label="Refresh files"
                    className="p-1.5 border border-[#DDD8CF] hover:bg-[#EFEDE7]"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Drive File List */}
              {driveLoading ? (
                <p className="text-sm text-[#5A554E] py-12 text-center">
                  Loading Google Drive files…
                </p>
              ) : driveFiles.length === 0 ? (
                <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-8 text-center space-y-2">
                  <HardDrive className="w-6 h-6 mx-auto text-[#C8B99E]" />
                  <p className="font-serif text-lg text-[#141311]">No files found</p>
                  <p className="text-xs text-[#5A554E]">
                    Upload studio lookbook assets or click &quot;Archive All Invoices to Drive&quot; to save your PDFs.
                  </p>
                </div>
              ) : (
                <div className="border border-[#DDD8CF] bg-[#FFFFFF] divide-y divide-[#DDD8CF]">
                  {driveFiles.map((file) => (
                    <div
                      key={file.id}
                      className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileText className="w-4 h-4 text-[#8A6D3B] shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium text-[#141311] truncate">{file.name}</p>
                          <p className="text-[11px] text-[#5A554E] truncate">
                            {file.mimeType.replace('application/', '')}
                            {file.size ? ` · ${(Number(file.size) / 1024).toFixed(1)} KB` : ''}
                            {file.modifiedTime
                              ? ` · ${new Date(file.modifiedTime).toLocaleDateString('en-IN')}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {file.webViewLink && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#DDD8CF] text-[11px] text-[#141311] hover:bg-[#EFEDE7]"
                          >
                            Open in Drive
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          aria-label={`Delete ${file.name} from Google Drive`}
                          onClick={() => setConfirmDeleteFile(file)}
                          className="p-1.5 text-[#767067] hover:text-[#8C2D2D]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== GMAIL SECTION ==================== */}
          {subTab === 'gmail' && (
            <div className="space-y-5">
              {gmailNotice && (
                <p
                  className={`text-xs p-3 border ${
                    gmailNotice.isError
                      ? 'border-[#E2B8B8] bg-[#FDF5F5] text-[#8C2D2D]'
                      : 'border-[#B8D8C2] bg-[#F3FAF5] text-[#2B5D3A]'
                  }`}
                >
                  {gmailNotice.text}
                </p>
              )}

              {/* Gmail Action Toolbar */}
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setComposeOpen(true);
                    setSelectedMessage(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Compose Client Email
                </button>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#767067] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={gmailQuery}
                      onChange={(e) => setGmailQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void loadGmail();
                      }}
                      placeholder="Search Gmail messages…"
                      className="pl-8 pr-3 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={gmailLoading}
                    onClick={() => void loadGmail()}
                    aria-label="Refresh Gmail"
                    className="p-1.5 border border-[#DDD8CF] hover:bg-[#EFEDE7]"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${gmailLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Selected Message Viewer */}
              {selectedMessage && (
                <div className="border border-[#8A6D3B]/40 bg-[#FFFFFF] p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b border-[#DDD8CF] pb-3">
                    <div>
                      <h4 className="font-serif text-lg text-[#141311]">
                        {selectedMessage.subject}
                      </h4>
                      <p className="text-xs text-[#5A554E] mt-1">
                        From: <span className="text-[#141311]">{selectedMessage.from}</span> ·{' '}
                        {selectedMessage.date}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedMessage(null)}
                      className="text-xs text-[#5A554E] hover:text-[#141311]"
                    >
                      Close
                    </button>
                  </div>

                  <div className="text-xs text-[#141311] leading-relaxed max-h-72 overflow-y-auto whitespace-pre-wrap bg-[#F8F6F1] p-4 border border-[#DDD8CF]">
                    {selectedMessage.bodyText}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setComposeTo(selectedMessage.from || '');
                        const cleanSub = (selectedMessage.subject || '').replace(/^Re:\s*/i, '');
                        setComposeSubject(`Re: ${cleanSub}`);
                        setComposeBody(
                          `\n\n--- On ${selectedMessage.date || 'earlier'}, wrote:\n${selectedMessage.snippet || ''}`
                        );
                        setComposeOpen(true);
                      }}
                      className="px-3 py-1.5 bg-[#141311] text-[#F8F6F1] text-xs font-medium"
                    >
                      Reply via Gmail
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmTrashMsg(selectedMessage)}
                      className="px-3 py-1.5 border border-[#8C2D2D]/40 text-[#8C2D2D] text-xs font-medium hover:bg-[#FDF5F5]"
                    >
                      Move to Trash
                    </button>
                  </div>
                </div>
              )}

              {/* Message List */}
              {gmailLoading || loadingMessageDetail ? (
                <p className="text-sm text-[#5A554E] py-12 text-center">
                  Loading Gmail messages…
                </p>
              ) : gmailMessages.length === 0 ? (
                <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-8 text-center space-y-2">
                  <Mail className="w-6 h-6 mx-auto text-[#C8B99E]" />
                  <p className="font-serif text-lg text-[#141311]">No messages found</p>
                  <p className="text-xs text-[#5A554E]">
                    Your Gmail communications will appear here. Use &quot;Compose Client Email&quot; to send an email.
                  </p>
                </div>
              ) : (
                <div className="border border-[#DDD8CF] bg-[#FFFFFF] divide-y divide-[#DDD8CF]">
                  {gmailMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-[#F8F6F1] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => void handleOpenMessage(msg)}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="flex items-center gap-2">
                          {msg.isUnread && (
                            <span className="w-2 h-2 rounded-full bg-[#8A6D3B] shrink-0" />
                          )}
                          <p
                            className={`truncate ${
                              msg.isUnread ? 'font-medium text-[#141311]' : 'text-[#5A554E]'
                            }`}
                          >
                            {msg.from}
                          </p>
                          <span className="text-[11px] text-[#767067] shrink-0">· {msg.date}</span>
                        </div>
                        <p className="text-[#141311] font-medium truncate mt-0.5">{msg.subject}</p>
                        <p className="text-[#767067] truncate text-[11px]">{msg.snippet}</p>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleOpenMessage(msg)}
                          className="px-2 py-1 border border-[#DDD8CF] text-[11px] text-[#141311] hover:bg-[#EFEDE7]"
                        >
                          Read
                        </button>
                        <button
                          type="button"
                          aria-label="Trash message"
                          onClick={() => setConfirmTrashMsg(msg)}
                          className="p-1 text-[#767067] hover:text-[#8C2D2D]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== COMPOSE EMAIL MODAL ==================== */}
          {composeOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/60 p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Compose email via Gmail"
            >
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] w-full max-w-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-[#DDD8CF] pb-3">
                  <h4 className="font-serif text-xl text-[#141311]">
                    Compose Email via Gmail
                  </h4>
                  <button
                    type="button"
                    onClick={() => setComposeOpen(false)}
                    className="p-1 text-[#5A554E] hover:text-[#141311]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {orders.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-[#141311] mb-1">
                      Quick Order Template (optional)
                    </label>
                    <select
                      value={composeSelectedOrder}
                      onChange={(e) => handleSelectOrderForEmail(e.target.value)}
                      className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:outline-none"
                    >
                      <option value="">Select customer order to prefill…</option>
                      {orders.map((o) => (
                        <option key={o.id} value={o.orderNumber}>
                          {o.orderNumber} — {o.customerName} ({o.customerEmail || o.customerPhone})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#141311] mb-1">
                    To (Recipient Email)
                  </label>
                  <input
                    type="email"
                    required
                    value={composeTo}
                    onChange={(e) => setComposeTo(e.target.value)}
                    placeholder="client@example.com"
                    className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#141311] mb-1">
                    Subject
                  </label>
                  <input
                    type="text"
                    required
                    value={composeSubject}
                    onChange={(e) => setComposeSubject(e.target.value)}
                    placeholder="Bawa & Co. — Your Order Update"
                    className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#141311] mb-1">
                    Message Body
                  </label>
                  <textarea
                    rows={6}
                    required
                    value={composeBody}
                    onChange={(e) => setComposeBody(e.target.value)}
                    placeholder="Write your email here…"
                    className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:outline-none resize-none"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setComposeOpen(false)}
                    className="px-4 py-2 border border-[#DDD8CF] text-xs text-[#141311]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!composeTo.trim() || !composeSubject.trim() || !composeBody.trim()}
                    onClick={() => setShowSendConfirmation(true)}
                    className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Review &amp; Send
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== MANDATORY SEND EMAIL CONFIRMATION MODAL ==================== */}
          {showSendConfirmation && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/70 p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Confirm send email"
            >
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] w-full max-w-md p-6 space-y-4">
                <div className="flex items-center gap-2 text-[#8A6D3B]">
                  <Send className="w-5 h-5" />
                  <h4 className="font-serif text-lg text-[#141311]">
                    Confirm Email Dispatch
                  </h4>
                </div>
                <p className="text-xs text-[#5A554E] leading-relaxed">
                  Are you sure you want to send this email from your connected Gmail account?
                </p>
                <div className="bg-[#F8F6F1] border border-[#DDD8CF] p-3 text-xs space-y-1">
                  <p>
                    <strong className="text-[#141311]">To:</strong> {composeTo}
                  </p>
                  <p>
                    <strong className="text-[#141311]">Subject:</strong> {composeSubject}
                  </p>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={sendingEmail}
                    onClick={() => setShowSendConfirmation(false)}
                    className="px-4 py-2 border border-[#DDD8CF] text-xs text-[#141311]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={sendingEmail}
                    onClick={() => void handleExecuteSendEmail()}
                    className="px-5 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] disabled:opacity-60"
                  >
                    {sendingEmail ? 'Sending via Gmail…' : 'Confirm & Send Email'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== MANDATORY DELETE DRIVE FILE CONFIRMATION MODAL ==================== */}
          {confirmDeleteFile && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/70 p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Confirm file deletion from Google Drive"
            >
              <div className="bg-[#FFFFFF] border border-[#E2B8B8] w-full max-w-md p-6 space-y-4">
                <div className="flex items-center gap-2 text-[#8C2D2D]">
                  <AlertTriangle className="w-5 h-5" />
                  <h4 className="font-serif text-lg text-[#141311]">
                    Delete File from Google Drive?
                  </h4>
                </div>
                <p className="text-xs text-[#5A554E] leading-relaxed">
                  Are you sure you want to permanently delete{' '}
                  <strong className="text-[#141311]">{confirmDeleteFile.name}</strong> from
                  your Google Drive? This action cannot be undone.
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={() => setConfirmDeleteFile(null)}
                    className="px-4 py-2 border border-[#DDD8CF] text-xs text-[#141311]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={() => void handleExecuteDeleteFile()}
                    className="px-4 py-2 bg-[#8C2D2D] text-[#FFFFFF] text-xs font-medium hover:opacity-90 disabled:opacity-60"
                  >
                    {deleteBusy ? 'Deleting…' : 'Confirm Delete'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== MANDATORY TRASH GMAIL MESSAGE CONFIRMATION MODAL ==================== */}
          {confirmTrashMsg && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/70 p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Confirm move email to trash"
            >
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] w-full max-w-md p-6 space-y-4">
                <div className="flex items-center gap-2 text-[#8C2D2D]">
                  <Trash2 className="w-5 h-5" />
                  <h4 className="font-serif text-lg text-[#141311]">
                    Move Email to Trash?
                  </h4>
                </div>
                <p className="text-xs text-[#5A554E] leading-relaxed">
                  Are you sure you want to move this email to your Gmail Trash?
                </p>
                <div className="bg-[#F8F6F1] border border-[#DDD8CF] p-3 text-xs space-y-0.5">
                  <p className="font-medium text-[#141311] truncate">{confirmTrashMsg.subject}</p>
                  <p className="text-[#5A554E] truncate">From: {confirmTrashMsg.from}</p>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={trashBusy}
                    onClick={() => setConfirmTrashMsg(null)}
                    className="px-4 py-2 border border-[#DDD8CF] text-xs text-[#141311]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={trashBusy}
                    onClick={() => void handleExecuteTrashMessage()}
                    className="px-4 py-2 bg-[#8C2D2D] text-[#FFFFFF] text-xs font-medium hover:opacity-90 disabled:opacity-60"
                  >
                    {trashBusy ? 'Moving…' : 'Confirm Move to Trash'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
