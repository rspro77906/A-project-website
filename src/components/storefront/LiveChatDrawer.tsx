import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch, getCustomerToken } from '../../lib/apiClient.ts';

interface ChatMsg {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  message: string;
  product_title?: string | null;
  product_slug?: string | null;
  created_at: string;
}

export const LiveChatDrawer: React.FC = () => {
  const { chatOpen, setChatOpen, chatProductAttach, user, identity, t } = useStore();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chatOpen || !user) return;
    apiFetch<{ messages: ChatMsg[] }>('/chat/conversation')
      .then((res) => setMessages(res.messages || []))
      .catch(() => {});

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = getCustomerToken() || '';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws?mode=customer&token=${encodeURIComponent(token)}`);
    ws.onmessage = (ev) => {
      try {
        const pkt = JSON.parse(ev.data) as { event: string; payload: ChatMsg };
        if (pkt.event === 'chat:message') {
          setMessages((prev) => (prev.some((m) => m.id === pkt.payload.id) ? prev : [...prev, pkt.payload]));
        }
      } catch {
        // Ignore
      }
    };
    return () => ws.close();
  }, [chatOpen, user]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, chatOpen]);

  if (!chatOpen) return null;

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiFetch<{ message: ChatMsg }>('/chat/messages', {
        method: 'POST',
        body: JSON.stringify({
          message: text.trim(),
          productId: chatProductAttach?.id || null,
        }),
      });
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      setText('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-16 md:bottom-4 right-2 sm:right-4 z-50 w-[340px] sm:w-[380px] max-w-[calc(100vw-1rem)] bg-white rounded-lg shadow-2xl border border-[#eff0f5] flex flex-col overflow-hidden h-[460px] max-h-[75vh]">
      <div className="bg-[var(--brand-primary)] text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageCircle className="w-5 h-5" />
          <div>
            <div className="text-sm font-bold">{identity.site_name} Support</div>
            <div className="text-[11px] opacity-90">{t('messages')}</div>
          </div>
        </div>
        <button type="button" onClick={() => setChatOpen(false)} className="p-1 hover:bg-white/20 rounded">
          <X className="w-4 h-4" />
        </button>
      </div>

      {chatProductAttach && (
        <div className="px-3 py-2 bg-[#fff7f2] border-b border-[#ffeae0] text-xs flex items-center justify-between gap-2">
          <span className="truncate font-medium text-[#212121]">
            Asking about: {chatProductAttach.title_en}
          </span>
          <span className="font-bold text-[var(--brand-primary)] shrink-0">
            {identity.currency_symbol}
            {Number(chatProductAttach.discount_price || chatProductAttach.base_price).toLocaleString()}
          </span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-[#f8fafc]">
        {messages.length === 0 && (
          <div className="text-center text-xs text-[#757575] py-10">
            Start a real-time conversation with our store support team.
          </div>
        )}
        {messages.map((m) => {
          const mine = m.sender_role === 'customer';
          return (
            <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
              {m.product_title && (
                <div className="mb-1 px-2 py-1 text-[11px] bg-white border border-[#eff0f5] rounded text-[#757575]">
                  Product: {m.product_title}
                </div>
              )}
              <div
                className={`max-w-[82%] px-3 py-2 rounded-lg text-xs leading-relaxed ${
                  mine ? 'bg-[var(--brand-primary)] text-white' : 'bg-white text-[#212121] border border-[#eff0f5]'
                }`}
              >
                {m.message}
              </div>
              <span className="text-[10px] text-[#9e9e9e] mt-0.5">
                {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={sendMessage} className="p-2.5 border-t border-[#eff0f5] bg-white flex items-center gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type your message..."
          className="flex-1 px-3 py-2 text-xs border border-[#eff0f5] rounded focus:outline-none focus:border-[var(--brand-primary)]"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="p-2 bg-[var(--brand-primary)] text-white rounded hover:bg-[var(--brand-primary-hover)] disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
