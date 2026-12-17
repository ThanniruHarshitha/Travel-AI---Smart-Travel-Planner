import React, { useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, BellRing, BellOff } from 'lucide-react';
import { io } from 'socket.io-client';
import { AuthContext } from '../context/AuthContext';
import { LanguageContext } from '../context/LanguageContext';
import {
  fetchNotificationsAPI,
  markNotificationReadAPI,
  markAllNotificationsReadAPI,
  subscribePushAPI,
  unsubscribePushAPI,
  API_ROOT
} from '../services/api';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const NotificationBell = () => {
  const { token } = useContext(AuthContext);
  const { t } = useContext(LanguageContext);
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [vapidPublicKey, setVapidPublicKey] = useState(null);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushStatus, setPushStatus] = useState('');
  const wrapperRef = useRef(null);

  const loadNotifications = async () => {
    if (!token) return;
    try {
      const res = await fetchNotificationsAPI(token);
      if (res?.data) {
        setItems(res.data.items || []);
        setUnreadCount(res.data.unreadCount || 0);
        setVapidPublicKey(res.data.vapidPublicKey || null);
      }
    } catch {
      // Non-blocking
    }
  };

  useEffect(() => {
    if (!token) return;
    loadNotifications();

    const socket = io(API_ROOT, {
      auth: { token },
      transports: ['websocket', 'polling']
    });
    socket.on('notification:new', (notif) => {
      if (!notif?._id) return;
      setItems((prev) => {
        if (prev.some((n) => n._id === notif._id)) return prev;
        return [notif, ...prev].slice(0, 30);
      });
      setUnreadCount((c) => c + 1);
    });
    return () => {
      socket.disconnect();
    };
  }, [token]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.getRegistration('/sw.js').then(async (reg) => {
      if (!reg) return;
      const sub = await reg.pushManager.getSubscription();
      setPushSubscribed(Boolean(sub));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const onDocClick = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleMarkRead = async (notif) => {
    if (!notif?._id || !token) return;
    if (!notif.read) {
      try {
        await markNotificationReadAPI(notif._id, token);
        setItems((prev) => prev.map((n) => (n._id === notif._id ? { ...n, read: true } : n)));
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // Non-blocking
      }
    }
    setOpen(false);
    if (notif.linkPath) navigate(notif.linkPath);
  };

  const handleMarkAll = async () => {
    if (!token) return;
    try {
      await markAllNotificationsReadAPI(token);
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // Non-blocking
    }
  };

  const handleEnablePush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushStatus(t('notify.unsupported', 'Web Push is not supported in this browser; in-app notifications remain active.'));
      return;
    }
    if (!vapidPublicKey) {
      setPushStatus(t('notify.noVapid', 'Web Push is not configured on the server; using in-app notifications.'));
      return;
    }
    const perm = await window.Notification.requestPermission();
    if (perm !== 'granted') {
      setPushStatus(t('notify.denied', 'Browser notification permission denied; in-app notifications remain active.'));
      return;
    }
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
      });
      await subscribePushAPI(sub.toJSON(), token);
      setPushSubscribed(true);
      setPushStatus(t('notify.enabled', 'Web Push enabled (browser delivery depends on OS/browser availability).'));
    } catch (err) {
      setPushStatus(err.message || 'Could not enable Web Push.');
    }
  };

  const handleDisablePush = async () => {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        await unsubscribePushAPI(sub.endpoint, token);
        await sub.unsubscribe();
      }
      setPushSubscribed(false);
      setPushStatus(t('notify.disabled', 'Web Push unsubscribed.'));
    } catch {
      setPushSubscribed(false);
    }
  };

  if (!token) return null;

  return (
    <div ref={wrapperRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        aria-label={t('notify.bellLabel', 'Notifications')}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications();
        }}
        style={{
          position: 'relative',
          background: '#F8FAFC',
          border: '1px solid #CBD5E1',
          borderRadius: '10px',
          padding: '0.42rem 0.55rem',
          color: '#334155',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center'
        }}
      >
        <Bell size={17} />
        {unreadCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: '-5px',
              right: '-5px',
              background: '#DC2626',
              color: '#fff',
              borderRadius: '999px',
              fontSize: '0.65rem',
              fontWeight: 700,
              padding: '0.05rem 0.35rem',
              lineHeight: 1.2
            }}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            width: '340px',
            maxWidth: '90vw',
            background: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '14px',
            boxShadow: '0 16px 32px rgba(15, 23, 42, 0.14)',
            zIndex: 60,
            overflow: 'hidden'
          }}
        >
          <div style={{ padding: '0.75rem 0.9rem', borderBottom: '1px solid #F1F5F9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '0.9rem', color: '#0F172A' }}>{t('notify.title', 'Notifications')}</strong>
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              {unreadCount > 0 && (
                <button type="button" onClick={handleMarkAll} style={{ background: '#F0FDFA', color: '#0F766E', border: '1px solid #CCFBF1', borderRadius: '6px', padding: '0.2rem 0.45rem', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                  <CheckCheck size={12} /> {t('notify.markAll', 'Mark all read')}
                </button>
              )}
              {pushSubscribed ? (
                <button type="button" onClick={handleDisablePush} title="Unsubscribe Web Push" style={{ background: '#F8FAFC', color: '#475569', border: '1px solid #CBD5E1', borderRadius: '6px', padding: '0.2rem 0.45rem', fontSize: '0.72rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                  <BellOff size={12} /> Push Off
                </button>
              ) : (
                <button type="button" onClick={handleEnablePush} title="Enable Web Push" style={{ background: '#F8FAFC', color: '#0F766E', border: '1px solid #CBD5E1', borderRadius: '6px', padding: '0.2rem 0.45rem', fontSize: '0.72rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                  <BellRing size={12} /> Push On
                </button>
              )}
            </div>
          </div>

          {pushStatus && (
            <div style={{ padding: '0.45rem 0.9rem', background: '#F8FAFC', borderBottom: '1px solid #F1F5F9', fontSize: '0.73rem', color: '#475569' }}>
              {pushStatus}
            </div>
          )}

          <div style={{ maxHeight: '320px', overflowY: 'auto' }}>
            {items.length === 0 ? (
              <div style={{ padding: '1.25rem', textAlign: 'center', fontSize: '0.82rem', color: '#64748B' }}>
                {t('notify.empty', 'No notifications yet.')}
              </div>
            ) : (
              items.map((n) => (
                <button
                  key={n._id}
                  type="button"
                  onClick={() => handleMarkRead(n)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    background: n.read ? '#FFFFFF' : '#F0FDFA',
                    border: 'none',
                    borderBottom: '1px solid #F1F5F9',
                    padding: '0.65rem 0.9rem',
                    cursor: 'pointer',
                    display: 'block'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: n.severity === 'critical' ? '#991B1B' : '#0F172A' }}>{n.title}</span>
                    <span style={{ fontSize: '0.68rem', color: '#64748B', whiteSpace: 'nowrap' }}>
                      {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: '0.18rem', lineHeight: 1.35 }}>{n.body}</div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
