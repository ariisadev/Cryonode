import { useState, useEffect, useEffectEvent, useRef } from 'react';
import Peer from 'peerjs';
import { joinRoom } from 'trystero/nostr';
import { DISTRESS_CODES, NOTE_LIMIT, PEER_ID, freshLocation, makePeerId, readPacket } from './protocol.js';
import { useGps } from './useGps.js';
import './App.css';

const STATUS_CODES = {
  '200': 'AUTO GPS BREADCRUMB',
  '201': 'SOS / TRAPPED',
  '202': 'MEDICAL HELP',
  '203': 'STRANDED / LOW BAT',
  '204': 'SAFE / FOUND',
};
const ACK_TIMEOUT = 15_000;
const LOG_LIMIT = 100;

export default function App() {
  const [role, setRole] = useState('skier');
  const [compactMode, setCompactMode] = useState(false);
  const [myId, setMyId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [linkedPeer, setLinkedPeer] = useState('');
  const [connectionStatus, setConnectionStatus] = useState('Standby');
  const [logs, setLogs] = useState([]);
  const [customMsg, setCustomMsg] = useState('');
  const [autoBeacon, setAutoBeacon] = useState(false);
  const [locationPeer, setLocationPeer] = useState(null);
  const [globalNodes, setGlobalNodes] = useState([]);
  const gps = useGps();

  const peerRef = useRef(null);
  const connRef = useRef(null);
  const roomRef = useRef(null);
  const roomLeaving = useRef(Promise.resolve());
  const deliveries = useRef(new Map());
  const roleRef = useRef(role);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  function addLog(packet, direction, status) {
    const entry = { ...packet, direction, status, time: new Date().toLocaleTimeString() };
    setLogs((previous) => {
      const duplicate = direction === 'OUT' ? -1 : previous.findIndex((item) =>
        item.direction !== 'OUT' && item.id === entry.id && item.from === entry.from);
      if (duplicate !== -1) {
        return direction === 'IN' && previous[duplicate].direction === 'SAR-IN'
          ? previous.with(duplicate, entry) : previous;
      }
      return [entry, ...previous].slice(0, LOG_LIMIT);
    });
  }

  function updateDelivery(id, status) {
    setLogs((previous) => previous.map((entry) =>
      entry.direction === 'OUT' && entry.id === id ? { ...entry, status } : entry));
  }

  function receive(raw, source, options, reply) {
    const packet = readPacket(raw, options);
    if (!packet) return;

    if (packet.type === 'ack') {
      const delivery = deliveries.current.get(packet.id);
      if (delivery?.recipients.has(source)) {
        clearTimeout(delivery.timer);
        deliveries.current.delete(packet.id);
        updateDelivery(packet.id, 'Acknowledged by a peer');
      }
      return;
    }

    if (options.shared && roleRef.current !== 'rescuer') return;
    addLog(packet, options.shared ? 'SAR-IN' : 'IN');
    if (packet.c !== '200') {
      Promise.resolve().then(() => reply({ version: 1, type: 'ack', id: packet.id }))
        .catch(() => { /* The sender will time out if the reply cannot be sent. */ });
    }
  }

  function attachConnection(conn) {
    connRef.current = conn;
    const connectTimeout = setTimeout(() => {
      disconnect('Buddy connection timed out');
      conn.close();
    }, ACK_TIMEOUT);
    conn.on('data', (packet) => {
      if (connRef.current === conn) {
        receive(packet, conn, { directPeer: conn.peer }, (ack) => {
          if (conn.open) return conn.send(ack);
        });
      }
    });
    conn.on('open', () => {
      clearTimeout(connectTimeout);
      if (connRef.current !== conn) return;
      setLinkedPeer(conn.peer);
      setConnectionStatus('P2P Linked');
    });
    const disconnect = (status) => {
      clearTimeout(connectTimeout);
      if (connRef.current !== conn) return;
      connRef.current = null;
      setLinkedPeer('');
      setLocationPeer(null);
      setAutoBeacon(false);
      setConnectionStatus(status);
    };
    conn.on('close', () => disconnect('Buddy disconnected'));
    conn.on('error', () => {
      disconnect('Buddy connection failed');
      conn.close();
    });
  }

  const acceptConnection = useEffectEvent((conn) => {
    if (connRef.current || !PEER_ID.test(conn.peer)) {
      conn.close();
      return;
    }
    attachConnection(conn);
  });

  const receiveShared = useEffectEvent((packet, sender, send) => {
    receive(packet, sender, { shared: true }, (ack) => send(ack, sender));
  });

  useEffect(() => {
    const pending = deliveries.current;
    const onConnection = (conn) => acceptConnection(conn);
    const startPeer = (id, retriesLeft) => {
      const peer = new Peer(id);
      peerRef.current = peer;
      peer.on('connection', onConnection);
      peer.on('error', (error) => {
        if (error.type === 'unavailable-id' && retriesLeft > 0) {
          // Let PeerJS finish aborting this registration before starting another.
          startTimer = setTimeout(() => {
            peer.destroy();
            const nextId = makePeerId();
            setMyId(nextId);
            startPeer(nextId, retriesLeft - 1);
          }, 0);
        } else if (error.type === 'peer-unavailable' && connRef.current && !connRef.current.open) {
          const conn = connRef.current;
          connRef.current = null;
          conn.close();
          setConnectionStatus('Buddy unavailable');
        } else {
          setConnectionStatus('PeerJS error: ' + error.type);
        }
      });
    };
    let startTimer = setTimeout(() => {
      const id = makePeerId();
      setMyId(id);
      startPeer(id, 4);
    }, 0);

    let active = true;
    let wakeLock;
    navigator.wakeLock?.request('screen').then((lock) => {
      if (active) wakeLock = lock;
      else return lock.release();
    }).catch(() => {});

    roomLeaving.current.then(() => {
      if (!active) return;
      const room = joinRoom({ appId: 'frostline-winterfest-2026' }, 'sar-global-grid');
      const [send, onPacket] = room.makeAction('sos-v1');
      roomRef.current = { room, send };
      room.onPeerJoin((id) => {
        if (active) setGlobalNodes((previous) => [...new Set([...previous, id])]);
      });
      room.onPeerLeave((id) => {
        if (active) setGlobalNodes((previous) => previous.filter((peerId) => peerId !== id));
      });
      onPacket((packet, sender) => {
        if (active) receiveShared(packet, sender, send);
      });
    }).catch(() => {
      if (active) setConnectionStatus('Shared distress room unavailable');
    });

    return () => {
      active = false;
      clearTimeout(startTimer);
      connRef.current = null;
      const peer = peerRef.current;
      peerRef.current = null;
      const shared = roomRef.current;
      roomRef.current = null;
      peer?.destroy();
      if (shared) roomLeaving.current = shared.room.leave().catch(() => {});
      wakeLock?.release().catch(() => {});
      for (const delivery of pending.values()) clearTimeout(delivery.timer);
      pending.clear();
    };
  }, []);

  const sendBreadcrumb = useEffectEvent(() => {
    const conn = connRef.current;
    const location = freshLocation(gps.location);
    if (!conn?.open || locationPeer !== conn.peer || !location) return;
    Promise.resolve().then(() => conn.send({
      version: 1, type: 'message', id: crypto.randomUUID(), from: myId, role: 'skier',
      c: '200', uuid: conn.peer, location, msg: '',
    })).catch(() => {});
  });

  useEffect(() => {
    if (!autoBeacon || role !== 'skier' || !locationPeer) return;
    const interval = setInterval(() => sendBreadcrumb(), 120_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') sendBreadcrumb();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [autoBeacon, role, locationPeer]);

  const connectToPeer = () => {
    const formatted = targetId.trim().toUpperCase();
    if (!PEER_ID.test(formatted) || formatted === myId) {
      setConnectionStatus('Enter a valid buddy ID other than your own');
      return;
    }
    if (!peerRef.current?.open) {
      setConnectionStatus('PeerJS is unavailable');
      return;
    }
    const previous = connRef.current;
    connRef.current = null;
    previous?.close();
    setTargetId(formatted);
    setLinkedPeer('');
    setLocationPeer(null);
    setAutoBeacon(false);
    setConnectionStatus('Connecting to buddy…');
    attachConnection(peerRef.current.connect(formatted, { reliable: true }));
  };

  const sendPacket = (code, text = '') => {
    const conn = connRef.current;
    const shared = roomRef.current;
    const isShared = DISTRESS_CODES.includes(code) || (role === 'rescuer' && code === '801');
    const target = targetId.trim().toUpperCase();
    const packet = {
      version: 1, type: 'message', id: crypto.randomUUID(), from: myId, role,
      c: code, uuid: PEER_ID.test(target) ? target : '',
      location: conn?.open && locationPeer === conn.peer ? freshLocation(gps.location) : null,
      msg: text.slice(0, NOTE_LIMIT),
    };
    addLog(packet, 'OUT', 'Pending');
    const roomPeers = isShared && shared ? Object.keys(shared.room.getPeers()) : [];
    const recipients = new Set(roomPeers);
    if (conn?.open) recipients.add(conn);
    if (!myId || !recipients.size || deliveries.current.size >= LOG_LIMIT) {
      updateDelivery(packet.id, !myId ? 'Failed — buddy ID still loading' : !recipients.size ?
        'Failed — no connected recipients' : 'Failed — too many pending messages');
      return;
    }
    setCustomMsg('');

    const finish = (status) => {
      const delivery = deliveries.current.get(packet.id);
      if (!delivery) return;
      clearTimeout(delivery.timer);
      deliveries.current.delete(packet.id);
      updateDelivery(packet.id, status);
    };
    const timer = setTimeout(() => finish('Failed — no peer acknowledgement'), ACK_TIMEOUT);
    deliveries.current.set(packet.id, { recipients, timer });

    const attempts = [];
    if (conn?.open) {
      attempts.push(Promise.resolve().then(() => {
        if (!conn.open) throw new Error('Buddy disconnected');
        return conn.send(packet);
      }));
    }
    if (roomPeers.length) {
      const announcement = { ...packet, location: null, uuid: role === 'skier' ? '' : packet.uuid };
      for (const peerId of roomPeers) {
        attempts.push(Promise.resolve().then(async () => {
          if (!Object.hasOwn(shared.room.getPeers(), peerId)) throw new Error('Room peer disconnected');
          let submitted = false;
          await shared.send(announcement, peerId, undefined, (progress) => {
            submitted = progress === 1;
          });
          if (!submitted) throw new Error('Room send did not complete');
        }));
      }
    }
    Promise.any(attempts).then(() => {
      if (deliveries.current.has(packet.id)) updateDelivery(packet.id, 'Sent — awaiting peer acknowledgement');
    }).catch(() => finish('Failed — unable to send'));
  };

  const currentLocation = freshLocation(gps.location);
  const latestOutgoing = logs.find((log) => log.direction === 'OUT');

  return (
    <div className="app-container">
      {/* Header */}
      <h1 className="app-header">Frostline</h1>
      <p role="status">{connectionStatus}{linkedPeer && ` · ${linkedPeer}`}</p>
      <p className={compactMode ? 'app-hidden' : 'app-normal'}>Your ID: <strong>{myId || 'Loading…'}</strong></p>
      <p>GPS: {currentLocation
        ? `${currentLocation.lat.toFixed(5)}, ${currentLocation.lng.toFixed(5)} (Live)`
        : gps.status === 'Live' ? 'Fix expired' : gps.status}</p>
      {role === 'rescuer' && <p>Active Site Nodes: {globalNodes.length + 1}</p>}

      {/* Role switching waow thank you komet
      anyway can you call me the more experienced dev now
      thanks*/}
      <div className="app-compact-toggle">
        <button onClick={() => setCompactMode((prev) => !prev)}>
          {compactMode ? 'Dynamic UI' : 'Compact UI'}
        </button>
      </div>
      <div className="app-roles">
        <button onClick={() => setRole('skier')} disabled={role === 'skier'}>
          Frost View
        </button>
        <button onClick={() => setRole('rescuer')} disabled={role === 'rescuer'}>
          Dispatch View
        </button>
      </div>

      <p>Shared SOS alerts omit your location. Dispatch identities are unverified.</p>
      {linkedPeer && (
        <label>
          <input type="checkbox" checked={locationPeer === linkedPeer}
            onChange={(event) => {
              setLocationPeer(event.target.checked ? linkedPeer : null);
              if (!event.target.checked) setAutoBeacon(false);
            }} />
          Share precise GPS with {linkedPeer}
        </label>
      )}
      {latestOutgoing && <p role="status">Last send [{latestOutgoing.c}] {latestOutgoing.status}</p>}

      <hr className={compactMode ? 'app-hidden' : 'app-normal'} />

      {role === 'skier' ? (
        <div>
          <h2 className={`app-subheader ${compactMode ? 'app-hidden' : 'app-visible'}`}>Frost View</h2>

          {/* P2P Handshake Thing Why Do I Capitalize Everything Here I Dont Know Im The One Writing This I Should Know*/}
          <div className="app-link">
            <input
              placeholder="Buddy ID (FL-12345)" aria-label="Buddy ID"
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
            />
            <button onClick={connectToPeer}>Link</button>
          </div>
          <div className="app-radius">
            <button disabled={!linkedPeer || locationPeer !== linkedPeer} onClick={() => setAutoBeacon((p) => !p)}>
              Auto-Ping: {autoBeacon && linkedPeer && locationPeer === linkedPeer ? 'ON (2m)' : 'OFF'}
            </button>
          </div>

          <div className={compactMode ? 'app-buttons' : 'app-actions'}>
            <a className="app-emergency" href="tel:112">CALL 112 (EU)</a>
            <a className="app-emergency" href="tel:911">CALL 911 (US)</a>
          </div>

          {/* Hotbar 2xx, 8xx */}
          <div className={`app-actions ${compactMode ? 'app-hidden' : ''}`}>
            <button onClick={() => sendPacket('201')}>[201] SOS / TRAPPED</button>
            <button onClick={() => sendPacket('202')}>[202] MEDICAL HELP</button>
            <button onClick={() => sendPacket('203')}>[203] STRANDED / LOW BAT</button>
            <button onClick={() => sendPacket('204')}>[204] SAFE / FOUND</button>
          </div>
          <div className={`app-buttons ${compactMode ? '' : 'app-hidden'}`}>
            <button onClick={() => sendPacket('201')}>SOS</button>
            <button onClick={() => sendPacket('202')}>MED HELP</button>
            <button onClick={() => sendPacket('203')}>LOW BAT</button>
            <button onClick={() => sendPacket('204')}>SAFE</button>
          </div>

          {/* Fallback */}
          <div className={`app-note ${compactMode ? 'app-hidden' : 'app-normal'}`}>
            <input
              placeholder="Custom note (999)..."
              maxLength={NOTE_LIMIT}
              value={customMsg}
              onChange={(e) => setCustomMsg(e.target.value)}
            />
            <button onClick={() => sendPacket('999', customMsg)}>Send</button>
          </div>

          {logs[0]?.direction === 'IN' && (
            <p>
              Last received: [{logs[0].c}] From {logs[0].from} ({logs[0].time})
            </p>
          )}
        </div>
      ) : (
        <div>
          <h2 className="app-subheader">Dispatch View</h2>
          <div className="app-link app-dispatch-link">
            <input
              placeholder="Target Skier ID (FL-12345)" aria-label="Target skier ID"
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
            />
            <button onClick={connectToPeer}>Link</button>
            <button onClick={() => sendPacket('801')}>
              [801] On search for {targetId || 'UNKNOWN'}
            </button>
            <button onClick={() => sendPacket('802')}>
              [802] Aborting search for {targetId || 'UNKNOWN'}
            </button>
            <button onClick={() => sendPacket('803')}>
              [803] Darkness during search for {targetId || 'UNKNOWN'}
            </button>
            <button onClick={() => sendPacket('804')}>
              [804] Lost during search for {targetId || 'UNKNOWN'}
            </button>
          </div>
          <div className="app-note">
            <input
              placeholder="Dispatch message (999)..."
              maxLength={NOTE_LIMIT}
              value={customMsg}
              onChange={(e) => setCustomMsg(e.target.value)}
            />
            <button onClick={() => sendPacket('999', customMsg)}>Send</button>
          </div>

          {/* Checks for packages*/}
          <h3 className="app-subheader">Incoming Distress &amp; Telemetry Feed</h3>
          {logs.length === 0 ? (
            <p>No packets yet.</p>
          ) : (
            <ul>
              {logs.map((log) => {
                const label = log.c === '801' ? `On search for ${log.uuid || 'unknown peer'}`
                  : STATUS_CODES[log.c] || log.msg;
                return (
                  <li key={`${log.direction}:${log.from}:${log.id}`}>
                    [{log.time}] {log.direction} ({log.from}){' '}
                    {log.role === 'rescuer' && <strong>[Unverified dispatch] </strong>}
                    <strong>[{log.c}] {label}</strong>
                    {log.status && ` · ${log.status}`}
                    {log.location && ` · Reported GPS: ${log.location.lat.toFixed(5)}, ${log.location.lng.toFixed(5)} (fix at ${new Date(log.location.timestamp).toLocaleTimeString()})`}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
