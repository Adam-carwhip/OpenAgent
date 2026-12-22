import { useState } from 'react';
import {
  MousePointer2,
  Code2,
  Search,
  Film,
  Mic,
  Camera,
  Monitor,
  Bell,
  Check,
  ShieldCheck,
} from 'lucide-react';
import { PermissionState } from '../types';
import { getCopy } from '../lib/i18n';

interface PermissionsModalProps {
  permissions: PermissionState;
  onChange: (next: PermissionState) => void;
  onComplete: () => void;
}

type PermKey = keyof PermissionState;

const PERMISSION_ORDER: Array<{ key: PermKey; icon: typeof MousePointer2; browserTest?: boolean }> = [
  { key: 'mouseControl', icon: MousePointer2 },
  { key: 'codeAndTerminal', icon: Code2 },
  { key: 'webSearch', icon: Search },
  { key: 'mediaEditing', icon: Film },
  { key: 'microphone', icon: Mic, browserTest: true },
  { key: 'camera', icon: Camera, browserTest: true },
  { key: 'screenCapture', icon: Monitor, browserTest: true },
  { key: 'notifications', icon: Bell, browserTest: true },
];

export function PermissionsModal({ permissions, onChange, onComplete }: PermissionsModalProps) {
  const t = getCopy();
  const [browserFeedback, setBrowserFeedback] = useState<Partial<Record<PermKey, 'granted' | 'denied'>>>({});

  const toggle = (key: PermKey) => {
    onChange({ ...permissions, [key]: !permissions[key] });
  };

  const testBrowserPermission = async (key: PermKey) => {
    try {
      if (key === 'microphone' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((tr) => tr.stop());
      } else if (key === 'camera' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        stream.getTracks().forEach((tr) => tr.stop());
      } else if (key === 'screenCapture' && navigator.mediaDevices?.getDisplayMedia) {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        stream.getTracks().forEach((tr) => tr.stop());
      } else if (key === 'notifications' && 'Notification' in window) {
        const result = await Notification.requestPermission();
        if (result !== 'granted') {
          setBrowserFeedback((prev) => ({ ...prev, [key]: 'denied' }));
          return;
        }
      }
      setBrowserFeedback((prev) => ({ ...prev, [key]: 'granted' }));
      onChange({ ...permissions, [key]: true });
    } catch {
      setBrowserFeedback((prev) => ({ ...prev, [key]: 'denied' }));
    }
  };

  const grantAll = () => {
    onChange({
      mouseControl: true,
      codeAndTerminal: true,
      webSearch: true,
      mediaEditing: true,
      microphone: true,
      camera: true,
      screenCapture: true,
      notifications: true,
    });
    onComplete();
  };

  return (
    <div className="anim-backdrop-fade fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="anim-modal-in w-full max-w-2xl max-h-[90vh] flex flex-col bg-white/95 dark:bg-neutral-950/95 backdrop-blur-md border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-2xl">
        <div className="px-6 py-5 border-b border-neutral-200 dark:border-neutral-800 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                {t.permissions.title}
              </h2>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                {t.permissions.subtitle}
              </p>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-neutral-200 dark:divide-neutral-800">
          {PERMISSION_ORDER.map(({ key, icon: Icon, browserTest }, idx) => {
            const info = t.permissions.items[key];
            const active = permissions[key];
            const fb = browserFeedback[key];

            return (
              <div
                key={key}
                className="anim-msg-enter py-3.5 flex items-center justify-between gap-4"
                style={{ animationDelay: `${idx * 35}ms` }}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                        {info.title}
                      </span>
                      {fb && (
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">
                          · {fb === 'granted' ? t.permissions.grantedLabel : t.permissions.deniedLabel}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                      {info.desc}
                    </p>
                    {browserTest && (
                      <button
                        type="button"
                        onClick={() => testBrowserPermission(key)}
                        className="mt-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 underline underline-offset-4 hover:opacity-75 transition-opacity"
                      >
                        {t.permissions.browserPrompt}
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => toggle(key)}
                  aria-pressed={active}
                  className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors ${
                    active
                      ? 'bg-neutral-900 border-neutral-900 dark:bg-white dark:border-white'
                      : 'bg-neutral-200 border-neutral-300 dark:bg-neutral-800 dark:border-neutral-700'
                  }`}
                >
                  <span
                    className={`block h-5 w-5 rounded-full transition-transform duration-150 ${
                      active
                        ? 'bg-white dark:bg-neutral-900 translate-x-[22px]'
                        : 'bg-white dark:bg-neutral-400 translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>

        <div className="px-6 py-4 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3">
          <button
            type="button"
            onClick={onComplete}
            className="px-4 py-2.5 text-sm font-medium rounded-xl border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
          >
            {t.permissions.continueSelected}
          </button>
          <button
            type="button"
            onClick={grantAll}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Check className="h-4 w-4" />
            {t.permissions.grantAll}
          </button>
        </div>
      </div>
    </div>
  );
}
