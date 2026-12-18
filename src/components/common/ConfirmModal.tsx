import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  description,
  confirmLabel = 'Confirm Action',
  cancelLabel = 'Cancel',
  danger = true,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs select-none">
      <div 
        className="w-full max-w-md bg-[#1a1e28] border border-[#282e3e] rounded-xl p-5 shadow-2xl relative"
      >
        <button
          onClick={onCancel}
          className="absolute top-4 right-4 text-[#8f9cae] hover:text-[#ffffff] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3.5 mb-4">
          <div className={`p-2.5 rounded-lg shrink-0 ${danger ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30' : 'bg-[#f39200]/10 text-[#f39200] border border-[#f39200]/30'}`}>
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#ffffff] font-sans">
              {title}
            </h3>
            <p className="text-xs text-[#8f9cae] mt-1 leading-relaxed">
              {description}
            </p>
          </div>
        </div>

        <div className="p-3 bg-[#11141a] border border-[#282e3e] rounded-lg mb-5 text-[11px] font-sans text-[#8f9cae]">
          <span className="text-[#f39200] font-semibold">SECURITY PROTOCOL:</span> All command invocations are logged into the append-only MINERIOT audit ledger with operator signature.
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            onClick={onCancel}
            className="px-4 py-2 border border-[#282e3e] bg-[#11141a] hover:bg-[#222736] rounded-md text-xs font-sans font-medium text-[#e6ebf5] transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            className={`px-4 py-2 rounded-md text-xs font-sans font-bold tracking-wide transition-colors ${
              danger
                ? 'bg-rose-600 text-white hover:bg-rose-500 shadow-sm'
                : 'bg-[#f39200] text-[#11141a] hover:bg-[#f89e1b] shadow-sm'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
