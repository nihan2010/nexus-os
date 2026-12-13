import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { createWorker } from 'tesseract.js';
import { ScanText, Upload, Save, FolderPlus, Search, FileText } from 'lucide-react';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { logActivity, upsertRecord } from '@/lib/sync';
import { uploadAttachment } from '@/lib/storage';
import { formatDate, generateId, nowISO } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, Select, Textarea } from '@/components/ui/Primitives';
import type { Memory } from '@/types/nexus';
import { toast } from 'sonner';

export function SmartScannerPage() {
  const { user } = useAuth();
  const userId = user?.id || '';

  const projects = useLiveQuery(() => db.projects.where('user_id').equals(userId).toArray(), [userId]) || [];
  const attachments =
    useLiveQuery(() => db.attachments.where('user_id').equals(userId).toArray(), [userId]) || [];

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [docTitle, setDocTitle] = useState('');
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [processing, setProcessing] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState('');
  const [docSearch, setDocSearch] = useState('');

  const scannedDocs = attachments
    .filter((a) => Boolean(a.extracted_text))
    .filter(
      (a) =>
        !docSearch ||
        `${a.file_name} ${a.extracted_text || ''}`.toLowerCase().includes(docSearch.toLowerCase())
    );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setDocTitle(file.name.replace(/\.[^.]+$/, ''));
    if (file.type.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }
  };

  const runOCR = async () => {
    if (!selectedFile) return;
    if (selectedFile.type === 'application/pdf') {
      toast.info(
        'PDF selected. Client-side Tesseract OCR runs directly on images; for multi-page PDFs, convert a page to PNG/JPG or attach the PDF directly.'
      );
      return;
    }

    setProcessing(true);
    setOcrProgress(0);
    try {
      const worker = await createWorker('eng', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text') {
            setOcrProgress(Math.round(m.progress * 100));
          }
        },
      });
      const { data } = await worker.recognize(selectedFile);
      await worker.terminate();
      setExtractedText(data.text.trim());
      toast.success('OCR text extraction complete');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'OCR failed');
    } finally {
      setProcessing(false);
    }
  };

  const saveAsMemory = async () => {
    if (!user || !extractedText.trim()) return;
    const now = nowISO();
    const mem: Memory = {
      id: generateId(),
      user_id: user.id,
      title: docTitle.trim() || 'Scanned Document',
      content: extractedText,
      memory_type: selectedFile?.type === 'application/pdf' ? 'pdf' : 'document',
      category: 'Scanned',
      tags: ['ocr', 'scanner'],
      is_pinned: false,
      is_archived: false,
      metadata: {},
      created_at: now,
      updated_at: now,
    };
    await upsertRecord('memories', mem);
    if (selectedFile) {
      await uploadAttachment({
        file: selectedFile,
        userId: user.id,
        bucket: 'document-files',
        entityType: 'memory',
        entityId: mem.id,
        extractedText,
      });
    }
    await logActivity(user.id, 'scanner', 'create', `Saved OCR scan "${mem.title}" to Memory Vault`, 'memory', mem.id);
    toast.success('Saved as searchable Memory');
  };

  const attachToProject = async () => {
    if (!user || !selectedFile) return;
    const pid = targetProjectId || projects[0]?.id;
    if (!pid) {
      toast.error('Create a project in Project Lab first.');
      return;
    }
    await uploadAttachment({
      file: selectedFile,
      userId: user.id,
      bucket: 'project-files',
      entityType: 'project',
      entityId: pid,
      extractedText: extractedText || undefined,
    });
    toast.success('Attached document to project');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Upload & OCR */}
        <Card className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ScanText className="h-4 w-4 text-[#A855F7]" /> Tesseract OCR Scanner
          </div>

          <label className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--nx-border)] bg-[var(--nx-bg)]/50 p-6 text-center cursor-pointer hover:border-[#A855F7]/60">
            <Upload className="h-6 w-6 text-[#A855F7] mb-2" />
            <span className="text-xs font-medium">
              {selectedFile ? selectedFile.name : 'Select Image (PNG, JPG, WEBP) or PDF'}
            </span>
            <input type="file" accept="image/*,.pdf" className="hidden" onChange={handleFileChange} />
          </label>

          {previewUrl && (
            <img src={previewUrl} alt="Scan preview" className="max-h-56 mx-auto rounded-xl border border-[var(--nx-border)]" />
          )}

          <div className="flex items-center gap-2">
            <Button onClick={() => void runOCR()} disabled={!selectedFile || processing} className="flex-1">
              {processing ? `Recognizing (${ocrProgress}%)...` : 'Run OCR Extraction'}
            </Button>
          </div>
        </Card>

        {/* Extracted Text Editor */}
        <Card className="space-y-4">
          <div className="text-sm font-semibold">Extracted Text Editor</div>
          <Input placeholder="Document Title" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} />
          <Textarea
            rows={8}
            placeholder="OCR extracted text will appear here. You can edit it before saving..."
            value={extractedText}
            onChange={(e) => setExtractedText(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => void saveAsMemory()} disabled={!extractedText.trim()}>
              <Save className="h-3.5 w-3.5" /> Save as Memory
            </Button>
            {projects.length > 0 && (
              <>
                <Select className="w-44 h-8 text-xs" value={targetProjectId || projects[0]?.id} onChange={(e) => setTargetProjectId(e.target.value)}>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
                <Button size="sm" variant="secondary" onClick={() => void attachToProject()} disabled={!selectedFile}>
                  <FolderPlus className="h-3.5 w-3.5" /> Attach to Project
                </Button>
              </>
            )}
          </div>
        </Card>
      </div>

      {/* Searchable Scanned Documents */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Searchable Scanned Documents ({scannedDocs.length})</h3>
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--nx-text-muted)]" />
            <Input className="pl-8 h-8 text-xs" placeholder="Search OCR text..." value={docSearch} onChange={(e) => setDocSearch(e.target.value)} />
          </div>
        </div>
        {scannedDocs.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-5 w-5" />}
            title="No scanned documents yet"
            description="Run OCR on an image and save it to build your searchable document archive."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {scannedDocs.map((doc) => (
              <div key={doc.id} className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold truncate">{doc.file_name}</span>
                  <Badge>{formatDate(doc.created_at)}</Badge>
                </div>
                <p className="text-[var(--nx-text-muted)] line-clamp-3 whitespace-pre-wrap">{doc.extracted_text}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
