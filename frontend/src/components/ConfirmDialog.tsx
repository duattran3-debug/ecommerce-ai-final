import { useState } from 'react';
import { Modal } from './Modal';

interface Props {
  title: string; message: string; confirmText?: string; danger?: boolean;
  /** Ask for a reason (e.g. cancel order). Value is passed to onConfirm. */
  reasonLabel?: string; reasonRequired?: boolean;
  busy?: boolean;
  onConfirm: (reason: string) => void; onClose: () => void;
}

export function ConfirmDialog({ title, message, confirmText = 'Xác nhận', danger, reasonLabel, reasonRequired, busy, onConfirm, onClose }: Props) {
  const [reason, setReason] = useState('');
  const blocked = busy || (reasonRequired === true && reason.trim() === '');
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline-secondary" onClick={onClose}>Đóng</button>
          <button className={`btn btn-${danger ? 'danger' : 'primary'}`} disabled={blocked} onClick={() => onConfirm(reason.trim())}>
            {busy ? 'Đang xử lý…' : confirmText}
          </button>
        </>
      }
    >
      <p>{message}</p>
      {reasonLabel && (
        <>
          <label className="form-label" htmlFor="confirm-reason">{reasonLabel}</label>
          <textarea id="confirm-reason" className="form-control" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </>
      )}
    </Modal>
  );
}
