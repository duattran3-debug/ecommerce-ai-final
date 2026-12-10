import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { QueryState, Spinner } from '@/components/QueryState';
import { shopChatsApi } from '@/api/shopChats';
import { useAuth } from '@/store/auth';

const listKey = ['shop-chats'] as const;

export function ShopChatsPage() {
  const user = useAuth((s) => s.user);
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const requestedSellerId = params.get('sellerId');
  const [selected, setSelected] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const chats = useQuery({ queryKey: listKey, queryFn: shopChatsApi.list });
  const conversation = useQuery({
    queryKey: [...listKey, selected],
    queryFn: () => shopChatsApi.get(selected),
    enabled: !!selected,
  });

  useEffect(() => {
    if (!chats.data?.length) return;
    if (selected && chats.data.some((c) => c.id === selected)) return;
    const match = requestedSellerId
      ? chats.data.find((c) => c.sellerId === requestedSellerId)
      : undefined;
    setSelected(match?.id ?? (requestedSellerId ? '' : chats.data[0].id));
  }, [chats.data, requestedSellerId, selected]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    setNotice('');
    try {
      if (selected) await shopChatsApi.send(selected, content);
      else if (requestedSellerId && user?.role === 'customer') {
        const created = await shopChatsApi.start(requestedSellerId, content);
        setSelected(created.id);
      } else return;
      setText('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: listKey }),
        ...(selected ? [qc.invalidateQueries({ queryKey: [...listKey, selected] })] : []),
      ]);
    } catch {
      setNotice('Không gửi được tin nhắn. Hãy thử lại.');
    } finally {
      setSending(false);
    }
  };

  if (chats.isLoading) return <Spinner />;
  return (
    <>
      <h1 className="h4 mb-3">Tin nhắn với cửa hàng</h1>
      <QueryState data={chats.data} isLoading={false} error={chats.error} onRetry={() => void chats.refetch()}>
        {(items) => (
          <div className="card shadow-sm overflow-hidden">
            <div className="row g-0" style={{ minHeight: 480 }}>
              <aside className="col-md-4 border-end">
                {items.length === 0 ? <p className="text-muted p-3 mb-0">Chưa có cuộc trò chuyện.</p> : items.map((chat) => (
                  <button key={chat.id} className={`btn text-start rounded-0 border-bottom w-100 p-3 ${selected === chat.id ? 'bg-primary-subtle' : ''}`} onClick={() => setSelected(chat.id)}>
                    <strong className="d-block">{user?.role === 'seller' ? chat.customer.fullName : chat.seller.shopName}</strong>
                    <span className="small text-muted">{chat.messages[0]?.content ?? 'Bắt đầu trò chuyện'}</span>
                  </button>
                ))}
              </aside>
              <section className="col-md-8 d-flex flex-column">
                {requestedSellerId && user?.role === 'customer' && !selected && <div className="p-3 border-bottom">Đang nhắn cho cửa hàng</div>}
                {selected ? <QueryState data={conversation.data} isLoading={conversation.isLoading} error={conversation.error} onRetry={() => void conversation.refetch()}>
                  {(chat) => <>
                    <div className="p-3 border-bottom fw-semibold">{user?.role === 'seller' ? chat.customer.fullName : chat.seller.shopName}</div>
                    <div className="flex-grow-1 overflow-auto p-3 d-flex flex-column gap-2" style={{ maxHeight: 380 }}>
                      {chat.messages.map((message) => <div key={message.id} className={`rounded px-3 py-2 ${message.senderId === user?.id ? 'bg-primary text-white align-self-end' : 'bg-body-secondary align-self-start'}`} style={{ maxWidth: '85%' }}>
                        <div className="small opacity-75">{message.sender.fullName}</div>{message.content}
                      </div>)}
                    </div>
                  </>}
                </QueryState> : !requestedSellerId && <div className="text-muted m-auto p-3">Chọn một cuộc trò chuyện để xem.</div>}
                {notice && <div className="alert alert-danger mx-3 mb-1">{notice}</div>}
                <form className="d-flex gap-2 p-3 border-top mt-auto" onSubmit={(e) => void send(e)}>
                  <input className="form-control" aria-label="Tin nhắn" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Nhập tin nhắn…" />
                  <button className="btn btn-primary" disabled={sending || !text.trim()}>{sending ? 'Đang gửi…' : 'Gửi'}</button>
                </form>
              </section>
            </div>
          </div>
        )}
      </QueryState>
    </>
  );
}
