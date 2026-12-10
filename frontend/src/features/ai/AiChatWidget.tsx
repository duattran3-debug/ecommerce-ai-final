import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { ProductCard } from '@/components/ProductCard';
import { Spinner } from '@/components/QueryState';
import { AI_MESSAGE_MAX_LENGTH } from '@/lib/config';
import { describeAction } from './chatTypes';
import { useAiChat } from './useAiChat';

const SUGGESTIONS = [
  'Tìm giúp tôi vợt cầu lông dưới 2 triệu',
  'Giỏ hàng của tôi đang có gì?',
  'Bộ đồ cầu lông cho người mới tập, khoảng 1-2 triệu',
];

export function AiChatWidget() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const { items, sending, loadingHistory, send, reset, loadHistory, hasConversation } = useAiChat();
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) void loadHistory(); }, [open, loadHistory]);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [items, sending, open]);

  const submit = () => {
    if (!draft.trim() || sending) return;
    void send(draft);
    setDraft('');
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
  };

  return (
    <>
      <button className="btn btn-primary shadow chat-fab d-flex align-items-center justify-content-center" onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Đóng trợ lý' : 'Mở trợ lý mua sắm'} aria-expanded={open}>
        <Icon name={open ? 'close' : 'chat'} size={24} />
      </button>
      {open && (
        <section className="card shadow-lg chat-panel" aria-label="Trợ lý mua sắm AI">
          <header className="card-header bg-primary text-white d-flex justify-content-between align-items-center">
            <strong>Trò chuyện với trợ lý của bạn</strong>
            {hasConversation && <button className="btn btn-sm btn-light" onClick={reset} disabled={sending}>Cuộc mới</button>}
          </header>
          <div className="chat-log p-3" ref={logRef} aria-live="polite">
            {loadingHistory && <Spinner small />}
            {!loadingHistory && items.length === 0 && (
              <div className="text-muted small">
                <p>Xin chào! Hãy cho tôi biết bạn cần mua gì (ngân sách, thương hiệu, nơi bán…). Tôi sẽ tìm sản phẩm thật và thêm vào giỏ cho bạn.</p>
                <div className="d-flex flex-column gap-2">
                  {SUGGESTIONS.map((s) => <button key={s} className="btn btn-outline-primary btn-sm text-start" onClick={() => void send(s)}>{s}</button>)}
                </div>
              </div>
            )}
            {items.map((m) => (
              <div key={m.id} className={`mb-3 d-flex flex-column ${m.role === 'user' ? 'align-items-end' : 'align-items-start'}`}>
                <div className={`chat-bubble rounded-3 px-3 py-2 ${m.role === 'user' ? 'bg-primary text-white' : m.failed ? 'bg-danger-subtle' : 'bg-body-secondary'}`}>{m.content}</div>
                {!!m.productCards?.length && (
                  <div className="row row-cols-2 g-2 mt-1 w-100">
                    {m.productCards.map((p) => <div className="col" key={p.id}><ProductCard product={p} compact /></div>)}
                  </div>
                )}
                {m.actions?.map((a, i) => (
                  <div key={`${a.productId}-${i}`} className="small text-success mt-1">✔ {describeAction(a)} · <Link to="/cart">Xem giỏ hàng</Link></div>
                ))}
              </div>
            ))}
            {sending && <div className="small text-muted">Trợ lý đang trả lời…</div>}
          </div>
          <footer className="card-footer bg-body">
            <textarea className="form-control mb-1" rows={2} placeholder="Nhập tin nhắn… (Enter để gửi)" value={draft} maxLength={AI_MESSAGE_MAX_LENGTH}
              onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} aria-label="Tin nhắn" />
            <div className="d-flex justify-content-between align-items-center">
              <span className="small text-muted">{draft.length}/{AI_MESSAGE_MAX_LENGTH}</span>
              <button className="btn btn-primary btn-sm d-flex align-items-center gap-1" onClick={submit} disabled={sending || !draft.trim()}>
                Gửi <Icon name="send" size={14} />
              </button>
            </div>
            <div className="small text-muted mt-1">Trợ lý chỉ tìm kiếm và chỉnh giỏ hàng; bạn tự kiểm tra và bấm thanh toán.</div>
          </footer>
        </section>
      )}
    </>
  );
}
