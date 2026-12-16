import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { API_URL } from '../api/client';
import { AuditEvent } from '../api/types';
import { useAuth } from './AuthContext';

interface SseContextValue {
  status: 'connected' | 'reconnecting' | 'disconnected';
  announcement: string;
}

const SseContext = createContext<SseContextValue>({
  status: 'disconnected',
  announcement: '',
});

export function SseProvider({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuth();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<
    'connected' | 'reconnecting' | 'disconnected'
  >('disconnected');
  const [announcement, setAnnouncement] = useState('');
  const lastEventIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token || !user) {
      setStatus('disconnected');
      return;
    }

    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      const params = new URLSearchParams({ token });
      if (lastEventIdRef.current) {
        params.set('lastEventId', lastEventIdRef.current);
      }

      es = new EventSource(`${API_URL}/events?${params.toString()}`);

      es.onopen = () => {
        setStatus('connected');
        // Refetch truth on reconnect
        queryClient.invalidateQueries({ queryKey: ['requests'] });
        queryClient.invalidateQueries({ queryKey: ['audit'] });
      };

      es.addEventListener('audit_event', (ev) => {
        const msg = ev as MessageEvent;
        if (msg.lastEventId) {
          lastEventIdRef.current = msg.lastEventId;
        }
        try {
          const payload = JSON.parse(msg.data) as AuditEvent;
          queryClient.invalidateQueries({ queryKey: ['requests'] });
          queryClient.invalidateQueries({ queryKey: ['audit'] });
          queryClient.invalidateQueries({ queryKey: ['impact'] });

          const dsLabel = payload.dataset_name || payload.dataset_id;
          if (payload.to_state === 'approved') {
            setAnnouncement(
              `Request for ${dsLabel} was approved for ${payload.granted_days} days.`
            );
          } else if (payload.to_state === 'denied') {
            setAnnouncement(`Request for ${dsLabel} was denied.`);
          } else if (payload.to_state === 'revoked') {
            setAnnouncement(`Access for ${dsLabel} was revoked.`);
          } else if (payload.to_state === 'expired') {
            setAnnouncement(`Access for ${dsLabel} has expired.`);
          }
        } catch {
          // ignore malformed event
        }
      });

      es.addEventListener('resync', () => {
        queryClient.invalidateQueries({ queryKey: ['requests'] });
        queryClient.invalidateQueries({ queryKey: ['audit'] });
        queryClient.invalidateQueries({ queryKey: ['impact'] });
      });

      es.onerror = () => {
        setStatus('reconnecting');
        es?.close();
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      es?.close();
    };
  }, [token, user, queryClient]);

  return (
    <SseContext.Provider value={{ status, announcement }}>
      {children}
      {/* Accessible polite live region announcing status updates */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </SseContext.Provider>
  );
}

export function useSse() {
  return useContext(SseContext);
}
