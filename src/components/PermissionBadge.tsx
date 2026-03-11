import type { PermissionManifest } from '../types/macro';
import { Shield, Globe, FileText, Edit3 } from 'lucide-react';

interface Props {
  permissions: PermissionManifest;
}

export default function PermissionBadge({ permissions }: Props) {
  return (
    <div className="rounded-lg p-3 space-y-2 text-xs" style={{ background: '#1a1a2e', border: '1px solid rgba(255,255,255,0.05)' }}>
      <div className="flex items-center gap-1.5 font-medium text-white">
        <Shield size={12} color="#00b894" />
        Permission Manifest
      </div>
      <div className="space-y-1.5" style={{ color: '#64748b' }}>
        <div className="flex items-center gap-2">
          <span className="font-mono">apps:</span>
          <span className="text-white">{permissions.apps.join(', ') || 'none'}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono">actions:</span>
          <span className="text-white">{permissions.actions.join(', ') || 'none'}</span>
        </div>
        <div className="flex items-center gap-2">
          <Globe size={10} />
          <span>network: </span>
          <span className={permissions.network ? 'text-yellow-400' : 'text-green-400'}>
            {permissions.network ? 'yes' : 'no'}
          </span>
        </div>
        {permissions.file_read.length > 0 && (
          <div className="flex items-center gap-2">
            <FileText size={10} />
            <span>reads: {permissions.file_read.join(', ')}</span>
          </div>
        )}
        {permissions.file_write.length > 0 && (
          <div className="flex items-center gap-2">
            <Edit3 size={10} />
            <span>writes: {permissions.file_write.join(', ')}</span>
          </div>
        )}
      </div>
    </div>
  );
}
