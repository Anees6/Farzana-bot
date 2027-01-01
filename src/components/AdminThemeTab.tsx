import { useState } from 'react';
import { ThemeCustomizer } from './ThemeCustomizer.tsx';
import type { AppThemeConfig } from '../lib/theme-config.ts';

interface AdminThemeTabProps {
  adminToken: string;
  initialTheme?: AppThemeConfig;
  onUpdated: () => Promise<void> | void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminThemeTab({
  adminToken,
  initialTheme,
  onUpdated,
  onNotice,
  onError,
}: AdminThemeTabProps) {
  const [saving, setSaving] = useState(false);

  const handleApply = async (theme: AppThemeConfig) => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/theme', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(theme),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save theme.');
      onNotice('Theme & wallpaper saved to database and applied live.');
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Theme save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWallpaper = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/theme/wallpaper', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not delete wallpaper.');
      onNotice('Wallpaper deleted from database.');
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Wallpaper delete failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAll = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/theme', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not delete theme.');
      onNotice('Custom theme and wallpaper deleted from database. Default style restored.');
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Theme delete failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="glass-ruby rounded-2xl p-3.5 space-y-2.5">
      <div>
        <h2 className="text-xs font-semibold text-white uppercase tracking-wide">
          Color Mix &amp; Chat Wallpaper
        </h2>
        <p className="text-[10.5px] text-rose-200/70">
          Customize Call Page, Windows, Settings, Text, Control Buttons &amp; Menu Button with live preview. Changes are stored in PostgreSQL and can be deleted anytime.
        </p>
      </div>
      <ThemeCustomizer
        mode="admin"
        initialTheme={initialTheme}
        saving={saving}
        onApply={handleApply}
        onDeleteWallpaper={handleDeleteWallpaper}
        onDeleteAll={handleDeleteAll}
        onPreviewError={onError}
      />
    </div>
  );
}
