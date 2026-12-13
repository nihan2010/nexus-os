import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { deleteRecord, upsertRecord } from './sync';
import { generateId, nowISO } from './utils';
import type { Attachment, AttachmentEntityType, StorageBucket } from '@/types/nexus';

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function uploadAttachment(params: {
  file: File;
  userId: string;
  bucket: StorageBucket;
  entityType: AttachmentEntityType;
  entityId: string;
  extractedText?: string;
  onProgress?: (pct: number) => void;
}): Promise<Attachment> {
  const { file, userId, bucket, entityType, entityId, extractedText, onProgress } = params;
  const attachmentId = generateId();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${userId}/${entityType}/${entityId}/${attachmentId}-${safeName}`;
  const now = nowISO();

  onProgress?.(20);

  let localDataUrl: string | undefined;
  if (file.size <= 3 * 1024 * 1024) {
    // Cache small files locally for offline preview
    localDataUrl = await fileToDataUrl(file);
  }

  onProgress?.(50);

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { error } = await supabase.storage.from(bucket).upload(storagePath, file, {
        cacheControl: '3600',
        upsert: false,
      });
      if (error) {
        throw new Error(`Storage upload failed: ${error.message}`);
      }
    }
  }

  onProgress?.(85);

  const record: Attachment = {
    id: attachmentId,
    user_id: userId,
    bucket_id: bucket,
    storage_path: storagePath,
    file_name: file.name,
    mime_type: file.type || 'application/octet-stream',
    file_size: file.size,
    entity_type: entityType,
    entity_id: entityId,
    extracted_text: extractedText ?? null,
    local_data_url: localDataUrl,
    created_at: now,
    updated_at: now,
  };

  await upsertRecord('attachments', record);
  onProgress?.(100);
  return record;
}

export async function getAttachmentPreviewUrl(attachment: Attachment): Promise<string | null> {
  if (attachment.local_data_url) {
    return attachment.local_data_url;
  }

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase.storage
        .from(attachment.bucket_id)
        .createSignedUrl(attachment.storage_path, 3600);
      if (!error && data?.signedUrl) {
        return data.signedUrl;
      }
    }
  }

  return null;
}

export async function removeAttachment(attachment: Attachment): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.storage.from(attachment.bucket_id).remove([attachment.storage_path]);
    }
  }
  await deleteRecord('attachments', attachment.id, attachment.user_id);
}
