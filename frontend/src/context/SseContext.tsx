import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { API_URL, apiFetch } from '../api/client';
import { AuditEvent } from '../api/types';
import { useAuth } from './AuthContext';

interface SseContextValue {
  status: 'connected' | 'reconnecting' | 'disconnected';
  announcement: string;
  announce: (msg: string) => void;
}

const SseContext = createContext<SseContextValue>({
  status: 'disconnected',
  announcement: '',
  announce: () => {},
});

const WATCHDOG_TIMEOUT_MS = 35_000;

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
    let watchdogTimer: number | null = null;
    let closed = false;
    let lastActivityAt = Date.now();

    const resetWatchdog = () => {
      lastActivityAt = Date.now();
    };

    const connect = async () => {
      if (closed) return;
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      es?.close();

      let ticket = '';
      try {
        const res = await apiFetch<{ ticket: string }>('/events/ticket', {
          method: 'POST',
        });
        ticket = res.ticket;
      } catch {
        setStatus('reconnecting');
        if (!closed && navigator.onLine !== false) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
        return;
      }

      if (closed) return;
      const params = new URLSearchParams({ ticket });
      if (lastEventIdRef.current) {
        params.set('lastEventId', lastEventIdRef.current);
      }

      es = new EventSource(`${API_URL}/events?${params.toString()}`);

      es.onopen = async () => {
        resetWatchdog();
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['requests'] }),
          queryClient.invalidateQueries({ queryKey: ['audit'] }),
        ]);
        if (!closed && navigator.onLine !== false) {
          setStatus('connected');
        }
      };

      es.addEventListener('heartbeat', () => {
        resetWatchdog();
      });

      let pendingAnnounceCount = 0;
      let lastAnnounceText = '';
      let announceTimer: number | null = null;
      const queueAnnounce = (text: string) => {
        pendingAnnounceCount++;
        lastAnnounceText = text;
        if (announceTimer !== null) clearTimeout(announceTimer);
        announceTimer = window.setTimeout(() => {
          if (pendingAnnounceCount === 1) {
            setAnnouncement(lastAnnounceText);
          } else {
            setAnnouncement(`${pendingAnnounceCount} access requests updated.`);
          }
          pendingAnnounceCount = 0;
        }, 400);
      };

      es.addEventListener('audit_event', (ev) => {
        resetWatchdog();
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
            queueAnnounce(
              `Request for ${dsLabel} was approved for ${payload.granted_days} days.`
            );
          } else if (payload.to_state === 'denied') {
            queueAnnounce(`Request for ${dsLabel} was denied.`);
          } else if (payload.to_state === 'revoked') {
            queueAnnounce(`Access for ${dsLabel} was revoked.`);
          } else if (payload.to_state === 'expired') {
            queueAnnounce(`Access for ${dsLabel} has expired.`);
          }
        } catch {
          // ignore malformed event
        }
      });

      es.addEventListener('resync', () => {
        resetWatchdog();
        queryClient.invalidateQueries({ queryKey: ['requests'] });
        queryClient.invalidateQueries({ queryKey: ['audit'] });
        queryClient.invalidateQueries({ queryKey: ['impact'] });
      });

      es.onerror = () => {
        setStatus('reconnecting');
        es?.close();
        if (!closed && navigator.onLine !== false) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    const handleOffline = () => {
      setStatus('reconnecting');
      es?.close();
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const handleOnline = () => {
      setStatus('reconnecting');
      connect();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    watchdogTimer = window.setInterval(() => {
      if (closed || navigator.onLine === false) return;
      if (Date.now() - lastActivityAt > WATCHDOG_TIMEOUT_MS) {
        setStatus('reconnecting');
        connect();
      }
    }, 5000);

    connect();

    return () => {
      closed = true;
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      if (watchdogTimer !== null) clearInterval(watchdogTimer);
      es?.close();
    };
  }, [token, user, queryClient]);

  return (
    <SseContext.Provider value={{ status, announcement, announce: setAnnouncement }}>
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
