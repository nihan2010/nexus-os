import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Download,
  Upload,
  Cloud,
  Bot,
  ShieldAlert,
  Trash2,
  CheckCircle2,
  FileArchive,
} from 'lucide-react';
import { db } from '@/lib/db';
import { useAuth } from '@/contexts/AuthContext';
import { resolveConflict, upsertRecord } from '@/lib/sync';
import { clearRuntimeSupabaseConfig, getSupabaseConfig, saveRuntimeSupabaseConfig } from '@/lib/supabase';
import {
  clearLocalNvidiaConfig,
  fetchAccountNvidiaModels,
  generateNvidiaText,
  getNvidiaConfig,
  NVIDIA_FREE_MODELS,
  saveLocalNvidiaConfig,
} from '@/services/nvidia/client';
import {
  executeBackupRestore,
  exportBackupJSON,
  exportBackupZIP,
  previewBackupRestore,
  type BackupPayload,
  type RestorePreview,
} from '@/lib/backup';
import { todayISO } from '@/lib/utils';
import { Badge, Button, Card, Input, Modal } from '@/components/ui/Primitives';
import { toast } from 'sonner';

export function SettingsBackupPage() {
  const { user, signOut, deleteLocalAccountData } = useAuth();
  const userId = user?.id || '';

  const settings = useLiveQuery(() => db.settings.where('user_id').equals(userId).first(), [userId]);
  const conflicts = useLiveQuery(() => db.sync_conflicts.toArray(), []) || [];

  const [aiConsent, setAiConsent] = useState(settings?.ai_context_consent || false);

  const sbConfig = getSupabaseConfig();
  const [sbUrl, setSbUrl] = useState(sbConfig.url);
  const [sbKey, setSbKey] = useState(sbConfig.anonKey);

  const nvidiaCfg = getNvidiaConfig();
  const [nvidiaKey, setNvidiaKey] = useState(nvidiaCfg.source === 'local' ? nvidiaCfg.apiKey : '');
  const [nvidiaModel, setNvidiaModel] = useState(nvidiaCfg.model);
  const [nvidiaTesting, setNvidiaTesting] = useState(false);
  const [availableNvidiaModels, setAvailableNvidiaModels] = useState<string[]>(
    NVIDIA_FREE_MODELS.map((m) => m.id)
  );

  const [restorePreview, setRestorePreview] = useState<RestorePreview | null>(null);
  const [restorePayload, setRestorePayload] = useState<BackupPayload | null>(null);
  const [restoreMode, setRestoreMode] = useState<'skip_duplicates' | 'overwrite_duplicates'>('skip_duplicates');

  const saveAISettings = async (
    consentValue: boolean,
    nvKey?: string,
    nvModel?: string
  ) => {
    if (!settings) return;
    await upsertRecord('settings', {
      ...settings,
      ai_context_consent: consentValue,
      ...(nvKey !== undefined ? { nvidia_api_key: nvKey.trim() } : {}),
      ...(nvModel !== undefined ? { nvidia_model: nvModel.trim() } : {}),
    });
  };

  const handleSaveCloud = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sbUrl.startsWith('https://') || sbKey.length < 20) {
      toast.error('Invalid Supabase URL or Publishable Key.');
      return;
    }
    saveRuntimeSupabaseConfig(sbUrl, sbKey);
    toast.success('Supabase configuration saved. Reloading...');
    window.location.reload();
  };

  const handleExportJSON = async () => {
    const blob = await exportBackupJSON(userId);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-os-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('JSON backup exported');
  };

  const handleExportZIP = async () => {
    const blob = await exportBackupZIP(userId);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-os-archive-${todayISO()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('ZIP archive exported');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await previewBackupRestore(text, userId);
    setRestorePreview(res.preview);
    setRestorePayload(res.payload || null);
    e.target.value = '';
  };

  const confirmRestore = async () => {
    if (!restorePayload) return;
    const res = await executeBackupRestore(restorePayload, userId, restoreMode);
    toast.success(`Restored ${res.imported} record(s), skipped ${res.skipped} duplicate(s).`);
    setRestorePreview(null);
    setRestorePayload(null);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Backup & Restore */}
      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold">Backup & Restore System</h3>
            <p className="text-xs text-[var(--nx-text-muted)]">
              Export your complete database and attachments. Restore safely with validation and duplicate detection.
            </p>
          </div>
          <Badge variant="accent">v1.0.0</Badge>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button onClick={() => void handleExportJSON()}>
            <Download className="h-4 w-4" /> Export Full JSON
          </Button>
          <Button variant="secondary" onClick={() => void handleExportZIP()}>
            <FileArchive className="h-4 w-4" /> Export ZIP + Attachments
          </Button>
          <label className="inline-flex items-center gap-2 rounded-xl border border-[var(--nx-border)] px-4 h-9 text-sm font-medium hover:bg-[var(--nx-border)]/40 cursor-pointer">
            <Upload className="h-4 w-4" /> Restore from JSON
            <input type="file" accept=".json" className="hidden" onChange={handleRestoreFile} />
          </label>
        </div>
      </Card>

      {/* Sync Conflicts */}
      {conflicts.length > 0 && (
        <Card className="space-y-3 border-amber-500/40">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-400">
            <ShieldAlert className="h-4 w-4" /> Sync Conflicts ({conflicts.length})
          </div>
          {conflicts.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] p-3 text-xs">
              <div>
                <div className="font-semibold">{c.table} • {c.record_id}</div>
                <div className="text-[var(--nx-text-muted)]">Both local and cloud were modified.</div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => void resolveConflict(c.id, 'keep_cloud')}>
                  Keep Cloud
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void resolveConflict(c.id, 'keep_local')}>
                  Keep Local
                </Button>
              </div>
            </div>
          ))}
        </Card>
      )}

      {/* NVIDIA NIM AI Settings */}
      <Card>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            saveLocalNvidiaConfig(nvidiaKey, nvidiaModel);
            await saveAISettings(aiConsent, nvidiaKey, nvidiaModel);
            toast.success('NVIDIA AI settings saved and synced across your devices.');
          }}
          className="space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Bot className="h-4 w-4 text-[#A855F7]" /> NVIDIA AI (NIM Free Tier)
            </div>
            <Badge variant={nvidiaCfg.source !== 'none' ? 'success' : 'warning'}>
              {nvidiaCfg.source === 'env'
                ? 'Configured (.env)'
                : nvidiaCfg.source === 'local'
                  ? 'Configured (Browser)'
                  : 'Unconfigured'}
            </Badge>
          </div>
          <p className="text-xs text-[var(--nx-text-muted)]">
            Stored locally in your browser (or via <code className="text-[#C084FC]">VITE_NVIDIA_API_KEY</code>). Never committed to Git.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-[var(--nx-text-muted)]">NVIDIA NIM Model</label>
              <select
                className="h-9 w-full rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] px-3 text-sm text-[var(--nx-text)]"
                value={nvidiaModel}
                onChange={(e) => setNvidiaModel(e.target.value)}
              >
                {availableNvidiaModels.map((id) => {
                  const known = NVIDIA_FREE_MODELS.find((m) => m.id === id);
                  return (
                    <option key={id} value={id}>
                      {known ? known.label : id}
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[var(--nx-text-muted)]">NVIDIA API Key</label>
              <Input
                type="password"
                placeholder={nvidiaCfg.source === 'env' ? 'Using VITE_NVIDIA_API_KEY from .env' : 'nvapi-...'}
                value={nvidiaKey}
                onChange={(e) => setNvidiaKey(e.target.value)}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--nx-text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={aiConsent}
              onChange={(e) => setAiConsent(e.target.checked)}
              className="accent-[#A855F7]"
            />
            Allow Personal Context Retrieval (only sends snippets when enabled)
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm">Save NVIDIA Config</Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={nvidiaTesting}
              onClick={async () => {
                saveLocalNvidiaConfig(nvidiaKey, nvidiaModel);
                setNvidiaTesting(true);
                const res = await generateNvidiaText({
                  prompt: 'Reply with exactly: NEXUS OK',
                  model: nvidiaModel,
                });
                setNvidiaTesting(false);
                if (res.ok) toast.success(`NVIDIA AI connected (${nvidiaModel})`);
                else toast.error(res.error || 'NVIDIA test failed');
              }}
            >
              {nvidiaTesting ? 'Testing...' : 'Test Connection'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                saveLocalNvidiaConfig(nvidiaKey, nvidiaModel);
                const list = await fetchAccountNvidiaModels();
                if (list.length > 0) {
                  setAvailableNvidiaModels(list);
                  if (!list.includes(nvidiaModel)) {
                    setNvidiaModel(list[0]);
                  }
                  toast.success(`Loaded ${list.length} active NVIDIA models`);
                } else {
                  toast.error('Could not load model list');
                }
              }}
            >
              Load Models
            </Button>
            {nvidiaCfg.source === 'local' && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={async () => {
                  clearLocalNvidiaConfig();
                  setNvidiaKey('');
                  await saveAISettings(aiConsent, '', nvidiaModel);
                  toast.info('NVIDIA key cleared');
                }}
              >
                Clear Key
              </Button>
            )}
          </div>
        </form>
      </Card>

      {/* Supabase Cloud Config */}
      <Card>
        <form onSubmit={handleSaveCloud} className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Cloud className="h-4 w-4 text-[#A855F7]" /> Supabase Cloud Connection
            </div>
            <Badge variant="success">
              {sbConfig.source === 'env' ? 'Configured (.env)' : sbConfig.source === 'runtime' ? 'Configured (Browser)' : 'Connected (Default)'}
            </Badge>
          </div>
          <Input placeholder="https://your-project.supabase.co" value={sbUrl} onChange={(e) => setSbUrl(e.target.value)} />
          <Input placeholder="Supabase Publishable / Anon Key" value={sbKey} onChange={(e) => setSbKey(e.target.value)} />
          <div className="flex gap-2">
            <Button type="submit" size="sm">Save & Connect</Button>
            {sbConfig.source === 'runtime' && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  clearRuntimeSupabaseConfig();
                  window.location.reload();
                }}
              >
                Disconnect Runtime Config
              </Button>
            )}
          </div>
        </form>
      </Card>

      {/* Account Danger Zone */}
      <Card className="border-red-500/30 space-y-3">
        <div className="text-sm font-semibold text-red-400">Account & Local Cache</div>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" size="sm" onClick={() => void signOut()}>
            Sign Out
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              if (window.confirm('Clear all local IndexedDB cache and sign out? Cloud data remains untouched.')) {
                void deleteLocalAccountData();
              }
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear Local Cache & Sign Out
          </Button>
        </div>
      </Card>

      {/* Restore Preview Modal */}
      <Modal
        open={Boolean(restorePreview)}
        onClose={() => {
          setRestorePreview(null);
          setRestorePayload(null);
        }}
        title="Backup Restore Preview"
      >
        {restorePreview && (
          <div className="space-y-4 text-xs">
            {!restorePreview.valid ? (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-red-400">
                {restorePreview.error}
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                    <CheckCircle2 className="h-4 w-4" /> Valid NEXUS OS Backup (v{restorePreview.version})
                  </div>
                  <div className="text-[var(--nx-text-muted)]">Exported: {restorePreview.exportedAt}</div>
                  <div>Total Records: <strong>{restorePreview.totalRecords}</strong> ({restorePreview.newRecords} new, {restorePreview.duplicateRecords} duplicates)</div>
                </div>

                <div className="space-y-1 max-h-40 overflow-y-auto nexus-scrollbar">
                  {Object.entries(restorePreview.tableCounts).map(([tbl, counts]) => (
                    <div key={tbl} className="flex justify-between border-b border-[var(--nx-border)]/40 py-1">
                      <span className="font-mono">{tbl}</span>
                      <span>{counts.newCount} new / {counts.duplicateCount} dup</span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1">
                  <label className="font-semibold">Duplicate Handling</label>
                  <select
                    className="h-9 w-full rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] px-3 text-xs"
                    value={restoreMode}
                    onChange={(e) => setRestoreMode(e.target.value as 'skip_duplicates' | 'overwrite_duplicates')}
                  >
                    <option value="skip_duplicates">Skip existing records (Safe)</option>
                    <option value="overwrite_duplicates">Overwrite existing records</option>
                  </select>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setRestorePreview(null)}>Cancel</Button>
                  <Button onClick={() => void confirmRestore()}>Confirm Restore</Button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
