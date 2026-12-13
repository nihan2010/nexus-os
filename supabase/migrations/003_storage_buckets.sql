-- NEXUS OS: Private Supabase Storage Buckets & Policies
-- All buckets are strictly private (public = false). Users can only access files under their own <user_id>/ prefix.

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('memory-attachments', 'memory-attachments', false),
  ('project-files', 'project-files', false),
  ('document-files', 'document-files', false),
  ('profile-assets', 'profile-assets', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- Storage RLS policies
DROP POLICY IF EXISTS "Users can view own storage objects" ON storage.objects;
CREATE POLICY "Users can view own storage objects"
  ON storage.objects FOR SELECT
  USING (
    bucket_id IN ('memory-attachments', 'project-files', 'document-files', 'profile-assets')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can upload own storage objects" ON storage.objects;
CREATE POLICY "Users can upload own storage objects"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id IN ('memory-attachments', 'project-files', 'document-files', 'profile-assets')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can update own storage objects" ON storage.objects;
CREATE POLICY "Users can update own storage objects"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id IN ('memory-attachments', 'project-files', 'document-files', 'profile-assets')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can delete own storage objects" ON storage.objects;
CREATE POLICY "Users can delete own storage objects"
  ON storage.objects FOR DELETE
  USING (
    bucket_id IN ('memory-attachments', 'project-files', 'document-files', 'profile-assets')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
